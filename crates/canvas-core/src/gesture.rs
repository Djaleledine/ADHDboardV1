use serde::{Deserialize, Serialize};

use crate::geometry::Point2D;
use crate::ink::InkPoint;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RecognizedShape {
    /// One of: "line", "circle", "rectangle", "triangle", "freehand"
    pub kind: String,
    pub confidence: f64,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
    pub start: Point2D,
    pub end: Point2D,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PinchCameraResult {
    pub x: f64,
    pub y: f64,
    pub zoom: f64,
    pub scale_delta: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SwipeGesture {
    /// One of: "left", "right", "up", "down", "none"
    pub direction: String,
    pub velocity_px_per_ms: f64,
    pub distance: f64,
}

/// Pure-Rust geometric stroke recognizer for mobile touch & desktop stylus drawing.
/// Classifies freehand ink strokes into line, circle, rectangle, triangle, or freehand.
pub fn recognize_shape(points: &[InkPoint]) -> RecognizedShape {
    if points.len() < 3 {
        let p0 = points
            .first()
            .map(|p| Point2D { x: p.x, y: p.y })
            .unwrap_or(Point2D { x: 0.0, y: 0.0 });
        let p1 = points
            .last()
            .map(|p| Point2D { x: p.x, y: p.y })
            .unwrap_or(p0);
        return RecognizedShape {
            kind: "freehand".to_string(),
            confidence: 0.0,
            x: p0.x.min(p1.x),
            y: p0.y.min(p1.y),
            width: (p1.x - p0.x).abs(),
            height: (p1.y - p0.y).abs(),
            start: p0,
            end: p1,
        };
    }

    let mut min_x = f64::INFINITY;
    let mut min_y = f64::INFINITY;
    let mut max_x = f64::NEG_INFINITY;
    let mut max_y = f64::NEG_INFINITY;
    let mut path_len = 0.0;

    for (i, p) in points.iter().enumerate() {
        min_x = min_x.min(p.x);
        min_y = min_y.min(p.y);
        max_x = max_x.max(p.x);
        max_y = max_y.max(p.y);
        if i > 0 {
            path_len += (p.x - points[i - 1].x).hypot(p.y - points[i - 1].y);
        }
    }

    let width = (max_x - min_x).max(1.0);
    let height = (max_y - min_y).max(1.0);
    let diag = width.hypot(height).max(1.0);
    let first = points.first().unwrap();
    let last = points.last().unwrap();
    let start = Point2D {
        x: first.x,
        y: first.y,
    };
    let end = Point2D {
        x: last.x,
        y: last.y,
    };
    let end_dist = (last.x - first.x).hypot(last.y - first.y);

    // 1. Straight line check: path length closely matches chord length
    if path_len > 24.0 && end_dist / path_len > 0.90 {
        return RecognizedShape {
            kind: "line".to_string(),
            confidence: (end_dist / path_len).clamp(0.0, 1.0),
            x: min_x,
            y: min_y,
            width,
            height,
            start,
            end,
        };
    }

    // 2. Closed-loop shapes (circle, rectangle, triangle)
    let is_closed = end_dist < diag * 0.38 && path_len > diag * 1.8;
    if is_closed && width > 18.0 && height > 18.0 {
        let cx = (min_x + max_x) * 0.5;
        let cy = (min_y + max_y) * 0.5;
        let rx = width * 0.5;
        let ry = height * 0.5;

        // Measure ellipse/circle fit (normalized radial error)
        let mut ellipse_err_sum = 0.0;
        let mut rect_err_sum = 0.0;
        for p in points {
            let nx = (p.x - cx) / rx;
            let ny = (p.y - cy) / ry;
            let r = (nx * nx + ny * ny).sqrt();
            ellipse_err_sum += (r - 1.0).abs();

            // Distance to nearest bounding-box edge, normalized by min(rx, ry)
            let dx_edge = (p.x - min_x).min(max_x - p.x).abs();
            let dy_edge = (p.y - min_y).min(max_y - p.y).abs();
            let d_edge = dx_edge.min(dy_edge);
            rect_err_sum += d_edge / rx.min(ry).max(1.0);
        }
        let n = points.len() as f64;
        let avg_ellipse_err = ellipse_err_sum / n;
        let avg_rect_err = rect_err_sum / n;

        // Count sharp corners using local turning angles
        let corners = count_sharp_corners(points);

        if avg_ellipse_err < 0.22 && avg_ellipse_err < avg_rect_err {
            return RecognizedShape {
                kind: "circle".to_string(),
                confidence: (1.0 - avg_ellipse_err).clamp(0.55, 0.99),
                x: min_x,
                y: min_y,
                width,
                height,
                start,
                end,
            };
        }

        if avg_rect_err < 0.26 && corners >= 3 {
            let kind = if corners == 3 && avg_rect_err > 0.14 {
                "triangle"
            } else {
                "rectangle"
            };
            return RecognizedShape {
                kind: kind.to_string(),
                confidence: (1.0 - avg_rect_err).clamp(0.55, 0.98),
                x: min_x,
                y: min_y,
                width,
                height,
                start,
                end,
            };
        }

        if corners == 3 {
            return RecognizedShape {
                kind: "triangle".to_string(),
                confidence: 0.72,
                x: min_x,
                y: min_y,
                width,
                height,
                start,
                end,
            };
        }
    }

    RecognizedShape {
        kind: "freehand".to_string(),
        confidence: 0.4,
        x: min_x,
        y: min_y,
        width,
        height,
        start,
        end,
    }
}

fn count_sharp_corners(points: &[InkPoint]) -> usize {
    if points.len() < 8 {
        return 0;
    }
    let step = (points.len() / 16).max(2);
    let mut corners = 0usize;
    let mut last_corner_idx = 0usize;
    for i in step..(points.len() - step) {
        let ax = points[i].x - points[i - step].x;
        let ay = points[i].y - points[i - step].y;
        let bx = points[i + step].x - points[i].x;
        let by = points[i + step].y - points[i].y;
        let la = ax.hypot(ay);
        let lb = bx.hypot(by);
        if la < 4.0 || lb < 4.0 {
            continue;
        }
        let cos_a = ((ax * bx + ay * by) / (la * lb)).clamp(-1.0, 1.0);
        let angle_deg = cos_a.acos().to_degrees();
        if angle_deg > 52.0 && i.saturating_sub(last_corner_idx) >= step {
            corners += 1;
            last_corner_idx = i;
        }
    }
    corners
}

/// Pure-Rust two-finger pinch-to-zoom & pan solver for mobile touchscreens.
pub fn solve_pinch_zoom(
    p1_prev: Point2D,
    p2_prev: Point2D,
    p1_curr: Point2D,
    p2_curr: Point2D,
    cam_x: f64,
    cam_y: f64,
    cam_zoom: f64,
    min_zoom: f64,
    max_zoom: f64,
) -> PinchCameraResult {
    let prev_mid_x = (p1_prev.x + p2_prev.x) * 0.5;
    let prev_mid_y = (p1_prev.y + p2_prev.y) * 0.5;
    let curr_mid_x = (p1_curr.x + p2_curr.x) * 0.5;
    let curr_mid_y = (p1_curr.y + p2_curr.y) * 0.5;

    let prev_dist = (p2_prev.x - p1_prev.x).hypot(p2_prev.y - p1_prev.y).max(1.0);
    let curr_dist = (p2_curr.x - p1_curr.x).hypot(p2_curr.y - p1_curr.y).max(1.0);
    let scale_delta = (curr_dist / prev_dist).clamp(0.5, 2.0);
    let next_zoom = (cam_zoom * scale_delta).clamp(min_zoom, max_zoom);

    // Keep world point under previous midpoint anchored to current midpoint
    let world_x = (prev_mid_x - cam_x) / cam_zoom.max(1e-6);
    let world_y = (prev_mid_y - cam_y) / cam_zoom.max(1e-6);
    let next_x = curr_mid_x - world_x * next_zoom;
    let next_y = curr_mid_y - world_y * next_zoom;

    PinchCameraResult {
        x: next_x,
        y: next_y,
        zoom: next_zoom,
        scale_delta,
    }
}

/// Pure-Rust mobile swipe classifier for swipe-to-complete tasks and tab gestures.
pub fn classify_swipe(dx: f64, dy: f64, dt_ms: f64) -> SwipeGesture {
    let distance = dx.hypot(dy);
    let velocity = distance / dt_ms.max(1.0);
    if distance < 48.0 || velocity < 0.15 {
        return SwipeGesture {
            direction: "none".to_string(),
            velocity_px_per_ms: velocity,
            distance,
        };
    }
    let direction = if dx.abs() >= dy.abs() {
        if dx > 0.0 {
            "right"
        } else {
            "left"
        }
    } else if dy > 0.0 {
        "down"
    } else {
        "up"
    };

    SwipeGesture {
        direction: direction.to_string(),
        velocity_px_per_ms: velocity,
        distance,
    }
}
