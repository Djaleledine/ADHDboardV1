use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum CueTriggerType {
    Keyword,
    Time,
    Both,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CueRuleInput {
    pub id: String,
    pub target_node_id: String,
    pub label: String,
    pub trigger_type: CueTriggerType,
    #[serde(default)]
    pub phrases: Vec<String>,
    #[serde(default)]
    pub synonyms: Vec<String>,
    #[serde(default)]
    pub trigger_at_sec: Option<u32>,
    #[serde(default)]
    pub priority: i32,
    #[serde(default = "default_cooldown_ms")]
    pub cooldown_ms: u64,
    #[serde(default = "default_true")]
    pub enabled: bool,
}

fn default_cooldown_ms() -> u64 {
    5000
}

fn default_true() -> bool {
    true
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct CueMatch {
    pub rule_id: String,
    pub target_node_id: String,
    pub label: String,
    pub reason: String,
    pub score: f64,
    pub matched_phrase: Option<String>,
    pub triggered_at_ms: u64,
}

#[derive(Debug, Clone)]
struct PhraseEntry {
    rule_idx: usize,
    tokens: Vec<String>,
    display: String,
    char_len: usize,
}

#[derive(Debug, Clone)]
struct TimerEntry {
    trigger_at_sec: u32,
    rule_idx: usize,
}

#[derive(Debug, Clone, Default)]
pub struct CueEngine {
    rules: Vec<CueRuleInput>,
    phrase_index: HashMap<String, Vec<PhraseEntry>>,
    timer_wheel: Vec<TimerEntry>,
    timer_cursor: usize,
    last_fired_ms: HashMap<String, u64>,
    fired_timers: HashSet<String>,
}

/// Normalizes text into lowercase Unicode alphanumeric word tokens.
///
/// Non-alphanumeric characters (punctuation, whitespace, hyphens, apostrophes) act as
/// word boundaries so `"enterprise-pricing."` becomes `["enterprise", "pricing"]`.
pub fn tokenize(text: &str) -> Vec<String> {
    let mut tokens = Vec::new();
    let mut current = String::new();
    for ch in text.chars() {
        if ch.is_alphanumeric() {
            if ch.is_ascii() {
                current.push(ch.to_ascii_lowercase());
            } else {
                for lc in ch.to_lowercase() {
                    current.push(lc);
                }
            }
        } else if !current.is_empty() {
            tokens.push(std::mem::take(&mut current));
        }
    }
    if !current.is_empty() {
        tokens.push(current);
    }
    tokens
}

impl CueEngine {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn rule_count(&self) -> usize {
        self.rules.len()
    }

    /// Replaces the loaded rule set, rebuilding the inverted first-token index and sorted timer wheel.
    pub fn load_rules(&mut self, rules: Vec<CueRuleInput>) -> usize {
        self.rules = rules;
        self.phrase_index.clear();
        self.timer_wheel.clear();
        self.timer_cursor = 0;
        self.last_fired_ms.clear();
        self.fired_timers.clear();

        for (rule_idx, rule) in self.rules.iter().enumerate() {
            if !rule.enabled {
                continue;
            }

            if matches!(rule.trigger_type, CueTriggerType::Keyword | CueTriggerType::Both) {
                for raw in rule.phrases.iter().chain(rule.synonyms.iter()) {
                    let tokens = tokenize(raw);
                    if tokens.is_empty() {
                        continue;
                    }
                    let display = raw.trim();
                    let display_str = if display.is_empty() {
                        tokens.join(" ")
                    } else {
                        display.to_string()
                    };
                    let char_len = display_str.chars().count();
                    let first = tokens[0].clone();
                    self.phrase_index.entry(first).or_default().push(PhraseEntry {
                        rule_idx,
                        tokens,
                        display: display_str,
                        char_len,
                    });
                }
            }

            if matches!(rule.trigger_type, CueTriggerType::Time | CueTriggerType::Both) {
                if let Some(sec) = rule.trigger_at_sec {
                    self.timer_wheel.push(TimerEntry {
                        trigger_at_sec: sec,
                        rule_idx,
                    });
                }
            }
        }

        // Deterministic sort: earliest trigger time, then highest priority, then rule ID.
        let rules_ref = &self.rules;
        self.timer_wheel.sort_by(|a, b| {
            a.trigger_at_sec
                .cmp(&b.trigger_at_sec)
                .then_with(|| rules_ref[b.rule_idx].priority.cmp(&rules_ref[a.rule_idx].priority))
                .then_with(|| rules_ref[a.rule_idx].id.cmp(&rules_ref[b.rule_idx].id))
        });

        self.rules.len()
    }

    /// Evaluates a transcript chunk against all enabled keyword/both rules using contiguous
    /// word-boundary token matching, per-rule cooldowns, and priority/length ranking.
    pub fn match_transcript_chunk(&mut self, text: &str, now_ms: u64) -> Vec<CueMatch> {
        if self.phrase_index.is_empty() || text.is_empty() {
            return Vec::new();
        }

        let tokens = tokenize(text);
        if tokens.is_empty() {
            return Vec::new();
        }

        // Map rule_idx -> best matching (phrase_token_len, phrase_char_len, display)
        let mut best_by_rule: HashMap<usize, (usize, usize, &str)> = HashMap::new();

        for pos in 0..tokens.len() {
            let Some(candidates) = self.phrase_index.get(&tokens[pos]) else {
                continue;
            };
            let remaining = tokens.len() - pos;
            for entry in candidates {
                let plen = entry.tokens.len();
                if plen > remaining {
                    continue;
                }
                // First token already matched via HashMap lookup; verify remaining tokens contiguously.
                let mut all_match = true;
                for offset in 1..plen {
                    if tokens[pos + offset] != entry.tokens[offset] {
                        all_match = false;
                        break;
                    }
                }
                if !all_match {
                    continue;
                }

                let rule = &self.rules[entry.rule_idx];
                if !rule.enabled {
                    continue;
                }
                if let Some(&last_ms) = self.last_fired_ms.get(&rule.id) {
                    if now_ms < last_ms.saturating_add(rule.cooldown_ms) {
                        continue;
                    }
                }

                let replace = match best_by_rule.get(&entry.rule_idx) {
                    None => true,
                    Some(&(prev_plen, prev_clen, _)) => {
                        plen > prev_plen || (plen == prev_plen && entry.char_len > prev_clen)
                    }
                };
                if replace {
                    best_by_rule.insert(entry.rule_idx, (plen, entry.char_len, &entry.display));
                }
            }
        }

        if best_by_rule.is_empty() {
            return Vec::new();
        }

        let mut ranked: Vec<(usize, usize, usize, &str)> = best_by_rule
            .into_iter()
            .map(|(rule_idx, (plen, clen, display))| (rule_idx, plen, clen, display))
            .collect();

        let rules_ref = &self.rules;
        ranked.sort_by(|a, b| {
            rules_ref[b.0]
                .priority
                .cmp(&rules_ref[a.0].priority)
                .then_with(|| b.1.cmp(&a.1))
                .then_with(|| b.2.cmp(&a.2))
                .then_with(|| rules_ref[a.0].id.cmp(&rules_ref[b.0].id))
        });

        let mut matches = Vec::with_capacity(ranked.len());
        for (rule_idx, plen, clen, display) in ranked {
            let rule = &self.rules[rule_idx];
            self.last_fired_ms.insert(rule.id.clone(), now_ms);
            let score = rule.priority as f64 + (plen as f64) * 0.5 + (clen as f64) * 0.01;
            matches.push(CueMatch {
                rule_id: rule.id.clone(),
                target_node_id: rule.target_node_id.clone(),
                label: rule.label.clone(),
                reason: format!("keyword:{}", display),
                score,
                matched_phrase: Some(display.to_string()),
                triggered_at_ms: now_ms,
            });
        }

        matches
    }

    /// Advances the elapsed-call timer wheel in amortized O(k), firing due rules exactly once.
    pub fn tick_clock(&mut self, elapsed_sec: u32, now_ms: u64) -> Vec<CueMatch> {
        let mut due = Vec::new();
        while self.timer_cursor < self.timer_wheel.len() {
            let entry = &self.timer_wheel[self.timer_cursor];
            if entry.trigger_at_sec > elapsed_sec {
                break;
            }
            let rule_idx = entry.rule_idx;
            let trigger_at_sec = entry.trigger_at_sec;
            self.timer_cursor += 1;

            let rule = &self.rules[rule_idx];
            if !rule.enabled || self.fired_timers.contains(&rule.id) {
                continue;
            }
            self.fired_timers.insert(rule.id.clone());
            self.last_fired_ms.insert(rule.id.clone(), now_ms);
            due.push((rule_idx, trigger_at_sec));
        }

        let rules_ref = &self.rules;
        due.sort_by(|a, b| {
            rules_ref[b.0]
                .priority
                .cmp(&rules_ref[a.0].priority)
                .then_with(|| a.1.cmp(&b.1))
                .then_with(|| rules_ref[a.0].id.cmp(&rules_ref[b.0].id))
        });

        due.into_iter()
            .map(|(rule_idx, trigger_at_sec)| {
                let rule = &self.rules[rule_idx];
                CueMatch {
                    rule_id: rule.id.clone(),
                    target_node_id: rule.target_node_id.clone(),
                    label: rule.label.clone(),
                    reason: format!("timer:{}s", trigger_at_sec),
                    score: rule.priority as f64,
                    matched_phrase: None,
                    triggered_at_ms: now_ms,
                }
            })
            .collect()
    }

    /// Clears cooldowns and fired timer state so rules can re-fire (e.g. after clock scrub or dry-run reset).
    pub fn reset(&mut self) {
        self.last_fired_ms.clear();
        self.fired_timers.clear();
        self.timer_cursor = 0;
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::time::Instant;

    fn sample_rule(
        id: &str,
        target: &str,
        trigger_type: CueTriggerType,
        phrases: &[&str],
        synonyms: &[&str],
        trigger_at_sec: Option<u32>,
        priority: i32,
        cooldown_ms: u64,
    ) -> CueRuleInput {
        CueRuleInput {
            id: id.into(),
            target_node_id: target.into(),
            label: format!("Label {}", id),
            trigger_type,
            phrases: phrases.iter().map(|s| s.to_string()).collect(),
            synonyms: synonyms.iter().map(|s| s.to_string()).collect(),
            trigger_at_sec,
            priority,
            cooldown_ms,
            enabled: true,
        }
    }

    #[test]
    fn cue_engine_ignores_substrings_and_enforces_cooldown_across_revised_chunks() {
        let mut engine = CueEngine::new();
        engine.load_rules(vec![sample_rule(
            "r1",
            "node-pricing",
            CueTriggerType::Keyword,
            &["soc 2", "pricing"],
            &["security audit"],
            None,
            10,
            5000,
        )]);

        assert!(engine.match_transcript_chunk("associate", 1000).is_empty());

        let m1 = engine.match_transcript_chunk("enterprise-pricing.", 1000);
        assert_eq!(m1.len(), 1);
        assert_eq!(m1[0].rule_id, "r1");
        assert_eq!(m1[0].matched_phrase.as_deref(), Some("pricing"));

        // Revised chunk 200ms later is suppressed by 5000ms cooldown
        assert!(engine
            .match_transcript_chunk("enterprise pricing details", 1200)
            .is_empty());

        // Same phrase 6000ms later matches again
        let m2 = engine.match_transcript_chunk("enterprise pricing details", 7000);
        assert_eq!(m2.len(), 1);
        assert_eq!(m2[0].rule_id, "r1");
    }

    #[test]
    fn cue_engine_ranks_multi_match_by_priority_then_phrase_length() {
        let mut engine = CueEngine::new();
        engine.load_rules(vec![
            sample_rule(
                "low-long",
                "n1",
                CueTriggerType::Keyword,
                &["enterprise security audit"],
                &[],
                None,
                5,
                1000,
            ),
            sample_rule(
                "high-short",
                "n2",
                CueTriggerType::Keyword,
                &["security"],
                &[],
                None,
                20,
                1000,
            ),
            sample_rule(
                "tie-longer",
                "n3",
                CueTriggerType::Keyword,
                &["security audit"],
                &[],
                None,
                20,
                1000,
            ),
        ]);

        let matches = engine.match_transcript_chunk("enterprise security audit", 1000);
        assert_eq!(matches.len(), 3);
        assert_eq!(matches[0].rule_id, "tie-longer");
        assert_eq!(matches[1].rule_id, "high-short");
        assert_eq!(matches[2].rule_id, "low-long");
    }

    #[test]
    fn cue_engine_timer_wheel_fires_once_and_supports_scrub_reset() {
        let mut engine = CueEngine::new();
        engine.load_rules(vec![sample_rule(
            "t1",
            "node-timer",
            CueTriggerType::Time,
            &[],
            &[],
            Some(120),
            10,
            5000,
        )]);

        assert!(engine.tick_clock(119, 1000).is_empty());
        let f1 = engine.tick_clock(120, 2000);
        assert_eq!(f1.len(), 1);
        assert_eq!(f1[0].rule_id, "t1");
        assert_eq!(f1[0].reason, "timer:120s");
        assert!(engine.tick_clock(125, 3000).is_empty());

        engine.reset();
        let f2 = engine.tick_clock(120, 4000);
        assert_eq!(f2.len(), 1);
        assert_eq!(f2[0].rule_id, "t1");
    }

    #[test]
    fn cue_engine_200_rules_under_100us_per_chunk() {
        let mut rules = Vec::with_capacity(200);
        for i in 0..200 {
            rules.push(CueRuleInput {
                id: format!("rule-{i}"),
                target_node_id: format!("node-{i}"),
                label: format!("Cue {i}"),
                trigger_type: CueTriggerType::Keyword,
                phrases: vec![
                    format!("alpha topic{i}"),
                    format!("beta metric{i}"),
                    format!("gamma workflow{i}"),
                    format!("delta security{i}"),
                ],
                synonyms: vec![],
                trigger_at_sec: None,
                priority: (i % 10) as i32,
                cooldown_ms: 0,
                enabled: true,
            });
        }
        let mut engine = CueEngine::new();
        assert_eq!(engine.load_rules(rules), 200);

        let chunk = "Let's discuss the enterprise roadmap, delta security42 compliance, and Q4 budget targets.";
        let iterations = 1_000u32;
        let start = Instant::now();
        let mut total_hits = 0usize;
        for i in 0..iterations {
            total_hits += engine.match_transcript_chunk(chunk, i as u64).len();
        }
        let elapsed = start.elapsed();
        assert_eq!(total_hits, iterations as usize);
        if !cfg!(debug_assertions) {
            let mean_us = elapsed.as_secs_f64() * 1_000_000.0 / iterations as f64;
            assert!(
                mean_us < 100.0,
                "Expected < 100 us per chunk over 200 rules, got {mean_us:.2} us"
            );
        }
    }
}
