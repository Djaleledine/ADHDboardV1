use canvas_core::camera::{
    compute_fit_camera, follow_peer_camera, pan_by_screen_delta, screen_to_world,
    solve_pinch_camera, spring_step_camera, step_fly_to_camera, world_to_screen, zoom_at_point,
    CameraState, DEFAULT_SPRING_DAMPING, DEFAULT_SPRING_STIFFNESS, MAX_ZOOM, MIN_ZOOM,
};
use canvas_core::cue_engine::{tokenize, CueEngine, CueRuleInput, CueTriggerType};
use canvas_core::geometry::Point2D;
use canvas_core::rtree::WorldBounds;
use std::time::Instant;

#[test]
fn test_camera_affine_round_trip_and_zoom_at_point() {
    let cam = CameraState {
        x: -120.0,
        y: 340.0,
        zoom: 1.75,
    };
    let pt = Point2D { x: 512.25, y: -88.5 };
    let screen = world_to_screen(pt, cam);
    let back = screen_to_world(screen, cam);
    assert!((back.x - pt.x).abs() < 1e-9);
    assert!((back.y - pt.y).abs() < 1e-9);

    let anchor_screen = Point2D { x: 640.0, y: 360.0 };
    let anchor_world_before = screen_to_world(anchor_screen, cam);
    let zoomed = zoom_at_point(cam, anchor_screen, 1.5);
    let anchor_world_after = screen_to_world(anchor_screen, zoomed);
    assert!((anchor_world_after.x - anchor_world_before.x).abs() < 1e-9);
    assert!((anchor_world_after.y - anchor_world_before.y).abs() < 1e-9);

    // Non-positive / non-finite factors leave zoom unchanged and finite
    let bad = zoom_at_point(cam, anchor_screen, f64::NAN);
    assert!(bad.x.is_finite() && bad.y.is_finite() && bad.zoom.is_finite());
    assert!((bad.zoom - cam.zoom).abs() < 1e-9);
}

#[test]
fn test_camera_pan_and_fit() {
    let cam = CameraState {
        x: 100.0,
        y: 200.0,
        zoom: 2.0,
    };
    let panned = pan_by_screen_delta(cam, 100.0, -40.0);
    assert!((panned.x - 50.0).abs() < 1e-9);
    assert!((panned.y - 220.0).abs() < 1e-9);

    let bounds = WorldBounds {
        min_x: 100.0,
        min_y: 200.0,
        max_x: 1100.0,
        max_y: 700.0,
    };
    let fit = compute_fit_camera(&bounds, 1280.0, 800.0, 40.0);
    let center_screen = world_to_screen(Point2D { x: 600.0, y: 450.0 }, fit);
    assert!((center_screen.x - 640.0).abs() < 1e-6);
    assert!((center_screen.y - 400.0).abs() < 1e-6);
    assert!(fit.zoom >= MIN_ZOOM && fit.zoom <= MAX_ZOOM);
    assert!(1000.0 * fit.zoom <= 1200.0 + 1e-6);
    assert!(500.0 * fit.zoom <= 720.0 + 1e-6);
}

#[test]
fn test_camera_pinch_integration_preserves_anchor() {
    let cam = CameraState {
        x: 200.0,
        y: -150.0,
        zoom: 1.0,
    };
    let p1_prev = Point2D { x: 300.0, y: 300.0 };
    let p2_prev = Point2D { x: 500.0, y: 300.0 };
    let mid_prev = Point2D { x: 400.0, y: 300.0 };
    let world_anchor = screen_to_world(mid_prev, cam);

    // Spread fingers 2x around (400, 300)
    let p1_curr = Point2D { x: 200.0, y: 300.0 };
    let p2_curr = Point2D { x: 600.0, y: 300.0 };
    let pinched = solve_pinch_camera(p1_prev, p2_prev, p1_curr, p2_curr, cam);
    assert!((pinched.zoom - 2.0).abs() < 1e-6);
    let after_cam = CameraState {
        x: pinched.x,
        y: pinched.y,
        zoom: pinched.zoom,
    };
    let screen_after = world_to_screen(world_anchor, after_cam);
    assert!((screen_after.x - 400.0).abs() < 1e-6);
    assert!((screen_after.y - 300.0).abs() < 1e-6);
}

