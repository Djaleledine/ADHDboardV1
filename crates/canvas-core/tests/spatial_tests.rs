use canvas_core::geometry::{route_orthogonal_connector, AnchorSide};
use canvas_core::ink::{generate_stroke_outline, simplify_douglas_peucker, smooth_catmull_rom, InkPoint};
use canvas_core::rtree::{SpatialIndex, SpatialRect};
use canvas_core::search::{LocalSearchIndex, SearchDocument};
use std::time::Instant;

#[test]
fn test_viewport_cull_10000_nodes_under_frame_budget() {
    let mut index = SpatialIndex::new();
    let mut rects = Vec::with_capacity(10_000);
    for i in 0..10_000 {
        let col = (i % 100) as f64;
        let row = (i / 100) as f64;
        rects.push(SpatialRect::new(
            format!("node-{}", i),
            col * 320.0,
            row * 240.0,
            260.0,
            180.0,
            i as i32,
        ));
    }
    index.bulk_load(rects);
    assert_eq!(index.len(), 10_000);

    let start = Instant::now();
    let visible = index.viewport_cull(1200.0, 900.0, 2800.0, 1900.0);
    let elapsed = start.elapsed();

    assert!(!visible.is_empty());
    assert!(visible.len() < 100, "Expected localized viewport slice, got {}", visible.len());
    assert!(
        elapsed.as_secs_f64() * 1000.0 < 16.6,
        "Viewport cull exceeded 16.6ms 60 FPS frame budget: {:?}",
        elapsed
    );
}

#[test]
fn test_hit_test_respects_z_index() {
    let mut index = SpatialIndex::new();
    index.upsert(SpatialRect::new("back".into(), 0.0, 0.0, 200.0, 200.0, 1));
    index.upsert(SpatialRect::new("front".into(), 50.0, 50.0, 200.0, 200.0, 10));

    assert_eq!(index.hit_test_point(100.0, 100.0).as_deref(), Some("front"));
    assert_eq!(index.hit_test_point(10.0, 10.0).as_deref(), Some("back"));
    assert_eq!(index.hit_test_point(500.0, 500.0), None);
}

#[test]
fn test_orthogonal_routing_avoids_obstacle() {
    let from = SpatialRect::new("a".into(), 0.0, 0.0, 100.0, 100.0, 1);
    let to = SpatialRect::new("b".into(), 400.0, 200.0, 100.0, 100.0, 2);
    let obstacle = SpatialRect::new("obs".into(), 200.0, 20.0, 100.0, 250.0, 3);

    let routed = route_orthogonal_connector(
        &from,
        &to,
        AnchorSide::Right,
        AnchorSide::Left,
        &[from.clone(), to.clone(), obstacle.clone()],
        24.0,
    );

    assert!(routed.points.len() >= 4);
    // Verify the vertical bridge shifted clear of the obstacle's horizontal span
    let has_clear_x = routed
        .points
        .iter()
        .any(|p| p.x > obstacle.max_x || p.x < obstacle.min_x);
    assert!(has_clear_x);
}

#[test]
fn test_ink_pipeline_simplifies_and_generates_outline() {
    let raw: Vec<InkPoint> = (0..50)
        .map(|i| InkPoint {
            x: i as f64 * 4.0,
            y: (i as f64 * 0.2).sin() * 12.0,
            pressure: 0.3 + 0.5 * (i as f64 / 50.0),
        })
        .collect();

    let simplified = simplify_douglas_peucker(&raw, 1.5);
    assert!(simplified.len() < raw.len());

    let smoothed = smooth_catmull_rom(&simplified, 4);
    assert!(smoothed.len() >= simplified.len());

    let outline = generate_stroke_outline(&smoothed, 6.0);
    assert_eq!(outline.len(), smoothed.len() * 2);
}

#[test]
fn test_hybrid_bm25_vector_search() {
    let mut search = LocalSearchIndex::new();
    search.index_document(SearchDocument {
        id: "n1".into(),
        title: "CRDT Architecture".into(),
        body: "Local-first conflict-free replicated data types using Yjs and IndexedDB.".into(),
        tags: vec!["sync".into(), "offline".into()],
        embedding: None,
    });
    search.index_document(SearchDocument {
        id: "n2".into(),
        title: "Typography Guidelines".into(),
        body: "Font pairings, hierarchy, and color contrast ratios.".into(),
        tags: vec!["design".into()],
        embedding: None,
    });

    let hits = search.search("offline conflict-free CRDT", None, 5);
    assert!(!hits.is_empty());
    assert_eq!(hits[0].id, "n1");
}

