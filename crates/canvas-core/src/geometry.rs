use crate::rtree::SpatialRect;
use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum AnchorSide {
    Auto,
    Top,
    Right,
    Bottom,
    Left,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
pub struct Point2D {
    pub x: f64,
    pub y: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RoutedConnector {
    pub points: Vec<Point2D>,
    pub end_angle: f64,
    pub label_position: Point2D,
}

fn anchor_point(rect: &SpatialRect, side: AnchorSide) -> (Point2D, Point2D) {
    let cx = (rect.min_x + rect.max_x) * 0.5;
    let cy = (rect.min_y + rect.max_y) * 0.5;
    match side {
        AnchorSide::Top => (Point2D { x: cx, y: rect.min_y }, Point2D { x: 0.0, y: -1.0 }),
        AnchorSide::Right => (Point2D { x: rect.max_x, y: cy }, Point2D { x: 1.0, y: 0.0 }),
        AnchorSide::Bottom => (Point2D { x: cx, y: rect.max_y }, Point2D { x: 0.0, y: 1.0 }),
        AnchorSide::Left => (Point2D { x: rect.min_x, y: cy }, Point2D { x: -1.0, y: 0.0 }),
        AnchorSide::Auto => (Point2D { x: cx, y: cy }, Point2D { x: 1.0, y: 0.0 }),
    }
}

fn choose_auto_sides(from: &SpatialRect, to: &SpatialRect) -> (AnchorSide, AnchorSide) {
    let fc = from.center();
    let tc = to.center();
    let dx = tc[0] - fc[0];
    let dy = tc[1] - fc[1];

    if dx.abs() >= dy.abs() {
        if dx >= 0.0 {
            (AnchorSide::Right, AnchorSide::Left)
        } else {
            (AnchorSide::Left, AnchorSide::Right)
        }
    } else if dy >= 0.0 {
        (AnchorSide::Bottom, AnchorSide::Top)
    } else {
        (AnchorSide::Top, AnchorSide::Bottom)
    }
}

fn segment_intersects_rect(a: Point2D, b: Point2D, rect: &SpatialRect, pad: f64) -> bool {
    let min_x = a.x.min(b.x);
    let max_x = a.x.max(b.x);
    let min_y = a.y.min(b.y);
    let max_y = a.y.max(b.y);

    let r_min_x = rect.min_x - pad;
    let r_max_x = rect.max_x + pad;
    let r_min_y = rect.min_y - pad;
    let r_max_y = rect.max_y + pad;

    max_x >= r_min_x && min_x <= r_max_x && max_y >= r_min_y && min_y <= r_max_y
}

fn simplify_collinear(points: Vec<Point2D>) -> Vec<Point2D> {
    if points.len() <= 2 {
        return points;
    }
    let mut out = Vec::with_capacity(points.len());
    out.push(points[0]);
    for i in 1..points.len() - 1 {
        let prev = *out.last().unwrap();
        let curr = points[i];
        let next = points[i + 1];
        if (curr.x - prev.x).abs() < 0.01 && (curr.y - prev.y).abs() < 0.01 {
            continue;
        }
        let same_x = (prev.x - curr.x).abs() < 0.01 && (curr.x - next.x).abs() < 0.01;
        let same_y = (prev.y - curr.y).abs() < 0.01 && (curr.y - next.y).abs() < 0.01;
        if !same_x && !same_y {
            out.push(curr);
        }
    }
    out.push(*points.last().unwrap());
    out
}

/// Computes a clean, obstacle-aware orthogonal (Manhattan) connector path between two rectangles.
pub fn route_orthogonal_connector(
    from: &SpatialRect,
    to: &SpatialRect,
    from_side: AnchorSide,
    to_side: AnchorSide,
    obstacles: &[SpatialRect],
    stub_margin: f64,
) -> RoutedConnector {
    let (auto_from, auto_to) = choose_auto_sides(from, to);
    let f_side = if from_side == AnchorSide::Auto { auto_from } else { from_side };
    let t_side = if to_side == AnchorSide::Auto { auto_to } else { to_side };

    let (start, start_dir) = anchor_point(from, f_side);
    let (end, end_dir) = anchor_point(to, t_side);

    let margin = stub_margin.max(16.0);
    let s1 = Point2D {
        x: start.x + start_dir.x * margin,
        y: start.y + start_dir.y * margin,
    };
    let e1 = Point2D {
        x: end.x + end_dir.x * margin,
        y: end.y + end_dir.y * margin,
    };

    let mut raw = vec![start, s1];

    let horiz_start = start_dir.x.abs() > 0.5;
    let horiz_end = end_dir.x.abs() > 0.5;

    if horiz_start && horiz_end {
        let mut mid_x = (s1.x + e1.x) * 0.5;
        // Check if vertical bridge intersects any obstacle; if so, detour cleanly above/below.
        let bridge_a = Point2D { x: mid_x, y: s1.y };
        let bridge_b = Point2D { x: mid_x, y: e1.y };
        let blocking: Vec<&SpatialRect> = obstacles
            .iter()
            .filter(|o| o.id != from.id && o.id != to.id && o.node_type_id != 9)
            .filter(|o| segment_intersects_rect(bridge_a, bridge_b, o, 8.0))
            .collect();

        if !blocking.is_empty() {
            let max_obs_right = blocking.iter().map(|o| o.max_x).fold(f64::NEG_INFINITY, f64::max);
            let min_obs_left = blocking.iter().map(|o| o.min_x).fold(f64::INFINITY, f64::min);
            let right_candidate = max_obs_right + margin;
            let left_candidate = min_obs_left - margin;
            mid_x = if (right_candidate - mid_x).abs() <= (left_candidate - mid_x).abs() {
                right_candidate
            } else {
                left_candidate
            };
        }

        raw.push(Point2D { x: mid_x, y: s1.y });
        raw.push(Point2D { x: mid_x, y: e1.y });
    } else if !horiz_start && !horiz_end {
        let mut mid_y = (s1.y + e1.y) * 0.5;
        let bridge_a = Point2D { x: s1.x, y: mid_y };
        let bridge_b = Point2D { x: e1.x, y: mid_y };
        let blocking: Vec<&SpatialRect> = obstacles
            .iter()
            .filter(|o| o.id != from.id && o.id != to.id && o.node_type_id != 9)
            .filter(|o| segment_intersects_rect(bridge_a, bridge_b, o, 8.0))
            .collect();

        if !blocking.is_empty() {
            let max_obs_bottom = blocking.iter().map(|o| o.max_y).fold(f64::NEG_INFINITY, f64::max);
            let min_obs_top = blocking.iter().map(|o| o.min_y).fold(f64::INFINITY, f64::min);
            let bottom_candidate = max_obs_bottom + margin;
            let top_candidate = min_obs_top - margin;
            mid_y = if (bottom_candidate - mid_y).abs() <= (top_candidate - mid_y).abs() {
                bottom_candidate
            } else {
                top_candidate
            };
        }

        raw.push(Point2D { x: s1.x, y: mid_y });
        raw.push(Point2D { x: e1.x, y: mid_y });
    } else if horiz_start {
        raw.push(Point2D { x: e1.x, y: s1.y });
    } else {
        raw.push(Point2D { x: s1.x, y: e1.y });
    }

    raw.push(e1);
    raw.push(end);

    let points = simplify_collinear(raw);

    // Compute end tangent angle for arrowhead orientation
    let end_angle = if points.len() >= 2 {
        let p_prev = points[points.len() - 2];
        let p_last = points[points.len() - 1];
        (p_last.y - p_prev.y).atan2(p_last.x - p_prev.x)
    } else {
        0.0
    };

    // Compute midpoint along total polyline length for connector label placement
    let label_position = polyline_midpoint(&points);

    RoutedConnector {
        points,
        end_angle,
        label_position,
    }
}

fn polyline_midpoint(points: &[Point2D]) -> Point2D {
    if points.is_empty() {
        return Point2D { x: 0.0, y: 0.0 };
    }
    if points.len() == 1 {
        return points[0];
    }
    let mut total = 0.0;
    let mut seg_lens = Vec::with_capacity(points.len() - 1);
    for w in points.windows(2) {
        let len = ((w[1].x - w[0].x).powi(2) + (w[1].y - w[0].y).powi(2)).sqrt();
        seg_lens.push(len);
        total += len;
    }
    let target = total * 0.5;
    let mut acc = 0.0;
    for (i, &len) in seg_lens.iter().enumerate() {
        if acc + len >= target && len > 0.0 {
            let t = (target - acc) / len;
            return Point2D {
                x: points[i].x + (points[i + 1].x - points[i].x) * t,
                y: points[i].y + (points[i + 1].y - points[i].y) * t,
            };
        }
        acc += len;
    }
    points[points.len() / 2]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn route_orthogonal_ignores_enclosing_frame_obstacle() {
        let frame = SpatialRect::new("frame-1".into(), -60.0, -60.0, 1320.0, 750.0, 0).with_meta(9, 0);
        let from = SpatialRect::new("a".into(), 20.0, 20.0, 300.0, 200.0, 2).with_meta(1, 0);
        let to = SpatialRect::new("b".into(), 470.0, 20.0, 300.0, 200.0, 3).with_meta(1, 0);
        let routed = route_orthogonal_connector(
            &from,
            &to,
            AnchorSide::Right,
            AnchorSide::Left,
            &[frame.clone(), from.clone(), to.clone()],
            24.0,
        );
        for p in &routed.points {
            assert!(p.x >= frame.min_x && p.x <= frame.max_x, "point looped outside frame: {:?}", p);
        }
    }
}