#[test]
fn test_camera_follow_peer_centers_viewport() {
    let peer_x = 1234.5;
    let peer_y = -678.25;
    for zoom in [0.5, 1.0, 2.5] {
        let cam = follow_peer_camera(peer_x, peer_y, 1280.0, 800.0, zoom);
        let screen = world_to_screen(Point2D { x: peer_x, y: peer_y }, cam);
        assert!(
            (screen.x - 640.0).abs() < 1e-6,
            "zoom={zoom}: expected screen.x=640.0, got {}",
            screen.x
        );
        assert!(
            (screen.y - 400.0).abs() < 1e-6,
            "zoom={zoom}: expected screen.y=400.0, got {}",
            screen.y
        );
    }

    let clamped = follow_peer_camera(peer_x, peer_y, 1280.0, 800.0, 0.0);
    assert!((clamped.zoom - MIN_ZOOM).abs() < 1e-9);
    assert!(clamped.x.is_finite() && clamped.y.is_finite());

    let clamped_neg = follow_peer_camera(peer_x, peer_y, 1280.0, 800.0, -3.0);
    assert!((clamped_neg.zoom - MIN_ZOOM).abs() < 1e-9);
    assert!(clamped_neg.x.is_finite() && clamped_neg.y.is_finite());
}

#[test]
fn test_camera_spring_step_clamps_huge_dt_and_snaps_on_zero_duration() {
    let start = CameraState {
        x: 0.0,
        y: 0.0,
        zoom: 1.0,
    };
    let target = CameraState {
        x: 1000.0,
        y: -500.0,
        zoom: 2.0,
    };
    let zero_vel = CameraState {
        x: 0.0,
        y: 0.0,
        zoom: 0.0,
    };

    // Huge dt_s (tab resume) clamps to 0.05s and matches explicit 0.05s step
    let huge = spring_step_camera(
        start,
        target,
        zero_vel,
        5.0,
        DEFAULT_SPRING_STIFFNESS,
        DEFAULT_SPRING_DAMPING,
    );
    let clamped = spring_step_camera(
        start,
        target,
        zero_vel,
        0.05,
        DEFAULT_SPRING_STIFFNESS,
        DEFAULT_SPRING_DAMPING,
    );
    assert!((huge.camera.x - clamped.camera.x).abs() < 1e-12);
    assert!((huge.camera.y - clamped.camera.y).abs() < 1e-12);
    assert!((huge.camera.zoom - clamped.camera.zoom).abs() < 1e-12);
    assert!(huge.camera.x > 0.0 && huge.camera.x < target.x);
    assert!(huge.camera.y < 0.0 && huge.camera.y > target.y);

    // Monotonic convergence with zero NaN/overshoot explosion
    let mut curr = start;
    let mut vel = zero_vel;
    let mut prev_dist = f64::INFINITY;
    let mut settled = false;
    for _ in 0..120 {
        let step = spring_step_camera(
            curr,
            target,
            vel,
            0.016,
            DEFAULT_SPRING_STIFFNESS,
            DEFAULT_SPRING_DAMPING,
        );
        assert!(step.camera.x.is_finite() && step.camera.y.is_finite() && step.camera.zoom.is_finite());
        let dist = (target.x - step.camera.x).hypot(target.y - step.camera.y);
        assert!(dist <= prev_dist + 1e-6);
        prev_dist = dist;
        curr = step.camera;
        vel = step.velocity;
        if step.settled {
            settled = true;
            break;
        }
    }
    assert!(settled);
    assert!((curr.x - target.x).abs() < 1e-9);
    assert!((curr.y - target.y).abs() < 1e-9);
    assert!((curr.zoom - target.zoom).abs() < 1e-9);

    // duration_ms == 0 snaps instantaneously
    let instant = step_fly_to_camera(
        start,
        target,
        zero_vel,
        0.016,
        0,
        DEFAULT_SPRING_STIFFNESS,
        DEFAULT_SPRING_DAMPING,
    );
    assert!(instant.settled);
    assert_eq!(instant.camera, target);
    assert_eq!(instant.velocity, zero_vel);
}