#[test]
fn test_auto_organize_dag_expands_for_long_arrow_labels() {
    use canvas_core::layout::{auto_organize_dag, LayoutEdgeInput, LayoutNodeInput};

    let nodes = vec![
        LayoutNodeInput { id: "a".into(), x: 0.0, y: 0.0, width: 200.0, height: 120.0 },
        LayoutNodeInput { id: "b".into(), x: 50.0, y: 20.0, width: 200.0, height: 120.0 },
    ];
    let short_edges = vec![LayoutEdgeInput {
        from_id: "a".into(),
        to_id: "b".into(),
        label: "".into(),
    }];
    let long_edges = vec![LayoutEdgeInput {
        from_id: "a".into(),
        to_id: "b".into(),
        label: "triggers automated deployment pipeline".into(),
    }];

    let pos_short = auto_organize_dag(&nodes, &short_edges, 88.0, 40.0);
    let pos_long = auto_organize_dag(&nodes, &long_edges, 88.0, 40.0);

    let gap_short = pos_short[1].x - (pos_short[0].x + 200.0);
    let gap_long = pos_long[1].x - (pos_long[0].x + 200.0);

    assert!(gap_short >= 88.0);
    assert!(gap_long > gap_short + 150.0, "Long label should widen gap: {} vs {}", gap_long, gap_short);
}

#[test]
fn test_compute_snap_guides_magnetically_aligns() {
    use canvas_core::layout::{compute_snap_guides, LayoutNodeInput};

    let siblings = vec![
        LayoutNodeInput { id: "s1".into(), x: 100.0, y: 200.0, width: 200.0, height: 100.0 },
    ];
    let res = compute_snap_guides(103.5, 400.0, 200.0, 100.0, &siblings, 6.0);
    assert!((res.snapped_x - 100.0).abs() < 1e-6);
    assert_eq!(res.guides.len(), 1);
    assert_eq!(res.guides[0].axis, "x");
}

#[test]
fn test_rust_expression_evaluator() {
    use canvas_core::workflow::evaluate_expression;

    let r1 = evaluate_expression("(125 * 1.2) + sqrt(144) - 2^3");
    assert!(r1.ok);
    assert!((r1.value - 154.0).abs() < 1e-9);
    assert_eq!(r1.formatted, "154");

    let r2 = evaluate_expression("10 / 0");
    assert!(!r2.ok);
}

#[test]
fn test_rust_shape_recognizer_and_pinch() {
    use canvas_core::geometry::Point2D;
    use canvas_core::gesture::{classify_swipe, recognize_shape, solve_pinch_zoom};
    use canvas_core::ink::InkPoint;

    // Straight line
    let line_pts: Vec<InkPoint> = (0..12)
        .map(|i| InkPoint { x: i as f64 * 12.0, y: 40.0, pressure: 0.5 })
        .collect();
    let shape_line = recognize_shape(&line_pts);
    assert_eq!(shape_line.kind, "line");
    assert!(shape_line.confidence > 0.9);

    // Circle
    let circle_pts: Vec<InkPoint> = (0..=36)
        .map(|i| {
            let a = (i as f64 / 36.0) * std::f64::consts::TAU;
            InkPoint { x: 200.0 + 60.0 * a.cos(), y: 200.0 + 60.0 * a.sin(), pressure: 0.5 }
        })
        .collect();
    let shape_circle = recognize_shape(&circle_pts);
    assert_eq!(shape_circle.kind, "circle");

    // Pinch zoom
    let cam = solve_pinch_zoom(
        Point2D { x: 100.0, y: 100.0 },
        Point2D { x: 200.0, y: 100.0 },
        Point2D { x: 50.0, y: 100.0 },
        Point2D { x: 250.0, y: 100.0 },
        0.0,
        0.0,
        1.0,
        0.15,
        4.0,
    );
    assert!((cam.zoom - 2.0).abs() < 1e-6);

    // Swipe right
    let sw = classify_swipe(120.0, 10.0, 180.0);
    assert_eq!(sw.direction, "right");
}

#[test]
fn test_rust_board_analytics_and_overlap_resolver() {
    use canvas_core::analytics::{analyze_board, resolve_overlaps, TaskSummaryInput};
    use canvas_core::layout::{LayoutEdgeInput, LayoutNodeInput};

    let nodes = vec![
        LayoutNodeInput { id: "a".into(), x: 0.0, y: 0.0, width: 200.0, height: 120.0 },
        LayoutNodeInput { id: "b".into(), x: 50.0, y: 40.0, width: 200.0, height: 120.0 },
        LayoutNodeInput { id: "c".into(), x: 600.0, y: 0.0, width: 200.0, height: 120.0 },
    ];
    let edges = vec![
        LayoutEdgeInput { from_id: "a".into(), to_id: "b".into(), label: "next".into() },
    ];
    let tasks = vec![
        TaskSummaryInput { done: true, priority: "high".into(), overdue: false },
        TaskSummaryInput { done: false, priority: "high".into(), overdue: true },
    ];

    let stats = analyze_board(&nodes, &edges, &tasks);
    assert_eq!(stats.cluster_count, 2);
    assert_eq!(stats.overlap_pair_count, 1);
    assert_eq!(stats.high_priority_open, 1);
    assert_eq!(stats.overdue_tasks, 1);

    let resolved = resolve_overlaps(&nodes, 20.0);
    assert_eq!(resolved.len(), 3);
    // Verify a and b no longer overlap
    let ax = resolved[0].x;
    let ay = resolved[0].y;
    let bx = resolved[1].x;
    let by = resolved[1].y;
    let still_overlaps = ax < bx + 200.0 && ax + 200.0 > bx && ay < by + 120.0 && ay + 120.0 > by;
    assert!(!still_overlaps, "Overlapping nodes should be separated");
}

