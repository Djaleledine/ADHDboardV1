pub mod analytics;
pub mod gamify;
pub mod geometry;
pub mod gesture;
pub mod ink;
pub mod layout;
pub mod render_buf;
pub mod rtree;
pub mod search;
pub mod workflow;

use analytics::{analyze_board, resolve_overlaps, TaskSummaryInput};
use gamify::{compute_gamification_state, GamificationInput};
use geometry::{route_orthogonal_connector, AnchorSide, Point2D, RoutedConnector};
use gesture::{classify_swipe, recognize_shape, solve_pinch_zoom};
use workflow::{compute_workflow_stats, evaluate_expression, propagate_data_flow, topological_sort_board, DataFlowNode, WorkflowStepInput};
use ink::{generate_stroke_outline, simplify_douglas_peucker, smooth_catmull_rom, InkPoint};
use layout::{
    align_rects, auto_organize_dag, compute_snap_guides, distribute_rects, hit_test_polyline_edges, EdgePolylineInput,
    LayoutEdgeInput, LayoutNodeInput,
};
use render_buf::{apply_spatial_diff, build_render_buffer, SpatialDiffBatch};
use rtree::{SpatialIndex, SpatialRect};
use search::{LocalSearchIndex, SearchDocument};
use serde::{Deserialize, Serialize};
use wasm_bindgen::prelude::*;

#[derive(Debug, Clone, Deserialize)]
struct BatchEdgeRequest {
    id: String,
    from_id: String,
    to_id: String,
    from_side: String,
    to_side: String,
    stub_margin: f64,
}

#[derive(Debug, Clone, Serialize)]
struct BatchEdgeResult {
    id: String,
    routed: RoutedConnector,
}

#[wasm_bindgen]
pub struct CanvasCoreEngine {
    spatial: SpatialIndex,
    search: LocalSearchIndex,
}

#[wasm_bindgen]
impl CanvasCoreEngine {
    #[wasm_bindgen(constructor)]
    pub fn new() -> Self {
        #[cfg(feature = "console_error_panic_hook")]
        console_error_panic_hook::set_once();

        Self {
            spatial: SpatialIndex::new(),
            search: LocalSearchIndex::new(),
        }
    }

    pub fn node_count(&self) -> usize {
        self.spatial.len()
    }

    pub fn clear(&mut self) {
        self.spatial.clear();
        self.search.clear();
    }

    pub fn bulk_load(&mut self, rects_js: JsValue) -> Result<(), JsValue> {
        let rects: Vec<SpatialRect> = serde_wasm_bindgen::from_value(rects_js)
            .map_err(|e| JsValue::from_str(&e.to_string()))?;
        self.spatial.bulk_load(rects);
        Ok(())
    }

    pub fn upsert_rect(
        &mut self,
        id: String,
        x: f64,
        y: f64,
        width: f64,
        height: f64,
        z_index: i32,
    ) {
        self.spatial
            .upsert(SpatialRect::new(id, x, y, width, height, z_index));
    }

    pub fn remove_rect(&mut self, id: &str) -> bool {
        self.search.remove_document(id);
        self.spatial.remove(id)
    }

    pub fn viewport_cull(&self, min_x: f64, min_y: f64, max_x: f64, max_y: f64) -> JsValue {
        let ids = self.spatial.viewport_cull(min_x, min_y, max_x, max_y);
        serde_wasm_bindgen::to_value(&ids).unwrap_or(JsValue::NULL)
    }

    pub fn hit_test_point(&self, px: f64, py: f64) -> Option<String> {
        self.spatial.hit_test_point(px, py)
    }

    pub fn nearest_neighbor(&self, px: f64, py: f64) -> Option<String> {
        self.spatial.nearest_neighbor(px, py)
    }

    pub fn world_bounds(&self) -> JsValue {
        match self.spatial.world_bounds() {
            Some(bounds) => serde_wasm_bindgen::to_value(&bounds).unwrap_or(JsValue::NULL),
            None => JsValue::NULL,
        }
    }

    pub fn route_connector(
        &self,
        from_id: &str,
        to_id: &str,
        from_side_str: &str,
        to_side_str: &str,
        stub_margin: f64,
    ) -> JsValue {
        let (Some(from), Some(to)) = (self.spatial.get(from_id), self.spatial.get(to_id)) else {
            return JsValue::NULL;
        };
        let from_side = parse_side(from_side_str);
        let to_side = parse_side(to_side_str);

        let min_x = from.min_x.min(to.min_x) - 120.0;
        let min_y = from.min_y.min(to.min_y) - 120.0;
        let max_x = from.max_x.max(to.max_x) + 120.0;
        let max_y = from.max_y.max(to.max_y) + 120.0;
        let obstacles = self.spatial.query_rect(min_x, min_y, max_x, max_y);

        let routed: RoutedConnector =
            route_orthogonal_connector(from, to, from_side, to_side, &obstacles, stub_margin);
        serde_wasm_bindgen::to_value(&routed).unwrap_or(JsValue::NULL)
    }