#[test]
fn test_cue_engine_unicode_synonyms_disabled_and_both_trigger() {
    assert_eq!(tokenize("enterprise-pricing."), vec!["enterprise", "pricing"]);
    assert_eq!(tokenize("Café résumé! SOC-2"), vec!["café", "résumé", "soc", "2"]);

    let mut engine = CueEngine::new();
    let count = engine.load_rules(vec![
        CueRuleInput {
            id: "both-1".into(),
            target_node_id: "node-sec".into(),
            label: "Security Battlecard".into(),
            trigger_type: CueTriggerType::Both,
            phrases: vec!["soc 2".into()],
            synonyms: vec!["security audit".into(), "iso 27001".into()],
            trigger_at_sec: Some(90),
            priority: 50,
            cooldown_ms: 5000,
            enabled: true,
        },
        CueRuleInput {
            id: "disabled-1".into(),
            target_node_id: "node-off".into(),
            label: "Disabled".into(),
            trigger_type: CueTriggerType::Both,
            phrases: vec!["security audit".into()],
            synonyms: vec![],
            trigger_at_sec: Some(10),
            priority: 99,
            cooldown_ms: 0,
            enabled: false,
        },
    ]);
    assert_eq!(count, 2);

    // Synonym triggers enabled rule; disabled rule ignored
    let m = engine.match_transcript_chunk("Can you share your security-audit report?", 1000);
    assert_eq!(m.len(), 1);
    assert_eq!(m[0].rule_id, "both-1");
    assert_eq!(m[0].matched_phrase.as_deref(), Some("security audit"));

    // Timer ignores disabled rule at 10s, fires enabled rule at 90s once
    assert!(engine.tick_clock(60, 2000).is_empty());
    let t = engine.tick_clock(90, 3000);
    assert_eq!(t.len(), 1);
    assert_eq!(t[0].rule_id, "both-1");
    assert!(engine.tick_clock(120, 4000).is_empty());

    // Reset allows both timer and keyword cooldown to fire again.
    // A `both` rule shares cooldown across timer & keyword so it doesn't double-fire back-to-back.
    engine.reset();
    assert_eq!(engine.tick_clock(90, 5000).len(), 1);
    assert!(engine.match_transcript_chunk("SOC-2 compliance", 5000).is_empty());
    assert_eq!(engine.match_transcript_chunk("SOC-2 compliance", 10_000).len(), 1);
}

#[test]
fn test_cue_engine_200_rules_latency_budget() {
    let rules: Vec<CueRuleInput> = (0..200)
        .map(|i| CueRuleInput {
            id: format!("r-{i}"),
            target_node_id: format!("n-{i}"),
            label: format!("Card {i}"),
            trigger_type: CueTriggerType::Keyword,
            phrases: vec![
                format!("pricing tier{i}"),
                format!("compliance check{i}"),
                format!("deployment guide{i}"),
                format!("sla target{i}"),
            ],
            synonyms: vec![format!("alt phrase{i}")],
            trigger_at_sec: None,
            priority: (i % 7) as i32,
            cooldown_ms: 0,
            enabled: true,
        })
        .collect();

    let mut engine = CueEngine::new();
    engine.load_rules(rules);

    let start = Instant::now();
    let mut hits = 0usize;
    for i in 0..500 {
        hits += engine
            .match_transcript_chunk("We need your compliance check123 and pricing tier7.", i)
            .len();
    }
    let elapsed = start.elapsed();
    assert_eq!(hits, 1000);
    if !cfg!(debug_assertions) {
        let mean_us = elapsed.as_secs_f64() * 1_000_000.0 / 500.0;
        assert!(mean_us < 100.0, "Mean chunk latency {mean_us:.2}us exceeded 100us budget");
    }
}
