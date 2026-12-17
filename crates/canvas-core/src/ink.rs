use crate::geometry::Point2D;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct InkPoint {
    pub x: f64,
    pub y: f64,
    pub pressure: f64,
}

fn perpendicular_distance(p: InkPoint, a: InkPoint, b: InkPoint) -> f64 {
    let dx = b.x - a.x;
    let dy = b.y - a.y;
    let len_sq = dx * dx + dy * dy;
    if len_sq < 1e-9 {
        return ((p.x - a.x).powi(2) + (p.y - a.y).powi(2)).sqrt();
    }
    let t = (((p.x - a.x) * dx + (p.y - a.y) * dy) / len_sq).clamp(0.0, 1.0);
    let proj_x = a.x + t * dx;
    let proj_y = a.y + t * dy;
    ((p.x - proj_x).powi(2) + (p.y - proj_y).powi(2)).sqrt()
}

/// Ramer-Douglas-Peucker simplification preserving pressure data.
pub fn simplify_douglas_peucker(points: &[InkPoint], epsilon: f64) -> Vec<InkPoint> {
    if points.len() <= 2 || epsilon <= 0.0 {
        return points.to_vec();
    }
    let mut keep = vec![false; points.len()];
    keep[0] = true;
    keep[points.len() - 1] = true;

    let mut stack = vec![(0usize, points.len() - 1)];
    while let Some((start, end)) = stack.pop() {
        if end <= start + 1 {
            continue;
        }
        let mut max_dist = 0.0;
        let mut max_idx = start;
        for i in (start + 1)..end {
            let dist = perpendicular_distance(points[i], points[start], points[end]);
            if dist > max_dist {
                max_dist = dist;
                max_idx = i;
            }
        }
        if max_dist > epsilon {
            keep[max_idx] = true;
            stack.push((start, max_idx));
            stack.push((max_idx, end));
        }
    }

    points
        .iter()
        .enumerate()
        .filter_map(|(i, &pt)| if keep[i] { Some(pt) } else { None })
        .collect()
}

/// Centripetal Catmull-Rom spline smoothing (alpha = 0.5) to eliminate cusps and jitter.
pub fn smooth_catmull_rom(points: &[InkPoint], subdivisions: usize) -> Vec<InkPoint> {
    if points.len() <= 2 || subdivisions == 0 {
        return points.to_vec();
    }
    let steps = subdivisions.clamp(1, 16);
    let mut result = Vec::with_capacity((points.len() - 1) * steps + 1);
    let n = points.len();

    for i in 0..(n - 1) {
        let p0 = if i == 0 { points[0] } else { points[i - 1] };
        let p1 = points[i];
        let p2 = points[i + 1];
        let p3 = if i + 2 < n { points[i + 2] } else { points[n - 1] };

        for s in 0..steps {
            let t = s as f64 / steps as f64;
            let t2 = t * t;
            let t3 = t2 * t;

            let x = 0.5
                * ((2.0 * p1.x)
                    + (-p0.x + p2.x) * t
                    + (2.0 * p0.x - 5.0 * p1.x + 4.0 * p2.x - p3.x) * t2
                    + (-p0.x + 3.0 * p1.x - 3.0 * p2.x + p3.x) * t3);
            let y = 0.5
                * ((2.0 * p1.y)
                    + (-p0.y + p2.y) * t
                    + (2.0 * p0.y - 5.0 * p1.y + 4.0 * p2.y - p3.y) * t2
                    + (-p0.y + 3.0 * p1.y - 3.0 * p2.y + p3.y) * t3);
            let pressure = p1.pressure + (p2.pressure - p1.pressure) * t;
            result.push(InkPoint {
                x,
                y,
                pressure: pressure.clamp(0.05, 1.0),
            });
        }
    }
    result.push(points[n - 1]);
    result
}

/// Generates a closed variable-width polygon outline for crisp pressure-sensitive Canvas2D fills.
pub fn generate_stroke_outline(points: &[InkPoint], base_width: f64) -> Vec<Point2D> {
    if points.is_empty() {
        return Vec::new();
    }
    if points.len() == 1 {
        let r = (base_width * 0.5 * points[0].pressure.clamp(0.15, 1.0)).max(0.5);
        let mut circle = Vec::with_capacity(12);
        for i in 0..12 {
            let angle = (i as f64 / 12.0) * std::f64::consts::TAU;
            circle.push(Point2D {
                x: points[0].x + angle.cos() * r,
                y: points[0].y + angle.sin() * r,
            });
        }
        return circle;
    }

    let mut left_side = Vec::with_capacity(points.len());
    let mut right_side = Vec::with_capacity(points.len());

    for i in 0..points.len() {
        let prev = if i > 0 { points[i - 1] } else { points[i] };
        let next = if i + 1 < points.len() {
            points[i + 1]
        } else {
            points[i]
        };
        let dx = next.x - prev.x;
        let dy = next.y - prev.y;
        let len = (dx * dx + dy * dy).sqrt().max(1e-6);
        let nx = -dy / len;
        let ny = dx / len;

        // Taper smoothly at start and end for natural calligraphy feel
        let edge_taper = if i == 0 || i == points.len() - 1 {
            0.35
        } else {
            1.0
        };
        let half_w = (base_width * 0.5 * points[i].pressure.clamp(0.15, 1.0) * edge_taper).max(0.4);

        left_side.push(Point2D {
            x: points[i].x + nx * half_w,
            y: points[i].y + ny * half_w,
        });
        right_side.push(Point2D {
            x: points[i].x - nx * half_w,
            y: points[i].y - ny * half_w,
        });
    }

    right_side.reverse();
    left_side.extend(right_side);
    left_side
}