    /// Routes all orthogonal edges in a single zero-overhead WASM call.
    pub fn route_edges_batch(&self, edges_js: JsValue) -> Result<JsValue, JsValue> {
        let reqs: Vec<BatchEdgeRequest> = serde_wasm_bindgen::from_value(edges_js)
            .map_err(|e| JsValue::from_str(&e.to_string()))?;

        let mut results: Vec<BatchEdgeResult> = Vec::with_capacity(reqs.len());
        for req in reqs {
            let (Some(from), Some(to)) = (
                self.spatial.get(&req.from_id),
                self.spatial.get(&req.to_id),
            ) else {
                continue;
            };
            let from_side = parse_side(&req.from_side);
            let to_side = parse_side(&req.to_side);
            let min_x = from.min_x.min(to.min_x) - 120.0;
            let min_y = from.min_y.min(to.min_y) - 120.0;
            let max_x = from.max_x.max(to.max_x) + 120.0;
            let max_y = from.max_y.max(to.max_y) + 120.0;
            let obstacles = self.spatial.query_rect(min_x, min_y, max_x, max_y);
            let routed = route_orthogonal_connector(
                from,
                to,
                from_side,
                to_side,
                &obstacles,
                req.stub_margin,
            );
            results.push(BatchEdgeResult { id: req.id, routed });
        }

        serde_wasm_bindgen::to_value(&results).map_err(|e| JsValue::from_str(&e.to_string()))
    }

    /// Arrow- & label-aware DAG auto-organize in Rust/WASM.
    pub fn auto_organize_dag(
        &self,
        nodes_js: JsValue,
        edges_js: JsValue,
        base_gap_x: f64,
        base_gap_y: f64,
    ) -> Result<JsValue, JsValue> {
        let nodes: Vec<LayoutNodeInput> = serde_wasm_bindgen::from_value(nodes_js)
            .map_err(|e| JsValue::from_str(&e.to_string()))?;
        let edges: Vec<LayoutEdgeInput> = serde_wasm_bindgen::from_value(edges_js)
            .map_err(|e| JsValue::from_str(&e.to_string()))?;
        let positions = auto_organize_dag(&nodes, &edges, base_gap_x, base_gap_y);
        serde_wasm_bindgen::to_value(&positions).map_err(|e| JsValue::from_str(&e.to_string()))
    }

    pub fn align_nodes(&self, nodes_js: JsValue, mode: &str) -> Result<JsValue, JsValue> {
        let nodes: Vec<LayoutNodeInput> = serde_wasm_bindgen::from_value(nodes_js)
            .map_err(|e| JsValue::from_str(&e.to_string()))?;
        let positions = align_rects(&nodes, mode);
        serde_wasm_bindgen::to_value(&positions).map_err(|e| JsValue::from_str(&e.to_string()))
    }

    pub fn distribute_nodes(&self, nodes_js: JsValue, axis: &str) -> Result<JsValue, JsValue> {
        let nodes: Vec<LayoutNodeInput> = serde_wasm_bindgen::from_value(nodes_js)
            .map_err(|e| JsValue::from_str(&e.to_string()))?;
        let positions = distribute_rects(&nodes, axis);
        serde_wasm_bindgen::to_value(&positions).map_err(|e| JsValue::from_str(&e.to_string()))
    }

    pub fn compute_snap_guides(
        &self,
        drag_x: f64,
        drag_y: f64,
        drag_w: f64,
        drag_h: f64,
        siblings_js: JsValue,
        threshold: f64,
    ) -> Result<JsValue, JsValue> {
        let siblings: Vec<LayoutNodeInput> = serde_wasm_bindgen::from_value(siblings_js)
            .map_err(|e| JsValue::from_str(&e.to_string()))?;
        let res = compute_snap_guides(drag_x, drag_y, drag_w, drag_h, &siblings, threshold);
        serde_wasm_bindgen::to_value(&res).map_err(|e| JsValue::from_str(&e.to_string()))
    }

    pub fn hit_test_edges(
        &self,
        px: f64,
        py: f64,
        polylines_js: JsValue,
        tolerance: f64,
    ) -> Result<Option<String>, JsValue> {
        let edges: Vec<EdgePolylineInput> = serde_wasm_bindgen::from_value(polylines_js)
            .map_err(|e| JsValue::from_str(&e.to_string()))?;
        Ok(hit_test_polyline_edges(px, py, &edges, tolerance))
    }

