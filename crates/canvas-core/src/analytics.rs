use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet, VecDeque};

use crate::layout::{LayoutEdgeInput, LayoutNodeInput, LayoutPosition};

#[derive(Debug, Clone, Deserialize)]
pub struct TaskSummaryInput {
    pub done: bool,
    pub priority: String,
    pub overdue: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BoardAnalytics {
    pub node_count: usize,
    pub edge_count: usize,
    pub cluster_count: usize,
    pub clusters: Vec<Vec<String>>,
    pub orphan_node_count: usize,
    pub overlap_pair_count: usize,
    pub avg_degree: f64,
    pub total_tasks: usize,
    pub completed_tasks: usize,
    pub completion_pct: f64,
    pub high_priority_open: usize,
    pub overdue_tasks: usize,
}

/// Pure-Rust board analyzer: computes connected clusters (BFS), overlap count,
/// graph connectivity, and task health metrics in a single WASM pass.
pub fn analyze_board(
    nodes: &[LayoutNodeInput],
    edges: &[LayoutEdgeInput],
    tasks: &[TaskSummaryInput],
) -> BoardAnalytics {
    let node_ids: HashSet<&str> = nodes.iter().map(|n| n.id.as_str()).collect();
    let mut adj: HashMap<&str, Vec<&str>> = HashMap::new();
    for n in nodes {
        adj.entry(n.id.as_str()).or_default();
    }
    let mut valid_edges = 0usize;
    for e in edges {
        if node_ids.contains(e.from_id.as_str())
            && node_ids.contains(e.to_id.as_str())
            && e.from_id != e.to_id
        {
            valid_edges += 1;
            adj.entry(e.from_id.as_str())
                .or_default()
                .push(e.to_id.as_str());
            adj.entry(e.to_id.as_str())
                .or_default()
                .push(e.from_id.as_str());
        }
    }

    // Connected components via BFS
    let mut visited: HashSet<&str> = HashSet::new();
    let mut clusters: Vec<Vec<String>> = Vec::new();
    for n in nodes {
        let start = n.id.as_str();
        if visited.contains(start) {
            continue;
        }
        let mut comp = Vec::new();
        let mut q = VecDeque::new();
        visited.insert(start);
        q.push_back(start);
        while let Some(u) = q.pop_front() {
            comp.push(u.to_string());
            if let Some(neighbors) = adj.get(u) {
                for &v in neighbors {
                    if visited.insert(v) {
                        q.push_back(v);
                    }
                }
            }
        }
        clusters.push(comp);
    }

    let orphan_node_count = nodes
        .iter()
        .filter(|n| adj.get(n.id.as_str()).map(|v| v.is_empty()).unwrap_or(true))
        .count();

    let avg_degree = if nodes.is_empty() {
        0.0
    } else {
        (valid_edges as f64 * 2.0) / nodes.len() as f64
    };

    // Count overlapping node pairs
    let mut overlap_pair_count = 0usize;
    for i in 0..nodes.len() {
        let a = &nodes[i];
        for b in &nodes[(i + 1)..] {
            if a.x < b.x + b.width
                && a.x + a.width > b.x
                && a.y < b.y + b.height
                && a.y + a.height > b.y
            {
                overlap_pair_count += 1;
            }
        }
    }

    let total_tasks = tasks.len();
    let completed_tasks = tasks.iter().filter(|t| t.done).count();
    let completion_pct = if total_tasks == 0 {
        0.0
    } else {
        (completed_tasks as f64 / total_tasks as f64) * 100.0
    };
    let high_priority_open = tasks
        .iter()
        .filter(|t| !t.done && t.priority == "high")
        .count();
    let overdue_tasks = tasks.iter().filter(|t| !t.done && t.overdue).count();

    BoardAnalytics {
        node_count: nodes.len(),
        edge_count: valid_edges,
        cluster_count: clusters.len(),
        clusters,
        orphan_node_count,
        overlap_pair_count,
        avg_degree,
        total_tasks,
        completed_tasks,
        completion_pct,
        high_priority_open,
        overdue_tasks,
    }
}

/// Pure-Rust iterative AABB collision resolver: gently pushes overlapping cards apart
/// while keeping non-overlapping cards anchored near their original positions.
pub fn resolve_overlaps(nodes: &[LayoutNodeInput], padding: f64) -> Vec<LayoutPosition> {
    if nodes.len() <= 1 {
        return nodes
            .iter()
            .map(|n| LayoutPosition {
                id: n.id.clone(),
                x: n.x,
                y: n.y,
            })
            .collect();
    }

    let mut xs: Vec<f64> = nodes.iter().map(|n| n.x).collect();
    let mut ys: Vec<f64> = nodes.iter().map(|n| n.y).collect();
    let pad = padding.max(8.0);

    for _iter in 0..18 {
        let mut any_overlap = false;
        for i in 0..nodes.len() {
            for j in (i + 1)..nodes.len() {
                let ax = xs[i];
                let ay = ys[i];
                let aw = nodes[i].width + pad;
                let ah = nodes[i].height + pad;
                let bx = xs[j];
                let by = ys[j];
                let bw = nodes[j].width + pad;
                let bh = nodes[j].height + pad;

                let acx = ax + aw * 0.5;
                let acy = ay + ah * 0.5;
                let bcx = bx + bw * 0.5;
                let bcy = by + bh * 0.5;

                let dx = bcx - acx;
                let dy = bcy - acy;
                let ox = (aw + bw) * 0.5 - dx.abs();
                let oy = (ah + bh) * 0.5 - dy.abs();

                if ox > 0.0 && oy > 0.0 {
                    any_overlap = true;
                    if ox < oy {
                        let push = (ox * 0.5) + 1.0;
                        let dir = if dx >= 0.0 { 1.0 } else { -1.0 };
                        xs[i] -= dir * push;
                        xs[j] += dir * push;
                    } else {
                        let push = (oy * 0.5) + 1.0;
                        let dir = if dy >= 0.0 { 1.0 } else { -1.0 };
                        ys[i] -= dir * push;
                        ys[j] += dir * push;
                    }
                }
            }
        }
        if !any_overlap {
            break;
        }
    }

    nodes
        .iter()
        .enumerate()
        .map(|(i, n)| LayoutPosition {
            id: n.id.clone(),
            x: xs[i].round(),
            y: ys[i].round(),
        })
        .collect()
}
