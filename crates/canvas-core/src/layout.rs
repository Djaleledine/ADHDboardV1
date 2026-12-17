use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet, VecDeque};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LayoutNodeInput {
    pub id: String,
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LayoutEdgeInput {
    pub from_id: String,
    pub to_id: String,
    pub label: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LayoutPosition {
    pub id: String,
    pub x: f64,
    pub y: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EdgePolylineInput {
    pub id: String,
    pub points: Vec<[f64; 2]>,
}

/// Arrow- & label-aware layered DAG auto-organizer implemented in native Rust/WASM.
/// - Respects directed arrow flow (left-to-right topological layers)
/// - Breaks cycles gracefully
/// - Expands inter-layer spacing dynamically based on arrow label widths so labels never collide with cards
/// - Applies barycenter sorting to minimize arrow crossings
/// - Packs disconnected components cleanly without overlap
pub fn auto_organize_dag(
    nodes: &[LayoutNodeInput],
    edges: &[LayoutEdgeInput],
    base_gap_x: f64,
    base_gap_y: f64,
) -> Vec<LayoutPosition> {
    if nodes.is_empty() {
        return Vec::new();
    }

    let id_to_idx: HashMap<&str, usize> = nodes
        .iter()
        .enumerate()
        .map(|(i, n)| (n.id.as_str(), i))
        .collect();

    let n = nodes.len();
    let mut adj: Vec<Vec<(usize, f64)>> = vec![Vec::new(); n];
    let mut rev_adj: Vec<Vec<usize>> = vec![Vec::new(); n];
    let mut undir: Vec<Vec<usize>> = vec![Vec::new(); n];

    for e in edges {
        if let (Some(&u), Some(&v)) = (
            id_to_idx.get(e.from_id.as_str()),
            id_to_idx.get(e.to_id.as_str()),
        ) {
            if u == v {
                continue;
            }
            let trimmed = e.label.trim();
            let label_clearance = if trimmed.is_empty() {
                base_gap_x
            } else {
                // Estimate rendered pill width + padding on both ends
                (trimmed.chars().count() as f64 * 8.4 + 68.0).max(base_gap_x)
            };
            adj[u].push((v, label_clearance));
            rev_adj[v].push(u);
            undir[u].push(v);
            undir[v].push(u);
        }
    }

    // Origin anchored at current bounding box top-left
    let origin_x = nodes.iter().map(|nd| nd.x).fold(f64::INFINITY, f64::min);
    let origin_y = nodes.iter().map(|nd| nd.y).fold(f64::INFINITY, f64::min);

    // Find connected components (keep deterministic order by original y then x)
    let mut visited = vec![false; n];
    let mut order: Vec<usize> = (0..n).collect();
    order.sort_by(|&a, &b| {
        nodes[a]
            .y
            .partial_cmp(&nodes[b].y)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then_with(|| {
                nodes[a]
                    .x
                    .partial_cmp(&nodes[b].x)
                    .unwrap_or(std::cmp::Ordering::Equal)
            })
    });

    let mut connected_components: Vec<Vec<usize>> = Vec::new();
    let mut isolated: Vec<usize> = Vec::new();

    for idx in order {
        if visited[idx] {
            continue;
        }
        if undir[idx].is_empty() {
            visited[idx] = true;
            isolated.push(idx);
            continue;
        }
        let mut comp = Vec::new();
        let mut q = VecDeque::new();
        visited[idx] = true;
        q.push_back(idx);
        while let Some(u) = q.pop_front() {
            comp.push(u);
            for &v in &undir[u] {
                if !visited[v] {
                    visited[v] = true;
                    q.push_back(v);
                }
            }
        }
        connected_components.push(comp);
    }

    let mut positions: Vec<Option<(f64, f64)>> = vec![None; n];
    let mut cursor_y = origin_y;

    // Layout each connected DAG component with arrow-label-aware layer spacing
    for comp in connected_components {
        let comp_set: HashSet<usize> = comp.iter().copied().collect();
        let mut indegree: HashMap<usize, usize> = HashMap::new();
        for &u in &comp {
            indegree.insert(u, 0);
        }
        for &u in &comp {
            for &(v, _) in &adj[u] {
                if comp_set.contains(&v) {
                    *indegree.entry(v).or_insert(0) += 1;
                }
            }
        }

        let mut layer_of: HashMap<usize, usize> = HashMap::new();
        let mut q: VecDeque<usize> = VecDeque::new();
        let mut roots: Vec<usize> = comp
            .iter()
            .copied()
            .filter(|u| *indegree.get(u).unwrap_or(&0) == 0)
            .collect();

        if roots.is_empty() {
            // Pure cycle: break at leftmost node
            if let Some(&first) = comp.iter().min_by(|&&a, &&b| {
                nodes[a]
                    .x
                    .partial_cmp(&nodes[b].x)
                    .unwrap_or(std::cmp::Ordering::Equal)
            }) {
                roots.push(first);
            }
        }

        for r in roots {
            layer_of.insert(r, 0);
            q.push_back(r);
        }

        let mut processed = 0usize;
        while let Some(u) = q.pop_front() {
            processed += 1;
            let lu = *layer_of.get(&u).unwrap_or(&0);
            for &(v, _) in &adj[u] {
                if !comp_set.contains(&v) {
                    continue;
                }
                let next_layer = lu + 1;
                let entry = layer_of.entry(v).or_insert(0);
                if next_layer > *entry && next_layer <= comp.len() {
                    *entry = next_layer;
                }
                if let Some(deg) = indegree.get_mut(&v) {
                    if *deg > 0 {
                        *deg -= 1;
                        if *deg == 0 {
                            q.push_back(v);
                        }
                    }
                }
            }
        }

        // Assign any remaining cycle nodes deterministically
        if processed < comp.len() {
            for &u in &comp {
                layer_of.entry(u).or_insert(0);
            }
        }

        let max_layer = layer_of.values().copied().max().unwrap_or(0);
        let mut layers: Vec<Vec<usize>> = vec![Vec::new(); max_layer + 1];
        for &u in &comp {
            let l = *layer_of.get(&u).unwrap_or(&0);
            layers[l].push(u);
        }

        // Sort layer 0 by original Y, then barycenter sort subsequent layers to minimize crossings
        layers[0].sort_by(|&a, &b| {
            nodes[a]
                .y
                .partial_cmp(&nodes[b].y)
                .unwrap_or(std::cmp::Ordering::Equal)
        });

        let mut rank_in_layer: HashMap<usize, f64> = HashMap::new();
        for (pos, &u) in layers[0].iter().enumerate() {
            rank_in_layer.insert(u, pos as f64);
        }

        for l in 1..=max_layer {
            layers[l].sort_by(|&a, &b| {
                let bary = |node_idx: usize| -> f64 {
                    let parents: Vec<f64> = rev_adj[node_idx]
                        .iter()
                        .filter_map(|p| rank_in_layer.get(p).copied())
                        .collect();
                    if parents.is_empty() {
                        nodes[node_idx].y
                    } else {
                        parents.iter().sum::<f64>() / parents.len() as f64
                    }
                };
                bary(a)
                    .partial_cmp(&bary(b))
                    .unwrap_or(std::cmp::Ordering::Equal)
            });
            for (pos, &u) in layers[l].iter().enumerate() {
                rank_in_layer.insert(u, pos as f64);
            }
        }

        // Compute dynamic gap after each layer based on longest arrow label exiting that layer
        let mut layer_gap_after: Vec<f64> = vec![base_gap_x; max_layer + 1];
        for l in 0..max_layer {
            let mut needed = base_gap_x;
            for &u in &layers[l] {
                for &(v, clearance) in &adj[u] {
                    if let Some(&lv) = layer_of.get(&v) {
                        if lv > l {
                            needed = needed.max(clearance);
                        }
                    }
                }
            }
            layer_gap_after[l] = needed;
        }

        // Compute layer heights so shorter columns vertically center cleanly
        let layer_heights: Vec<f64> = layers
            .iter()
            .map(|col| {
                if col.is_empty() {
                    0.0
                } else {
                    col.iter().map(|&u| nodes[u].height).sum::<f64>()
                        + base_gap_y * (col.len().saturating_sub(1) as f64)
                }
            })
            .collect();
        let comp_height = layer_heights.iter().copied().fold(0.0_f64, f64::max);

        let mut col_x = origin_x;
        for (l, col) in layers.iter().enumerate() {
            let col_w = col
                .iter()
                .map(|&u| nodes[u].width)
                .fold(0.0_f64, f64::max);
            let mut y = cursor_y + (comp_height - layer_heights[l]) * 0.5;
            for &u in col {
                positions[u] = Some((col_x.round(), y.round()));
                y += nodes[u].height + base_gap_y;
            }
            col_x += col_w + layer_gap_after[l];
        }

        cursor_y += comp_height + base_gap_y * 2.0;
    }

    // Pack isolated nodes neatly in a compact grid below connected flows
    if !isolated.is_empty() {
        let cols = (isolated.len() as f64).sqrt().ceil().max(1.0) as usize;
        let mut row_y = cursor_y;
        for chunk in isolated.chunks(cols) {
            let mut col_x = origin_x;
            let mut max_h = 0.0_f64;
            for &u in chunk {
                positions[u] = Some((col_x.round(), row_y.round()));
                col_x += nodes[u].width + base_gap_x * 0.6;
                max_h = max_h.max(nodes[u].height);
            }
            row_y += max_h + base_gap_y;
        }
    }

    nodes
        .iter()
        .enumerate()
        .map(|(i, nd)| {
            let (x, y) = positions[i].unwrap_or((nd.x, nd.y));
            LayoutPosition {
                id: nd.id.clone(),
                x,
                y,
            }
        })
        .collect()
}

/// Fast Rust alignment for 2+ selected nodes.
pub fn align_rects(nodes: &[LayoutNodeInput], mode: &str) -> Vec<LayoutPosition> {
    if nodes.len() < 2 {
        return Vec::new();
    }
    let min_x = nodes.iter().map(|n| n.x).fold(f64::INFINITY, f64::min);
    let max_x = nodes
        .iter()
        .map(|n| n.x + n.width)
        .fold(f64::NEG_INFINITY, f64::max);
    let mid_x = (min_x + max_x) * 0.5;
    let min_y = nodes.iter().map(|n| n.y).fold(f64::INFINITY, f64::min);
    let max_y = nodes
        .iter()
        .map(|n| n.y + n.height)
        .fold(f64::NEG_INFINITY, f64::max);
    let mid_y = (min_y + max_y) * 0.5;

    nodes
        .iter()
        .map(|n| {
            let (x, y) = match mode {
                "left" => (min_x, n.y),
                "center-x" => (mid_x - n.width * 0.5, n.y),
                "right" => (max_x - n.width, n.y),
                "top" => (n.x, min_y),
                "center-y" => (n.x, mid_y - n.height * 0.5),
                "bottom" => (n.x, max_y - n.height),
                _ => (n.x, n.y),
            };
            LayoutPosition {
                id: n.id.clone(),
                x: x.round(),
                y: y.round(),
            }
        })
        .collect()
}

/// Fast Rust even distribution for 3+ selected nodes.
pub fn distribute_rects(nodes: &[LayoutNodeInput], axis: &str) -> Vec<LayoutPosition> {
    if nodes.len() < 3 {
        return Vec::new();
    }
    let mut sorted = nodes.to_vec();
    if axis == "horizontal" {
        sorted.sort_by(|a, b| a.x.partial_cmp(&b.x).unwrap_or(std::cmp::Ordering::Equal));
        let first = &sorted[0];
        let last = &sorted[sorted.len() - 1];
        let total_w: f64 = sorted.iter().map(|n| n.width).sum();
        let span = (last.x + last.width) - first.x;
        let gap = (span - total_w) / ((sorted.len() - 1) as f64);
        let mut cursor = first.x;
        return sorted
            .iter()
            .map(|n| {
                let pos = LayoutPosition {
                    id: n.id.clone(),
                    x: cursor.round(),
                    y: n.y,
                };
                cursor += n.width + gap;
                pos
            })
            .collect();
    }

    sorted.sort_by(|a, b| a.y.partial_cmp(&b.y).unwrap_or(std::cmp::Ordering::Equal));
    let first = &sorted[0];
    let last = &sorted[sorted.len() - 1];
    let total_h: f64 = sorted.iter().map(|n| n.height).sum();
    let span = (last.y + last.height) - first.y;
    let gap = (span - total_h) / ((sorted.len() - 1) as f64);
    let mut cursor = first.y;
    sorted
        .iter()
        .map(|n| {
            let pos = LayoutPosition {
                id: n.id.clone(),
                x: n.x,
                y: cursor.round(),
            };
            cursor += n.height + gap;
            pos
        })
        .collect()
}

/// Fast point-to-polyline edge hit-testing in Rust/WASM.
pub fn hit_test_polyline_edges(
    px: f64,
    py: f64,
    edges: &[EdgePolylineInput],
    tolerance: f64,
) -> Option<String> {
    let tol_sq = tolerance * tolerance;
    let mut best_id: Option<String> = None;
    let mut best_dist = tol_sq;

    for edge in edges {
        if edge.points.len() < 2 {
            continue;
        }
        for w in edge.points.windows(2) {
            let a = w[0];
            let b = w[1];
            let dx = b[0] - a[0];
            let dy = b[1] - a[1];
            let len_sq = dx * dx + dy * dy;
            let dist_sq = if len_sq == 0.0 {
                (px - a[0]).powi(2) + (py - a[1]).powi(2)
            } else {
                let t = (((px - a[0]) * dx + (py - a[1]) * dy) / len_sq).clamp(0.0, 1.0);
                let proj_x = a[0] + t * dx;
                let proj_y = a[1] + t * dy;
                (px - proj_x).powi(2) + (py - proj_y).powi(2)
            };
            if dist_sq < best_dist {
                best_dist = dist_sq;
                best_id = Some(edge.id.clone());
            }
        }
    }
    best_id
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SnapGuideLine {
    pub axis: String, // "x" (vertical line) or "y" (horizontal line)
    pub pos: f64,
    pub start: f64,
    pub end: f64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SnapGuidesResult {
    pub snapped_x: f64,
    pub snapped_y: f64,
    pub guides: Vec<SnapGuideLine>,
}

/// Computes Figma-style magnetic smart alignment guides for a dragged rect against sibling rects.
pub fn compute_snap_guides(
    drag_x: f64,
    drag_y: f64,
    drag_w: f64,
    drag_h: f64,
    siblings: &[LayoutNodeInput],
    threshold: f64,
) -> SnapGuidesResult {
    let mut best_dx = threshold + 1.0;
    let mut snapped_x = drag_x;
    let mut v_guide: Option<SnapGuideLine> = None;

    let mut best_dy = threshold + 1.0;
    let mut snapped_y = drag_y;
    let mut h_guide: Option<SnapGuideLine> = None;

    let drag_cx = drag_x + drag_w * 0.5;
    let drag_r = drag_x + drag_w;
    let drag_cy = drag_y + drag_h * 0.5;
    let drag_b = drag_y + drag_h;

    for s in siblings {
        let sx = [s.x, s.x + s.width * 0.5, s.x + s.width];
        let dx_pairs = [
            (drag_x, 0.0),
            (drag_cx, -drag_w * 0.5),
            (drag_r, -drag_w),
        ];
        for (d_edge, offset) in dx_pairs {
            for &s_edge in &sx {
                let diff = (s_edge - d_edge).abs();
                if diff <= threshold && diff < best_dx {
                    best_dx = diff;
                    snapped_x = s_edge + offset;
                    let start = drag_y.min(s.y) - 18.0;
                    let end = drag_b.max(s.y + s.height) + 18.0;
                    v_guide = Some(SnapGuideLine {
                        axis: "x".to_string(),
                        pos: s_edge,
                        start,
                        end,
                    });
                }
            }
        }

        let sy = [s.y, s.y + s.height * 0.5, s.y + s.height];
        let dy_pairs = [
            (drag_y, 0.0),
            (drag_cy, -drag_h * 0.5),
            (drag_b, -drag_h),
        ];
        for (d_edge, offset) in dy_pairs {
            for &s_edge in &sy {
                let diff = (s_edge - d_edge).abs();
                if diff <= threshold && diff < best_dy {
                    best_dy = diff;
                    snapped_y = s_edge + offset;
                    let start = drag_x.min(s.x) - 18.0;
                    let end = drag_r.max(s.x + s.width) + 18.0;
                    h_guide = Some(SnapGuideLine {
                        axis: "y".to_string(),
                        pos: s_edge,
                        start,
                        end,
                    });
                }
            }
        }
    }

    let mut guides = Vec::new();
    if let Some(g) = v_guide {
        guides.push(g);
    }
    if let Some(g) = h_guide {
        guides.push(g);
    }

    SnapGuidesResult {
        snapped_x,
        snapped_y,
        guides,
    }
}