    pub fn process_ink_stroke(
        &self,
        points_js: JsValue,
        epsilon: f64,
        subdivisions: usize,
        base_width: f64,
    ) -> Result<JsValue, JsValue> {
        let points: Vec<InkPoint> = serde_wasm_bindgen::from_value(points_js)
            .map_err(|e| JsValue::from_str(&e.to_string()))?;
        let simplified = simplify_douglas_peucker(&points, epsilon);
        let smoothed = smooth_catmull_rom(&simplified, subdivisions);
        let outline = generate_stroke_outline(&smoothed, base_width);

        #[derive(serde::Serialize)]
        struct InkResult {
            simplified: Vec<InkPoint>,
            smoothed: Vec<InkPoint>,
            outline: Vec<geometry::Point2D>,
        }

        let res = InkResult {
            simplified,
            smoothed,
            outline,
        };
        serde_wasm_bindgen::to_value(&res).map_err(|e| JsValue::from_str(&e.to_string()))
    }

    pub fn index_document(&mut self, doc_js: JsValue) -> Result<(), JsValue> {
        let doc: SearchDocument = serde_wasm_bindgen::from_value(doc_js)
            .map_err(|e| JsValue::from_str(&e.to_string()))?;
        self.search.index_document(doc);
        Ok(())
    }

    pub fn remove_document(&mut self, id: &str) {
        self.search.remove_document(id);
    }

    pub fn search_documents(
        &self,
        query: &str,
        query_embedding_js: JsValue,
        limit: usize,
    ) -> JsValue {
        let embedding: Option<Vec<f32>> =
            if query_embedding_js.is_null() || query_embedding_js.is_undefined() {
                None
            } else {
                serde_wasm_bindgen::from_value(query_embedding_js).ok()
            };
        let hits = self.search.search(query, embedding.as_deref(), limit);
        serde_wasm_bindgen::to_value(&hits).unwrap_or(JsValue::NULL)
    }

    /// Pure-Rust recursive-descent mathematical expression evaluator (no JS eval).
    pub fn evaluate_expression(&self, expr: &str) -> JsValue {
        let res = evaluate_expression(expr);
        serde_wasm_bindgen::to_value(&res).unwrap_or(JsValue::NULL)
    }

    /// Computes workflow DAG progress, ready/blocked steps, and critical path in Rust.
    pub fn compute_workflow_stats(&self, steps_js: JsValue) -> Result<JsValue, JsValue> {
        let steps: Vec<WorkflowStepInput> = serde_wasm_bindgen::from_value(steps_js)
            .map_err(|e| JsValue::from_str(&e.to_string()))?;
        let stats = compute_workflow_stats(&steps);
        serde_wasm_bindgen::to_value(&stats).map_err(|e| JsValue::from_str(&e.to_string()))
    }

    /// Topological sort & cycle detector for the entire canvas graph in Rust.
    pub fn topological_sort_board(
        &self,
        nodes_js: JsValue,
        edges_js: JsValue,
    ) -> Result<JsValue, JsValue> {
        let nodes: Vec<LayoutNodeInput> = serde_wasm_bindgen::from_value(nodes_js)
            .map_err(|e| JsValue::from_str(&e.to_string()))?;
        let edges: Vec<LayoutEdgeInput> = serde_wasm_bindgen::from_value(edges_js)
            .map_err(|e| JsValue::from_str(&e.to_string()))?;
        let res = topological_sort_board(&nodes, &edges);
        serde_wasm_bindgen::to_value(&res).map_err(|e| JsValue::from_str(&e.to_string()))
    }

    /// Pure-Rust geometric stroke shape recognizer (circle, rectangle, triangle, line, freehand).
    pub fn recognize_shape(&self, points_js: JsValue) -> Result<JsValue, JsValue> {
        let points: Vec<InkPoint> = serde_wasm_bindgen::from_value(points_js)
            .map_err(|e| JsValue::from_str(&e.to_string()))?;
        let res = recognize_shape(&points);
        serde_wasm_bindgen::to_value(&res).map_err(|e| JsValue::from_str(&e.to_string()))
    }

    /// Pure-Rust two-finger pinch-to-zoom & pan solver for mobile touchscreens.
    #[allow(clippy::too_many_arguments)]
    pub fn solve_pinch_zoom(
        &self,
        p1_prev_x: f64,
        p1_prev_y: f64,
        p2_prev_x: f64,
        p2_prev_y: f64,
        p1_curr_x: f64,
        p1_curr_y: f64,
        p2_curr_x: f64,
        p2_curr_y: f64,
        cam_x: f64,
        cam_y: f64,
        cam_zoom: f64,
        min_zoom: f64,
        max_zoom: f64,
    ) -> JsValue {
        let res = solve_pinch_zoom(
            Point2D { x: p1_prev_x, y: p1_prev_y },
            Point2D { x: p2_prev_x, y: p2_prev_y },
            Point2D { x: p1_curr_x, y: p1_curr_y },
            Point2D { x: p2_curr_x, y: p2_curr_y },
            cam_x,
            cam_y,
            cam_zoom,
            min_zoom,
            max_zoom,
        );
        serde_wasm_bindgen::to_value(&res).unwrap_or(JsValue::NULL)
    }

