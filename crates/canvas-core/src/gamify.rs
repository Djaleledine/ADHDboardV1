use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Deserialize)]
pub struct GamificationInput {
    pub completed_tasks: usize,
    pub high_priority_done: usize,
    pub total_nodes: usize,
    pub total_edges: usize,
    pub focus_minutes: usize,
    pub streak_actions: usize,
    pub rust_wasm_active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AchievementBadge {
    pub id: String,
    pub title: String,
    pub description: String,
    pub icon: String,
    pub unlocked: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GamificationState {
    pub total_xp: usize,
    pub level: usize,
    pub rank_title: String,
    pub xp_in_level: usize,
    pub xp_for_next_level: usize,
    pub progress_pct: f64,
    pub combo_multiplier: f64,
    pub badges: Vec<AchievementBadge>,
    pub unlocked_count: usize,
}

/// Pure-Rust ADHD gamification, XP curve, combo multiplier, and achievement engine.
pub fn compute_gamification_state(input: &GamificationInput) -> GamificationState {
    let combo_multiplier = (1.0 + (input.streak_actions.min(10) as f64) * 0.15).min(2.5);

    let base_xp = input.completed_tasks * 25
        + input.high_priority_done * 20
        + input.total_nodes * 5
        + input.total_edges * 8
        + input.focus_minutes * 4;

    let total_xp = ((base_xp as f64) * combo_multiplier).round() as usize;

    // Progressive RPG level curve: level L needs 120 * L XP
    let mut level = 1usize;
    let mut remaining = total_xp;
    loop {
        let needed = 120 * level;
        if remaining >= needed && level < 99 {
            remaining -= needed;
            level += 1;
        } else {
            break;
        }
    }
    let xp_for_next_level = 120 * level;
    let progress_pct = ((remaining as f64 / xp_for_next_level as f64) * 100.0).clamp(0.0, 100.0);

    let rank_title = match level {
        1 => "Spark Seeker",
        2..=3 => "Idea Mapper",
        4..=5 => "Flow Architect",
        6..=8 => "Hyperfocus Wizard",
        9..=12 => "Spatial Commander",
        _ => "Rust Grandmaster",
    }
    .to_string();

    let badges = vec![
        AchievementBadge {
            id: "first-spark".into(),
            title: "First Spark".into(),
            description: "Place 3+ cards on your spatial OS".into(),
            icon: "⚡".into(),
            unlocked: input.total_nodes >= 3,
        },
        AchievementBadge {
            id: "task-crusher".into(),
            title: "Task Crusher".into(),
            description: "Complete 3+ tasks across checklists or Kanban".into(),
            icon: "✅".into(),
            unlocked: input.completed_tasks >= 3,
        },
        AchievementBadge {
            id: "graph-weaver".into(),
            title: "Graph Weaver".into(),
            description: "Connect 3+ cards with live arrows".into(),
            icon: "🕸️".into(),
            unlocked: input.total_edges >= 3,
        },
        AchievementBadge {
            id: "hyperfocus-hero".into(),
            title: "Hyperfocus Hero".into(),
            description: "Log 5+ minutes in Hyperfocus Pomodoro mode".into(),
            icon: "🧠".into(),
            unlocked: input.focus_minutes >= 5,
        },
        AchievementBadge {
            id: "combo-fire".into(),
            title: "On Fire (2x Combo)".into(),
            description: "Chain 7+ actions in a single flow session".into(),
            icon: "🔥".into(),
            unlocked: input.streak_actions >= 7,
        },
        AchievementBadge {
            id: "rust-native".into(),
            title: "Bare-Metal Rust".into(),
            description: "Run the compiled Rust/WASM spatial core".into(),
            icon: "🦀".into(),
            unlocked: input.rust_wasm_active,
        },
    ];

    let unlocked_count = badges.iter().filter(|b| b.unlocked).count();

    GamificationState {
        total_xp,
        level,
        rank_title,
        xp_in_level: remaining,
        xp_for_next_level,
        progress_pct,
        combo_multiplier,
        badges,
        unlocked_count,
    }
}
