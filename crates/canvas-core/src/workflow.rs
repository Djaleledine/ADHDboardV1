use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet, VecDeque};

use crate::layout::{LayoutEdgeInput, LayoutNodeInput};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ExprEvalResult {
    pub ok: bool,
    pub value: f64,
    pub formatted: String,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct WorkflowStepInput {
    pub id: String,
    pub title: String,
    pub done: bool,
    pub depends_on: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorkflowStats {
    pub total_steps: usize,
    pub completed_steps: usize,
    pub progress_pct: f64,
    pub ready_step_ids: Vec<String>,
    pub blocked_step_ids: Vec<String>,
    pub critical_path_len: usize,
    pub has_cycle: bool,
    pub execution_order: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct BoardTopoResult {
    pub order: Vec<String>,
    pub has_cycle: bool,
    pub cycle_node_ids: Vec<String>,
    pub max_depth: usize,
}

/// Pure-Rust recursive-descent mathematical expression evaluator.
/// Supports +, -, *, /, %, ^, parentheses, unary +/-, constants (pi, e),
/// and functions: sqrt, abs, round, floor, ceil, sin, cos, tan, ln, log10, min, max, pow.
pub fn evaluate_expression(expr: &str) -> ExprEvalResult {
    let trimmed = expr.trim();
    if trimmed.is_empty() {
        return ExprEvalResult {
            ok: false,
            value: 0.0,
            formatted: "0".to_string(),
            error: Some("Empty expression".to_string()),
        };
    }

    let mut parser = ExprParser::new(trimmed);
    match parser.parse_expr() {
        Ok(val) => {
            parser.skip_ws();
            if parser.pos < parser.chars.len() {
                return ExprEvalResult {
                    ok: false,
                    value: 0.0,
                    formatted: "Err".to_string(),
                    error: Some(format!("Unexpected token at position {}", parser.pos)),
                };
            }
            if !val.is_finite() {
                return ExprEvalResult {
                    ok: false,
                    value: 0.0,
                    formatted: "Err".to_string(),
                    error: Some("Result is not finite (division by zero or overflow)".to_string()),
                };
            }
            let formatted = format_number(val);
            ExprEvalResult {
                ok: true,
                value: val,
                formatted,
                error: None,
            }
        }
        Err(msg) => ExprEvalResult {
            ok: false,
            value: 0.0,
            formatted: "Err".to_string(),
            error: Some(msg),
        },
    }
}

fn format_number(v: f64) -> String {
    if (v - v.round()).abs() < 1e-10 && v.abs() < 1e15 {
        format!("{}", v.round() as i64)
    } else {
        let s = format!("{:.8}", v);
        s.trim_end_matches('0').trim_end_matches('.').to_string()
    }
}

struct ExprParser {
    chars: Vec<char>,
    pos: usize,
}

impl ExprParser {
    fn new(input: &str) -> Self {
        Self {
            chars: input.chars().collect(),
            pos: 0,
        }
    }

    fn skip_ws(&mut self) {
        while self.pos < self.chars.len() && self.chars[self.pos].is_whitespace() {
            self.pos += 1;
        }
    }

    fn peek(&self) -> Option<char> {
        self.chars.get(self.pos).copied()
    }

    fn parse_expr(&mut self) -> Result<f64, String> {
        let mut left = self.parse_term()?;
        loop {
            self.skip_ws();
            match self.peek() {
                Some('+') => {
                    self.pos += 1;
                    left += self.parse_term()?;
                }
                Some('-') => {
                    self.pos += 1;
                    left -= self.parse_term()?;
                }
                _ => break,
            }
        }
        Ok(left)
    }

    fn parse_term(&mut self) -> Result<f64, String> {
        let mut left = self.parse_power()?;
        loop {
            self.skip_ws();
            match self.peek() {
                Some('*') | Some('×') => {
                    self.pos += 1;
                    left *= self.parse_power()?;
                }
                Some('/') | Some('÷') => {
                    self.pos += 1;
                    let rhs = self.parse_power()?;
                    if rhs.abs() < 1e-15 {
                        return Err("Division by zero".to_string());
                    }
                    left /= rhs;
                }
                Some('%') => {
                    self.pos += 1;
                    let rhs = self.parse_power()?;
                    if rhs.abs() < 1e-15 {
                        return Err("Modulo by zero".to_string());
                    }
                    left %= rhs;
                }
                _ => break,
            }
        }
        Ok(left)
    }

    fn parse_power(&mut self) -> Result<f64, String> {
        let base = self.parse_unary()?;
        self.skip_ws();
        if self.peek() == Some('^') {
            self.pos += 1;
            let exp = self.parse_power()?;
            Ok(base.powf(exp))
        } else {
            Ok(base)
        }
    }

    fn parse_unary(&mut self) -> Result<f64, String> {
        self.skip_ws();
        match self.peek() {
            Some('+') => {
                self.pos += 1;
                self.parse_unary()
            }
            Some('-') => {
                self.pos += 1;
                Ok(-self.parse_unary()?)
            }
            _ => self.parse_primary(),
        }
    }

    fn parse_primary(&mut self) -> Result<f64, String> {
        self.skip_ws();
        let Some(c) = self.peek() else {
            return Err("Unexpected end of expression".to_string());
        };

        if c == '(' {
            self.pos += 1;
            let val = self.parse_expr()?;
            self.skip_ws();
            if self.peek() != Some(')') {
                return Err("Missing closing parenthesis".to_string());
            }
            self.pos += 1;
            return Ok(val);
        }

        if c.is_ascii_digit() || c == '.' {
            return self.parse_number();
        }

        if c.is_ascii_alphabetic() || c == '_' {
            return self.parse_ident();
        }

        Err(format!("Unexpected character '{}'", c))
    }

    fn parse_number(&mut self) -> Result<f64, String> {
        let start = self.pos;
        let mut seen_dot = false;
        while let Some(c) = self.peek() {
            if c.is_ascii_digit() {
                self.pos += 1;
            } else if c == '.' && !seen_dot {
                seen_dot = true;
                self.pos += 1;
            } else {
                break;
            }
        }
        let s: String = self.chars[start..self.pos].iter().collect();
        s.parse::<f64>()
            .map_err(|_| format!("Invalid number '{}'", s))
    }

    fn parse_ident(&mut self) -> Result<f64, String> {
        let start = self.pos;
        while let Some(c) = self.peek() {
            if c.is_ascii_alphanumeric() || c == '_' {
                self.pos += 1;
            } else {
                break;
            }
        }
        let name: String = self.chars[start..self.pos]
            .iter()
            .collect::<String>()
            .to_lowercase();
        self.skip_ws();

        if self.peek() == Some('(') {
            self.pos += 1;
            let mut args = Vec::new();
            self.skip_ws();
            if self.peek() != Some(')') {
                loop {
                    args.push(self.parse_expr()?);
                    self.skip_ws();
                    if self.peek() == Some(',') {
                        self.pos += 1;
                    } else {
                        break;
                    }
                }
            }
            if self.peek() != Some(')') {
                return Err(format!("Missing ')' in {}()", name));
            }
            self.pos += 1;
            return eval_function(&name, &args);
        }

        match name.as_str() {
            "pi" => Ok(std::f64::consts::PI),
            "e" => Ok(std::f64::consts::E),
            _ => Err(format!("Unknown identifier '{}'", name)),
        }
    }
}

fn eval_function(name: &str, args: &[f64]) -> Result<f64, String> {
    match name {
        "sqrt" if args.len() == 1 => {
            if args[0] < 0.0 {
                Err("sqrt of negative number".to_string())
            } else {
                Ok(args[0].sqrt())
            }
        }
        "abs" if args.len() == 1 => Ok(args[0].abs()),
        "round" if args.len() == 1 => Ok(args[0].round()),
        "floor" if args.len() == 1 => Ok(args[0].floor()),
        "ceil" if args.len() == 1 => Ok(args[0].ceil()),
        "sin" if args.len() == 1 => Ok(args[0].sin()),
        "cos" if args.len() == 1 => Ok(args[0].cos()),
        "tan" if args.len() == 1 => Ok(args[0].tan()),
        "ln" if args.len() == 1 => Ok(args[0].ln()),
        "log10" if args.len() == 1 => Ok(args[0].log10()),
        "pow" if args.len() == 2 => Ok(args[0].powf(args[1])),
        "min" if !args.is_empty() => Ok(args.iter().copied().fold(f64::INFINITY, f64::min)),
        "max" if !args.is_empty() => Ok(args.iter().copied().fold(f64::NEG_INFINITY, f64::max)),
        _ => Err(format!("Unknown function or arity: {}({})", name, args.len())),
    }
}

/// Computes topological execution order, ready/blocked steps, and critical path for a workflow DAG.
pub fn compute_workflow_stats(steps: &[WorkflowStepInput]) -> WorkflowStats {
    let total_steps = steps.len();
    let completed_steps = steps.iter().filter(|s| s.done).count();
    let progress_pct = if total_steps == 0 {
        0.0
    } else {
        (completed_steps as f64 / total_steps as f64) * 100.0
    };

    let by_id: HashMap<&str, &WorkflowStepInput> =
        steps.iter().map(|s| (s.id.as_str(), s)).collect();
    let mut in_deg: HashMap<&str, usize> = HashMap::new();
    let mut outgoing: HashMap<&str, Vec<&str>> = HashMap::new();

    for s in steps {
        in_deg.entry(s.id.as_str()).or_insert(0);
        for dep in &s.depends_on {
            if by_id.contains_key(dep.as_str()) {
                *in_deg.entry(s.id.as_str()).or_insert(0) += 1;
                outgoing
                    .entry(dep.as_str())
                    .or_default()
                    .push(s.id.as_str());
            }
        }
    }

    let mut queue: VecDeque<&str> = VecDeque::new();
    for s in steps {
        if *in_deg.get(s.id.as_str()).unwrap_or(&0) == 0 {
            queue.push_back(s.id.as_str());
        }
    }

    let mut execution_order = Vec::with_capacity(total_steps);
    let mut depth: HashMap<&str, usize> = HashMap::new();
    while let Some(u) = queue.pop_front() {
        execution_order.push(u.to_string());
        let du = *depth.get(u).unwrap_or(&1);
        if let Some(children) = outgoing.get(u) {
            for &v in children {
                let entry = depth.entry(v).or_insert(1);
                if du + 1 > *entry {
                    *entry = du + 1;
                }
                if let Some(deg) = in_deg.get_mut(v) {
                    *deg = deg.saturating_sub(1);
                    if *deg == 0 {
                        queue.push_back(v);
                    }
                }
            }
        }
    }

    let has_cycle = execution_order.len() < total_steps;
    let critical_path_len = if total_steps == 0 {
        0
    } else {
        depth.values().copied().max().unwrap_or(1)
    };

    let mut ready_step_ids = Vec::new();
    let mut blocked_step_ids = Vec::new();
    for s in steps {
        if s.done {
            continue;
        }
        let all_deps_done = s.depends_on.iter().all(|dep| {
            by_id
                .get(dep.as_str())
                .map(|d| d.done)
                .unwrap_or(true)
        });
        if all_deps_done {
            ready_step_ids.push(s.id.clone());
        } else {
            blocked_step_ids.push(s.id.clone());
        }
    }

    WorkflowStats {
        total_steps,
        completed_steps,
        progress_pct,
        ready_step_ids,
        blocked_step_ids,
        critical_path_len,
        has_cycle,
        execution_order,
    }
}

/// Topological sort & cycle detector for the entire connected canvas graph.
pub fn topological_sort_board(
    nodes: &[LayoutNodeInput],
    edges: &[LayoutEdgeInput],
) -> BoardTopoResult {
    let node_set: HashSet<&str> = nodes.iter().map(|n| n.id.as_str()).collect();
    let mut in_deg: HashMap<&str, usize> = HashMap::new();
    let mut outgoing: HashMap<&str, Vec<&str>> = HashMap::new();
    for n in nodes {
        in_deg.insert(n.id.as_str(), 0);
    }
    for e in edges {
        if node_set.contains(e.from_id.as_str())
            && node_set.contains(e.to_id.as_str())
            && e.from_id != e.to_id
        {
            *in_deg.entry(e.to_id.as_str()).or_insert(0) += 1;
            outgoing
                .entry(e.from_id.as_str())
                .or_default()
                .push(e.to_id.as_str());
        }
    }

    let mut q: VecDeque<&str> = VecDeque::new();
    for n in nodes {
        if *in_deg.get(n.id.as_str()).unwrap_or(&0) == 0 {
            q.push_back(n.id.as_str());
        }
    }

    let mut order = Vec::with_capacity(nodes.len());
    let mut depth: HashMap<&str, usize> = HashMap::new();
    while let Some(u) = q.pop_front() {
        order.push(u.to_string());
        let du = *depth.get(u).unwrap_or(&1);
        if let Some(children) = outgoing.get(u) {
            for &v in children {
                let entry = depth.entry(v).or_insert(1);
                if du + 1 > *entry {
                    *entry = du + 1;
                }
                if let Some(d) = in_deg.get_mut(v) {
                    *d = d.saturating_sub(1);
                    if *d == 0 {
                        q.push_back(v);
                    }
                }
            }
        }
    }

    let visited: HashSet<&str> = order.iter().map(|s| s.as_str()).collect();
    let cycle_node_ids: Vec<String> = nodes
        .iter()
        .filter(|n| !visited.contains(n.id.as_str()))
        .map(|n| n.id.clone())
        .collect();
    let has_cycle = !cycle_node_ids.is_empty();
    let max_depth = if nodes.is_empty() {
        0
    } else {
        depth.values().copied().max().unwrap_or(1)
    };

    BoardTopoResult {
        order,
        has_cycle,
        cycle_node_ids,
        max_depth,
    }
}

#[derive(Debug, Clone, Deserialize)]
pub struct DataFlowNode {
    pub id: String,
    /// One of: "checklist", "counter", "calculator", "other"
    pub kind: String,
    /// Current numeric value (e.g., checklist completion %, counter count, or calculator result)
    pub value: f64,
    /// Optional formula expression for calculator nodes (supports `input`, `sum`, `avg`, `count`)
    pub expr: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DataFlowUpdate {
    pub id: String,
    pub value: f64,
    pub formatted: String,
    pub source_count: usize,
}

/// Evaluates live node-to-node numeric data flow across connected cards in topological order.
/// Downstream Counter nodes receive the sum of upstream values; downstream Calculator nodes
/// can reference `input`, `sum`, `avg`, and `count` inside their Rust-parsed formula expression.
pub fn propagate_data_flow(
    nodes: &[DataFlowNode],
    edges: &[LayoutEdgeInput],
) -> Vec<DataFlowUpdate> {
    let layout_nodes: Vec<LayoutNodeInput> = nodes
        .iter()
        .map(|n| LayoutNodeInput {
            id: n.id.clone(),
            x: 0.0,
            y: 0.0,
            width: 100.0,
            height: 100.0,
        })
        .collect();
    let topo = topological_sort_board(&layout_nodes, edges);

    let by_id: HashMap<&str, &DataFlowNode> = nodes.iter().map(|n| (n.id.as_str(), n)).collect();
    let mut incoming: HashMap<&str, Vec<&str>> = HashMap::new();
    for e in edges {
        if by_id.contains_key(e.from_id.as_str())
            && by_id.contains_key(e.to_id.as_str())
            && e.from_id != e.to_id
        {
            incoming
                .entry(e.to_id.as_str())
                .or_default()
                .push(e.from_id.as_str());
        }
    }

    let mut live_values: HashMap<String, f64> =
        nodes.iter().map(|n| (n.id.clone(), n.value)).collect();
    let mut updates: Vec<DataFlowUpdate> = Vec::new();

    for id in topo.order {
        let Some(node) = by_id.get(id.as_str()) else {
            continue;
        };
        let Some(parents) = incoming.get(id.as_str()) else {
            continue;
        };
        if parents.is_empty() {
            continue;
        }

        let parent_vals: Vec<f64> = parents
            .iter()
            .filter_map(|pid| live_values.get(*pid).copied())
            .collect();
        if parent_vals.is_empty() {
            continue;
        }

        let sum: f64 = parent_vals.iter().sum();
        let count = parent_vals.len() as f64;
        let avg = sum / count;
        let first = parent_vals[0];

        let computed = match node.kind.as_str() {
            "counter" => Some(sum.round()),
            "calculator" => {
                let raw_expr = node.expr.as_deref().unwrap_or("sum").trim();
                let template = if raw_expr.is_empty() { "sum" } else { raw_expr };
                let substituted = template
                    .replace("input", &format!("({})", first))
                    .replace("sum", &format!("({})", sum))
                    .replace("avg", &format!("({})", avg))
                    .replace("count", &format!("({})", count));
                let eval = evaluate_expression(&substituted);
                if eval.ok {
                    Some(eval.value)
                } else {
                    Some(sum)
                }
            }
            _ => None,
        };

        if let Some(next_val) = computed {
            live_values.insert(id.clone(), next_val);
            updates.push(DataFlowUpdate {
                id,
                value: next_val,
                formatted: format_number(next_val),
                source_count: parent_vals.len(),
            });
        }
    }

    updates
}