#[test]
fn test_rust_render_buffer_diff_and_data_flow() {
    use canvas_core::layout::LayoutEdgeInput;
    use canvas_core::render_buf::{apply_spatial_diff, build_render_buffer, SpatialDiffBatch};
    use canvas_core::rtree::{SpatialIndex, SpatialRect};
    use canvas_core::workflow::{propagate_data_flow, DataFlowNode};

    let mut idx = SpatialIndex::new();
    let summary = apply_spatial_diff(
        &mut idx,
        SpatialDiffBatch {
            upserts: vec![
                SpatialRect::new("n1".into(), 0.0, 0.0, 200.0, 100.0, 1).with_meta(2, 0x38BDF8),
                SpatialRect::new("n2".into(), 300.0, 0.0, 200.0, 100.0, 2).with_meta(5, 0xF59E0B),
            ],
            removes: vec![],
        },
    );
    assert_eq!(summary.total_indexed, 2);

    let buf = build_render_buffer(&idx, -50.0, -50.0, 600.0, 200.0, 0.8);
    assert_eq!(buf.len(), 16); // 2 nodes * stride 8
    assert_eq!(buf[5], 0.0); // LOD 0 at zoom 0.8
    assert_eq!(buf[6], 2.0); // node_type_id
    assert_eq!(buf[7] as u32, 0x38BDF8); // color_packed exact in IEEE-754 f32
    assert_eq!(buf[14], 5.0);
    assert_eq!(buf[15] as u32, 0xF59E0B);

    let updates = propagate_data_flow(
        &[
            DataFlowNode { id: "c1".into(), kind: "checklist".into(), value: 80.0, expr: None },
            DataFlowNode { id: "c2".into(), kind: "counter".into(), value: 0.0, expr: None },
            DataFlowNode { id: "calc".into(), kind: "calculator".into(), value: 0.0, expr: Some("sum * 2".into()) },
        ],
        &[
            LayoutEdgeInput { from_id: "c1".into(), to_id: "c2".into(), label: "".into() },
            LayoutEdgeInput { from_id: "c2".into(), to_id: "calc".into(), label: "".into() },
        ],
    );
    assert_eq!(updates.len(), 2);
    assert!((updates[0].value - 80.0).abs() < 1e-6);
    assert!((updates[1].value - 160.0).abs() < 1e-6);
}

#[test]
fn test_rust_gamification_engine() {
    use canvas_core::gamify::{compute_gamification_state, GamificationInput};

    let st = compute_gamification_state(&GamificationInput {
        completed_tasks: 5,
        high_priority_done: 2,
        total_nodes: 8,
        total_edges: 4,
        focus_minutes: 10,
        streak_actions: 7,
        rust_wasm_active: true,
    });
    assert!(st.level >= 2);
    assert!(st.combo_multiplier >= 2.0);
    assert_eq!(st.unlocked_count, 6);
}

#[test]
fn test_apply_spatial_diff_10k_incremental() {
    use canvas_core::render_buf::{apply_spatial_diff, SpatialDiffBatch};

    let mut idx = SpatialIndex::new();
    let rects: Vec<SpatialRect> = (0..10_000)
        .map(|i| {
            let col = (i % 100) as f64;
            let row = (i / 100) as f64;
            SpatialRect::new(format!("node-{i}"), col * 320.0, row * 240.0, 260.0, 180.0, i as i32)
                .with_meta((i % 9) as u32, 0x38BDF8)
        })
        .collect();
    idx.bulk_load(rects);
    assert_eq!(idx.len(), 10_000);

    let upserts: Vec<SpatialRect> = (0..50)
        .map(|i| {
            SpatialRect::new(format!("node-{i}"), i as f64 * 10.0, 50.0, 260.0, 180.0, i as i32)
                .with_meta(1, 0x10B981)
        })
        .collect();
    let removes: Vec<String> = (100..110).map(|i| format!("node-{i}")).collect();

    let start = Instant::now();
    let summary = apply_spatial_diff(&mut idx, SpatialDiffBatch { upserts, removes });
    let elapsed_ms = start.elapsed().as_secs_f64() * 1000.0;

    assert_eq!(summary.upserted, 50);
    assert_eq!(summary.removed, 10);
    assert_eq!(summary.total_indexed, 9_990);
    let budget_ms = if cfg!(debug_assertions) { 20.0 } else { 5.0 };
    assert!(
        elapsed_ms < budget_ms,
        "apply_spatial_diff(50 upserts + 10 removes on 10k) took {elapsed_ms:.2}ms (budget {budget_ms}ms)"
    );
}