    /// Pure-Rust mobile swipe velocity & direction classifier.
    pub fn classify_swipe(&self, dx: f64, dy: f64, dt_ms: f64) -> JsValue {
        let res = classify_swipe(dx, dy, dt_ms);
        serde_wasm_bindgen::to_value(&res).unwrap_or(JsValue::NULL)
    }

    /// Pure-Rust board analytics: connected clusters, overlaps, degree, and task health.
    pub fn analyze_board(
        &self,
        nodes_js: JsValue,
        edges_js: JsValue,
        tasks_js: JsValue,
    ) -> Result<JsValue, JsValue> {
        let nodes: Vec<LayoutNodeInput> = serde_wasm_bindgen::from_value(nodes_js)
            .map_err(|e| JsValue::from_str(&e.to_string()))?;
        let edges: Vec<LayoutEdgeInput> = serde_wasm_bindgen::from_value(edges_js)
            .map_err(|e| JsValue::from_str(&e.to_string()))?;
        let tasks: Vec<TaskSummaryInput> = serde_wasm_bindgen::from_value(tasks_js)
            .map_err(|e| JsValue::from_str(&e.to_string()))?;
        let res = analyze_board(&nodes, &edges, &tasks);
        serde_wasm_bindgen::to_value(&res).map_err(|e| JsValue::from_str(&e.to_string()))
    }

    /// Pure-Rust iterative AABB overlap/collision resolver.
    pub fn resolve_overlaps(
        &self,
        nodes_js: JsValue,
        padding: f64,
    ) -> Result<JsValue, JsValue> {
        let nodes: Vec<LayoutNodeInput> = serde_wasm_bindgen::from_value(nodes_js)
            .map_err(|e| JsValue::from_str(&e.to_string()))?;
        let positions = resolve_overlaps(&nodes, padding);
        serde_wasm_bindgen::to_value(&positions).map_err(|e| JsValue::from_str(&e.to_string()))
    }

    /// Applies incremental node upserts & removals to the R-Tree in O(k log n).
    pub fn apply_spatial_diff(&mut self, batch_js: JsValue) -> Result<JsValue, JsValue> {
        let batch: SpatialDiffBatch = serde_wasm_bindgen::from_value(batch_js)
            .map_err(|e| JsValue::from_str(&e.to_string()))?;
        let summary = apply_spatial_diff(&mut self.spatial, batch);
        serde_wasm_bindgen::to_value(&summary).map_err(|e| JsValue::from_str(&e.to_string()))
    }

    /// Builds a flat Float32Array-ready render command buffer `[x, y, w, h, z, lod]` from WASM.
    pub fn build_render_buffer(
        &self,
        min_x: f64,
        min_y: f64,
        max_x: f64,
        max_y: f64,
        zoom: f64,
    ) -> Vec<f32> {
        build_render_buffer(&self.spatial, min_x, min_y, max_x, max_y, zoom)
    }

    /// Evaluates live numeric data-flow across connected cards in topological order.
    pub fn propagate_data_flow(
        &self,
        nodes_js: JsValue,
        edges_js: JsValue,
    ) -> Result<JsValue, JsValue> {
        let nodes: Vec<DataFlowNode> = serde_wasm_bindgen::from_value(nodes_js)
            .map_err(|e| JsValue::from_str(&e.to_string()))?;
        let edges: Vec<LayoutEdgeInput> = serde_wasm_bindgen::from_value(edges_js)
            .map_err(|e| JsValue::from_str(&e.to_string()))?;
        let updates = propagate_data_flow(&nodes, &edges);
        serde_wasm_bindgen::to_value(&updates).map_err(|e| JsValue::from_str(&e.to_string()))
    }

    /// Pure-Rust ADHD gamification, XP curve, combo multiplier, and achievement badges.
    pub fn compute_gamification_state(&self, input_js: JsValue) -> Result<JsValue, JsValue> {
        let input: GamificationInput = serde_wasm_bindgen::from_value(input_js)
            .map_err(|e| JsValue::from_str(&e.to_string()))?;
        let state = compute_gamification_state(&input);
        serde_wasm_bindgen::to_value(&state).map_err(|e| JsValue::from_str(&e.to_string()))
    }
}

impl Default for CanvasCoreEngine {
    fn default() -> Self {
        Self::new()
    }
}

fn parse_side(s: &str) -> AnchorSide {
    match s {
        "top" => AnchorSide::Top,
        "right" => AnchorSide::Right,
        "bottom" => AnchorSide::Bottom,
        "left" => AnchorSide::Left,
        _ => AnchorSide::Auto,
    }
}
