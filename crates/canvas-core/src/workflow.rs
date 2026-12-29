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

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct FormulaEvalResult {
    pub ok: bool,
    pub value: f64,
    pub formatted: String,
    pub error_code: Option<String>,
    pub error_message: Option<String>,
    pub tip: Option<String>,
    pub missing_vars: Vec<String>,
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

#[derive(Debug, Clone, PartialEq)]
enum TokenKind {
    Number(f64),
    Ident(String),
    Plus,
    Minus,
    Star,
    Slash,
    Percent,
    Caret,
    LParen,
    RParen,
    Comma,
    Gt,
    Lt,
    Gte,
    Lte,
    Eq,
    Neq,
    Eof,
}

#[derive(Debug, Clone)]
struct Token {
    kind: TokenKind,
    pos: usize,
}

#[derive(Debug, Clone)]
struct EvalError {
    code: &'static str,
    message: String,
    tip: String,
    missing_vars: Vec<String>,
}

impl EvalError {
    fn syntax(message: impl Into<String>, tip: impl Into<String>) -> Self {
        Self {
            code: "FORMULA_SYNTAX",
            message: message.into(),
            tip: tip.into(),
            missing_vars: Vec::new(),
        }
    }

    fn div_by_zero(message: impl Into<String>, tip: impl Into<String>) -> Self {
        Self {
            code: "DIV_BY_ZERO",
            message: message.into(),
            tip: tip.into(),
            missing_vars: Vec::new(),
        }
    }

    fn unknown_var(name: &str, available: &HashMap<String, f64>) -> Self {
        let mut names: Vec<&str> = available.keys().map(|k| k.as_str()).collect();
        names.sort_unstable();
        let tip = if names.is_empty() {
            format!(
                "Define variable '{}' or connect a card exposing it before referencing it.",
                name
            )
        } else {
            let preview = names.into_iter().take(6).collect::<Vec<_>>().join(", ");
            format!(
                "Check spelling of '{}' or bind it on the board. Available: {}.",
                name, preview
            )
        };
        Self {
            code: "UNKNOWN_VARIABLE",
            message: format!("Unknown variable '{}'", name),
            tip,
            missing_vars: vec![name.to_string()],
        }
    }
}

fn tokenize_formula(input: &str) -> Result<Vec<Token>, EvalError> {
    let chars: Vec<char> = input.chars().collect();
    let mut tokens = Vec::new();
    let mut pos = 0usize;

    while pos < chars.len() {
        let c = chars[pos];
        if c.is_whitespace() {
            pos += 1;
            continue;
        }

        let start = pos;
        match c {
            '+' => {
                pos += 1;
                tokens.push(Token { kind: TokenKind::Plus, pos: start });
            }
            '-' => {
                pos += 1;
                tokens.push(Token { kind: TokenKind::Minus, pos: start });
            }
            '*' | '×' => {
                pos += 1;
                tokens.push(Token { kind: TokenKind::Star, pos: start });
            }
            '/' | '÷' => {
                pos += 1;
                tokens.push(Token { kind: TokenKind::Slash, pos: start });
            }
            '%' => {
                pos += 1;
                tokens.push(Token { kind: TokenKind::Percent, pos: start });
            }
            '^' => {
                pos += 1;
                tokens.push(Token { kind: TokenKind::Caret, pos: start });
            }
            '(' => {
                pos += 1;
                tokens.push(Token { kind: TokenKind::LParen, pos: start });
            }
            ')' => {
                pos += 1;
                tokens.push(Token { kind: TokenKind::RParen, pos: start });
            }
            ',' => {
                pos += 1;
                tokens.push(Token { kind: TokenKind::Comma, pos: start });
            }
            '>' => {
                pos += 1;
                if chars.get(pos) == Some(&'=') {
                    pos += 1;
                    tokens.push(Token { kind: TokenKind::Gte, pos: start });
                } else {
                    tokens.push(Token { kind: TokenKind::Gt, pos: start });
                }
            }
            '<' => {
                pos += 1;
                if chars.get(pos) == Some(&'=') {
                    pos += 1;
                    tokens.push(Token { kind: TokenKind::Lte, pos: start });
                } else {
                    tokens.push(Token { kind: TokenKind::Lt, pos: start });
                }
            }
            '=' => {
                if chars.get(pos + 1) == Some(&'=') {
                    pos += 2;
                    tokens.push(Token { kind: TokenKind::Eq, pos: start });
                } else {
                    return Err(EvalError::syntax(
                        format!("Unexpected '=' at position {}", start),
                        "Use '==' to compare two values for equality.",
                    ));
                }
            }
            '!' => {
                if chars.get(pos + 1) == Some(&'=') {
                    pos += 2;
                    tokens.push(Token { kind: TokenKind::Neq, pos: start });
                } else {
                    return Err(EvalError::syntax(
                        format!("Unexpected '!' at position {}", start),
                        "Use '!=' to test inequality.",
                    ));
                }
            }
            _ if c.is_ascii_digit() || c == '.' => {
                let mut seen_dot = false;
                while pos < chars.len() {
                    let ch = chars[pos];
                    if ch.is_ascii_digit() {
                        pos += 1;
                    } else if ch == '.' && !seen_dot {
                        seen_dot = true;
                        pos += 1;
                    } else {
                        break;
                    }
                }
                let raw: String = chars[start..pos].iter().collect();
                let val = raw.parse::<f64>().map_err(|_| {
                    EvalError::syntax(
                        format!("Invalid number '{}' at position {}", raw, start),
                        "Write numeric literals like 42 or 3.14.",
                    )
                })?;
                tokens.push(Token { kind: TokenKind::Number(val), pos: start });
            }
            _ if c.is_ascii_alphabetic() || c == '_' => {
                while pos < chars.len() {
                    let ch = chars[pos];
                    if ch.is_ascii_alphanumeric() || ch == '_' {
                        pos += 1;
                    } else {
                        break;
                    }
                }
                let ident: String = chars[start..pos].iter().collect();
                tokens.push(Token { kind: TokenKind::Ident(ident), pos: start });
            }
            _ => {
                return Err(EvalError::syntax(
                    format!("Unexpected character '{}' at position {}", c, start),
                    "Use numbers, variable names, operators (+ - * / % ^), comparisons, or supported functions.",
                ));
            }
        }
    }

    tokens.push(Token { kind: TokenKind::Eof, pos: chars.len() });
    Ok(tokens)
}

/// Pure-Rust recursive-descent mathematical expression evaluator (no variables).
/// Delegates to `evaluate_formula_with_vars` with an empty variable map.
pub fn evaluate_expression(expr: &str) -> ExprEvalResult {
    let empty = HashMap::new();
    let res = evaluate_formula_with_vars(expr, &empty);
    ExprEvalResult {
        ok: res.ok,
        value: res.value,
        formatted: res.formatted,
        error: res.error_message,
    }
}

/// Pure-Rust word-boundary lexer + recursive-descent formula evaluator with named variables.
/// Supports identifiers `[a-zA-Z_][a-zA-Z0-9_]*`, `+ - * / % ^`, unary `+/-`, parentheses,
/// comparisons (`> < >= <= == !=`), short-circuit `IF(cond, a, b)`, and built-ins:
/// `SUM`, `AVG`, `MIN`, `MAX`, `ABS`, `ROUND`, `CLAMP`, `IF`, `sqrt`, `floor`, `ceil`,
/// `sin`, `cos`, `tan`, `ln`, `log10`, `pow`, plus constants `pi` and `e`.
pub fn evaluate_formula_with_vars(expr: &str, vars: &HashMap<String, f64>) -> FormulaEvalResult {
    let trimmed = expr.trim();
    if trimmed.is_empty() {
        return FormulaEvalResult {
            ok: false,
            value: 0.0,
            formatted: "0".to_string(),
            error_code: Some("FORMULA_SYNTAX".to_string()),
            error_message: Some("Empty formula".to_string()),
            tip: Some("Enter a number, variable name, or expression such as SUM(a, b) * 2.".to_string()),
            missing_vars: Vec::new(),
        };
    }

    let tokens = match tokenize_formula(trimmed) {
        Ok(t) => t,
        Err(err) => {
            return FormulaEvalResult {
                ok: false,
                value: 0.0,
                formatted: "Err".to_string(),
                error_code: Some(err.code.to_string()),
                error_message: Some(err.message),
                tip: Some(err.tip),
                missing_vars: err.missing_vars,
            };
        }
    };

    let mut parser = FormulaParser::new(tokens, vars);
    match parser.parse_comparison() {
        Ok(val) => {
            if !matches!(parser.peek().kind, TokenKind::Eof) {
                let tok = parser.peek();
                return FormulaEvalResult {
                    ok: false,
                    value: 0.0,
                    formatted: "Err".to_string(),
                    error_code: Some("FORMULA_SYNTAX".to_string()),
                    error_message: Some(format!("Unexpected token at position {}", tok.pos)),
                    tip: Some("Check for missing operators or extra closing parentheses.".to_string()),
                    missing_vars: Vec::new(),
                };
            }
            if !val.is_finite() {
                return FormulaEvalResult {
                    ok: false,
                    value: 0.0,
                    formatted: "Err".to_string(),
                    error_code: Some("DIV_BY_ZERO".to_string()),
                    error_message: Some("Result is not finite (division by zero or overflow)".to_string()),
                    tip: Some("Guard denominators with IF(divisor == 0, 0, numerator / divisor).".to_string()),
                    missing_vars: Vec::new(),
                };
            }
            let formatted = format_number(val);
            FormulaEvalResult {
                ok: true,
                value: val,
                formatted,
                error_code: None,
                error_message: None,
                tip: None,
                missing_vars: Vec::new(),
            }
        }
        Err(err) => FormulaEvalResult {
            ok: false,
            value: 0.0,
            formatted: "Err".to_string(),
            error_code: Some(err.code.to_string()),
            error_message: Some(err.message),
            tip: Some(err.tip),
            missing_vars: err.missing_vars,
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

struct FormulaParser<'a> {
    tokens: Vec<Token>,
    pos: usize,
    vars: &'a HashMap<String, f64>,
}

impl<'a> FormulaParser<'a> {
    fn new(tokens: Vec<Token>, vars: &'a HashMap<String, f64>) -> Self {
        Self { tokens, pos: 0, vars }
    }

    fn peek(&self) -> &Token {
        self.tokens.get(self.pos).unwrap_or_else(|| self.tokens.last().unwrap())
    }

    fn advance(&mut self) -> Token {
        let tok = self.peek().clone();
        if self.pos < self.tokens.len().saturating_sub(1) {
            self.pos += 1;
        }
        tok
    }

    /// Skips a single comma-delimited argument expression without evaluating it
    /// (used for short-circuit `IF(cond, a, b)` branches).
    fn skip_argument(&mut self) -> Result<(), EvalError> {
        let mut depth = 0usize;
        let mut saw_token = false;
        loop {
            match self.peek().kind {
                TokenKind::LParen => {
                    depth += 1;
                    saw_token = true;
                    self.advance();
                }
                TokenKind::RParen => {
                    if depth == 0 {
                        if !saw_token {
                            return Err(EvalError::syntax(
                                "Missing argument in IF()",
                                "Write IF(condition, when_true, when_false).",
                            ));
                        }
                        return Ok(());
                    }
                    depth -= 1;
                    saw_token = true;
                    self.advance();
                }
                TokenKind::Comma if depth == 0 => {
                    if !saw_token {
                        return Err(EvalError::syntax(
                            "Empty argument in IF()",
                            "Write IF(condition, when_true, when_false).",
                        ));
                    }
                    return Ok(());
                }
                TokenKind::Eof => {
                    return Err(EvalError::syntax(
                        "Missing ')' in IF()",
                        "Close all parentheses in IF(condition, when_true, when_false).",
                    ));
                }
                _ => {
                    saw_token = true;
                    self.advance();
                }
            }
        }
    }

    fn parse_comparison(&mut self) -> Result<f64, EvalError> {
        let mut left = self.parse_additive()?;
        loop {
            let op = match self.peek().kind {
                TokenKind::Gt => ">",
                TokenKind::Lt => "<",
                TokenKind::Gte => ">=",
                TokenKind::Lte => "<=",
                TokenKind::Eq => "==",
                TokenKind::Neq => "!=",
                _ => break,
            };
            self.advance();
            let right = self.parse_additive()?;
            let matched = match op {
                ">" => left > right,
                "<" => left < right,
                ">=" => left >= right,
                "<=" => left <= right,
                "==" => (left - right).abs() < 1e-12,
                "!=" => (left - right).abs() >= 1e-12,
                _ => false,
            };
            left = if matched { 1.0 } else { 0.0 };
        }
        Ok(left)
    }

    fn parse_additive(&mut self) -> Result<f64, EvalError> {
        let mut left = self.parse_multiplicative()?;
        loop {
            match self.peek().kind {
                TokenKind::Plus => {
                    self.advance();
                    left += self.parse_multiplicative()?;
                }
                TokenKind::Minus => {
                    self.advance();
                    left -= self.parse_multiplicative()?;
                }
                _ => break,
            }
        }
        Ok(left)
    }

    fn parse_multiplicative(&mut self) -> Result<f64, EvalError> {
        let mut left = self.parse_power()?;
        loop {
            match self.peek().kind {
                TokenKind::Star => {
                    self.advance();
                    left *= self.parse_power()?;
                }
                TokenKind::Slash => {
                    self.advance();
                    let rhs = self.parse_power()?;
                    if rhs.abs() < 1e-15 {
                        return Err(EvalError::div_by_zero(
                            "Division by zero",
                            "Guard the divisor using IF(divisor == 0, 0, a / divisor).",
                        ));
                    }
                    left /= rhs;
                }
                TokenKind::Percent => {
                    self.advance();
                    let rhs = self.parse_power()?;
                    if rhs.abs() < 1e-15 {
                        return Err(EvalError::div_by_zero(
                            "Modulo by zero",
                            "Ensure the modulo divisor is non-zero or guard with IF().",
                        ));
                    }
                    left %= rhs;
                }
                _ => break,
            }
        }
        Ok(left)
    }

    fn parse_power(&mut self) -> Result<f64, EvalError> {
        let base = self.parse_unary()?;
        if matches!(self.peek().kind, TokenKind::Caret) {
            self.advance();
            let exp = self.parse_power()?;
            Ok(base.powf(exp))
        } else {
            Ok(base)
        }
    }

    fn parse_unary(&mut self) -> Result<f64, EvalError> {
        match self.peek().kind {
            TokenKind::Plus => {
                self.advance();
                self.parse_unary()
            }
            TokenKind::Minus => {
                self.advance();
                Ok(-self.parse_unary()?)
            }
            _ => self.parse_primary(),
        }
    }

    fn parse_primary(&mut self) -> Result<f64, EvalError> {
        let tok = self.peek().clone();
        match tok.kind {
            TokenKind::LParen => {
                self.advance();
                let val = self.parse_comparison()?;
                if !matches!(self.peek().kind, TokenKind::RParen) {
                    return Err(EvalError::syntax(
                        "Missing closing parenthesis",
                        "Match every '(' with a closing ')'.",
                    ));
                }
                self.advance();
                Ok(val)
            }
            TokenKind::Number(n) => {
                self.advance();
                Ok(n)
            }
            TokenKind::Ident(name) => {
                self.advance();
                if matches!(self.peek().kind, TokenKind::LParen) {
                    self.advance();
                    let lower = name.to_lowercase();
                    if lower == "if" {
                        return self.parse_if_short_circuit();
                    }
                    let mut args = Vec::new();
                    if !matches!(self.peek().kind, TokenKind::RParen) {
                        loop {
                            args.push(self.parse_comparison()?);
                            if matches!(self.peek().kind, TokenKind::Comma) {
                                self.advance();
                            } else {
                                break;
                            }
                        }
                    }
                    if !matches!(self.peek().kind, TokenKind::RParen) {
                        return Err(EvalError::syntax(
                            format!("Missing ')' in {}()", name),
                            format!("Close the argument list for {}() with ')'.", name),
                        ));
                    }
                    self.advance();
                    return eval_function(&lower, &args);
                }

                // Exact variable lookup first (word-boundary safe: `rate` never hits `tax_rate`)
                if let Some(&val) = self.vars.get(&name) {
                    return Ok(val);
                }

                match name.to_lowercase().as_str() {
                    "pi" => Ok(std::f64::consts::PI),
                    "e" => Ok(std::f64::consts::E),
                    _ => Err(EvalError::unknown_var(&name, self.vars)),
                }
            }
            TokenKind::Eof => Err(EvalError::syntax(
                "Unexpected end of expression",
                "Complete the formula after the last operator or comma.",
            )),
            _ => Err(EvalError::syntax(
                format!("Unexpected token at position {}", tok.pos),
                "Expected a number, variable name, function call, or '('.",
            )),
        }
    }

    fn parse_if_short_circuit(&mut self) -> Result<f64, EvalError> {
        let cond = self.parse_comparison()?;
        if !matches!(self.peek().kind, TokenKind::Comma) {
            return Err(EvalError::syntax(
                "IF() expects 3 arguments: IF(cond, a, b)",
                "Separate condition, true-branch, and false-branch with commas.",
            ));
        }
        self.advance();

        let result = if cond.abs() > 1e-12 {
            let then_val = self.parse_comparison()?;
            if !matches!(self.peek().kind, TokenKind::Comma) {
                return Err(EvalError::syntax(
                    "IF() expects 3 arguments: IF(cond, a, b)",
                    "Provide a fallback value as the third argument to IF().",
                ));
            }
            self.advance();
            self.skip_argument()?;
            then_val
        } else {
            self.skip_argument()?;
            if !matches!(self.peek().kind, TokenKind::Comma) {
                return Err(EvalError::syntax(
                    "IF() expects 3 arguments: IF(cond, a, b)",
                    "Provide a fallback value as the third argument to IF().",
                ));
            }
            self.advance();
            self.parse_comparison()?
        };

        if !matches!(self.peek().kind, TokenKind::RParen) {
            return Err(EvalError::syntax(
                "Missing ')' in IF()",
                "Close IF(cond, a, b) with ')'.",
            ));
        }
        self.advance();
        Ok(result)
    }
}

fn eval_function(name: &str, args: &[f64]) -> Result<f64, EvalError> {
    match name {
        "sum" => Ok(args.iter().copied().sum()),
        "avg" => {
            if args.is_empty() {
                Err(EvalError::syntax(
                    "AVG() requires at least 1 argument",
                    "Pass one or more numbers or variables, e.g. AVG(a, b, c).",
                ))
            } else {
                Ok(args.iter().copied().sum::<f64>() / (args.len() as f64))
            }
        }
        "min" => {
            if args.is_empty() {
                Err(EvalError::syntax(
                    "MIN() requires at least 1 argument",
                    "Pass one or more values, e.g. MIN(a, b).",
                ))
            } else {
                Ok(args.iter().copied().fold(f64::INFINITY, f64::min))
            }
        }
        "max" => {
            if args.is_empty() {
                Err(EvalError::syntax(
                    "MAX() requires at least 1 argument",
                    "Pass one or more values, e.g. MAX(a, b).",
                ))
            } else {
                Ok(args.iter().copied().fold(f64::NEG_INFINITY, f64::max))
            }
        }
        "abs" if args.len() == 1 => Ok(args[0].abs()),
        "round" if args.len() == 1 => Ok(args[0].round()),
        "round" if args.len() == 2 => {
            let factor = 10f64.powi(args[1].round() as i32);
            if !factor.is_finite() || factor == 0.0 {
                Err(EvalError::syntax(
                    "ROUND() decimal places out of range",
                    "Use a small integer for decimals, e.g. ROUND(price, 2).",
                ))
            } else {
                Ok((args[0] * factor).round() / factor)
            }
        }
        "clamp" if args.len() == 3 => {
            let lo = args[1];
            let hi = args[2];
            if lo > hi {
                Err(EvalError::syntax(
                    "CLAMP(x, min, max) requires min <= max",
                    "Swap the min and max bounds so min is less than or equal to max.",
                ))
            } else {
                Ok(args[0].max(lo).min(hi))
            }
        }
        "sqrt" if args.len() == 1 => {
            if args[0] < 0.0 {
                Err(EvalError::syntax(
                    "sqrt of negative number",
                    "Pass a non-negative value or wrap with ABS().",
                ))
            } else {
                Ok(args[0].sqrt())
            }
        }
        "floor" if args.len() == 1 => Ok(args[0].floor()),
        "ceil" if args.len() == 1 => Ok(args[0].ceil()),
        "sin" if args.len() == 1 => Ok(args[0].sin()),
        "cos" if args.len() == 1 => Ok(args[0].cos()),
        "tan" if args.len() == 1 => Ok(args[0].tan()),
        "ln" if args.len() == 1 => {
            if args[0] <= 0.0 {
                Err(EvalError::syntax(
                    "ln() requires a positive value",
                    "Ensure the argument to ln() is strictly greater than 0.",
                ))
            } else {
                Ok(args[0].ln())
            }
        }
        "log10" if args.len() == 1 => {
            if args[0] <= 0.0 {
                Err(EvalError::syntax(
                    "log10() requires a positive value",
                    "Ensure the argument to log10() is strictly greater than 0.",
                ))
            } else {
                Ok(args[0].log10())
            }
        }
        "pow" if args.len() == 2 => Ok(args[0].powf(args[1])),
        _ => Err(EvalError::syntax(
            format!("Unknown function or invalid arity: {}({})", name, args.len()),
            "Supported functions: SUM, AVG, MIN, MAX, ABS, ROUND, CLAMP, IF, sqrt, floor, ceil, pow.",
        )),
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
/// can reference `input`, `sum`, `avg`, and `count` inside their Rust-parsed formula expression
/// using the word-boundary lexer/evaluator (never corrupting identifiers via `.replace()`).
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
                let mut vars = HashMap::new();
                vars.insert("input".to_string(), first);
                vars.insert("sum".to_string(), sum);
                vars.insert("avg".to_string(), avg);
                vars.insert("count".to_string(), count);
                let eval = evaluate_formula_with_vars(template, &vars);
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

fn default_edge_mode() -> String {
    "one-way".to_string()
}

#[derive(Debug, Clone, Deserialize)]
pub struct DataFlowV2Node {
    pub id: String,
    pub kind: String,
    pub value: f64,
    #[serde(default)]
    pub expr: Option<String>,
    #[serde(default)]
    pub variable_name: Option<String>,
    #[serde(default)]
    pub locked: bool,
}

#[derive(Debug, Clone, Deserialize)]
pub struct DataFlowV2Edge {
    pub id: String,
    pub from_id: String,
    pub to_id: String,
    #[serde(default = "default_edge_mode")]
    pub mode: String,
    #[serde(default)]
    pub variable_name: Option<String>,
    #[serde(default)]
    pub paused: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DataFlowV2Diagnostic {
    pub code: String,
    pub message: String,
    pub tip: String,
    pub node_id: Option<String>,
    pub edge_id: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DataFlowV2Update {
    pub id: String,
    pub value: f64,
    pub formatted: String,
    pub source_count: usize,
    pub error: Option<DataFlowV2Diagnostic>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DataFlowV2Result {
    pub updates: Vec<DataFlowV2Update>,
    pub variable_updates: HashMap<String, f64>,
    pub diagnostics: Vec<DataFlowV2Diagnostic>,
    pub cycle_node_ids: Vec<String>,
    pub evaluation_order: Vec<String>,
}

/// Evaluates v2 data flow across one-way and two-way bindings with named variables,
/// cycle detection, locked-target checks, and structured formula diagnostics.
/// Two-way edges resolve strictly outward from `changed_node_ids` with visited guards
/// so bidirectional links never oscillate.
pub fn propagate_data_flow_v2(
    nodes: &[DataFlowV2Node],
    edges: &[DataFlowV2Edge],
    vars: &HashMap<String, f64>,
    changed_node_ids: &[String],
) -> DataFlowV2Result {
    let by_id: HashMap<&str, &DataFlowV2Node> =
        nodes.iter().map(|n| (n.id.as_str(), n)).collect();
    let changed_set: HashSet<&str> = changed_node_ids
        .iter()
        .map(|s| s.as_str())
        .filter(|id| by_id.contains_key(id))
        .collect();

    let mut live_values: HashMap<String, f64> =
        nodes.iter().map(|n| (n.id.clone(), n.value)).collect();
    let mut live_vars: HashMap<String, f64> = vars.clone();
    let mut variable_updates: HashMap<String, f64> = HashMap::new();
    let mut diagnostics: Vec<DataFlowV2Diagnostic> = Vec::new();
    let mut updates_by_id: HashMap<String, DataFlowV2Update> = HashMap::new();

    let active_edges: Vec<&DataFlowV2Edge> = edges
        .iter()
        .filter(|e| {
            !e.paused
                && e.from_id != e.to_id
                && by_id.contains_key(e.from_id.as_str())
                && by_id.contains_key(e.to_id.as_str())
        })
        .collect();

    // Seed named variables from changed nodes (or unseeded source nodes)
    for n in nodes {
        if let Some(var_name) = n.variable_name.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            if changed_set.contains(n.id.as_str()) || !live_vars.contains_key(var_name) {
                live_vars.insert(var_name.to_string(), n.value);
                if changed_set.contains(n.id.as_str()) {
                    variable_updates.insert(var_name.to_string(), n.value);
                }
            }
        }
    }
    for e in &active_edges {
        if let Some(var_name) = e.variable_name.as_deref().map(str::trim).filter(|s| !s.is_empty()) {
            if changed_set.contains(e.from_id.as_str()) {
                let val = live_values.get(&e.from_id).copied().unwrap_or(0.0);
                live_vars.insert(var_name.to_string(), val);
                variable_updates.insert(var_name.to_string(), val);
            } else if e.mode == "two-way" && changed_set.contains(e.to_id.as_str()) {
                let val = live_values.get(&e.to_id).copied().unwrap_or(0.0);
                live_vars.insert(var_name.to_string(), val);
                variable_updates.insert(var_name.to_string(), val);
            }
        }
    }

    // Phase 1: Resolve two-way edges outward from `changed_node_ids` with visited guard
    let mut two_way_adj: HashMap<&str, Vec<(&str, &DataFlowV2Edge)>> = HashMap::new();
    for e in &active_edges {
        if e.mode == "two-way" {
            two_way_adj
                .entry(e.from_id.as_str())
                .or_default()
                .push((e.to_id.as_str(), e));
            two_way_adj
                .entry(e.to_id.as_str())
                .or_default()
                .push((e.from_id.as_str(), e));
        }
    }

    let mut visited_two_way: HashSet<String> = HashSet::new();
    let mut touched_two_way_edges: HashSet<&str> = HashSet::new();
    let mut bfs: VecDeque<String> = VecDeque::new();
    for &cid in &changed_set {
        if visited_two_way.insert(cid.to_string()) {
            bfs.push_back(cid.to_string());
        }
    }

    while let Some(u) = bfs.pop_front() {
        let Some(neighbors) = two_way_adj.get(u.as_str()) else {
            continue;
        };
        let src_val = live_values.get(&u).copied().unwrap_or(0.0);
        for &(v, edge) in neighbors {
            touched_two_way_edges.insert(edge.id.as_str());
            if visited_two_way.contains(v) {
                continue;
            }
            visited_two_way.insert(v.to_string());

            let Some(target_node) = by_id.get(v) else {
                continue;
            };
            if target_node.locked {
                let diag = DataFlowV2Diagnostic {
                    code: "TARGET_LOCKED".to_string(),
                    message: format!("Cannot sync locked node '{}'", v),
                    tip: "Unlock the target card or switch this binding to paused.".to_string(),
                    node_id: Some(v.to_string()),
                    edge_id: Some(edge.id.clone()),
                };
                diagnostics.push(diag);
                continue;
            }

            let next_val = if target_node.kind == "counter" {
                src_val.round()
            } else {
                src_val
            };
            live_values.insert(v.to_string(), next_val);

            if let Some(var_name) = target_node
                .variable_name
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
            {
                live_vars.insert(var_name.to_string(), next_val);
                variable_updates.insert(var_name.to_string(), next_val);
            }
            if let Some(var_name) = edge
                .variable_name
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
            {
                live_vars.insert(var_name.to_string(), next_val);
                variable_updates.insert(var_name.to_string(), next_val);
            }

            updates_by_id.insert(
                v.to_string(),
                DataFlowV2Update {
                    id: v.to_string(),
                    value: next_val,
                    formatted: format_number(next_val),
                    source_count: 1,
                    error: None,
                },
            );
            bfs.push_back(v.to_string());
        }
    }

    // Phase 2: Directed topological evaluation for one-way edges and untouched two-way edges
    let mut directed_edges: Vec<&DataFlowV2Edge> = Vec::new();
    for e in &active_edges {
        if e.mode != "two-way" || !touched_two_way_edges.contains(e.id.as_str()) {
            directed_edges.push(e);
        }
    }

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
    let layout_edges: Vec<LayoutEdgeInput> = directed_edges
        .iter()
        .map(|e| LayoutEdgeInput {
            from_id: e.from_id.clone(),
            to_id: e.to_id.clone(),
            label: String::new(),
        })
        .collect();
    let topo = topological_sort_board(&layout_nodes, &layout_edges);

    if topo.has_cycle && !topo.cycle_node_ids.is_empty() {
        let cycle_list = topo.cycle_node_ids.join(" -> ");
        diagnostics.push(DataFlowV2Diagnostic {
            code: "CYCLE_DETECTED".to_string(),
            message: format!("Circular dependency detected involving: {}", cycle_list),
            tip: "Pause or remove one edge in the cycle so values can converge cleanly.".to_string(),
            node_id: topo.cycle_node_ids.first().cloned(),
            edge_id: None,
        });
    }

    let mut incoming: HashMap<&str, Vec<&DataFlowV2Edge>> = HashMap::new();
    let mut outgoing: HashMap<&str, Vec<&DataFlowV2Edge>> = HashMap::new();
    for e in &directed_edges {
        incoming.entry(e.to_id.as_str()).or_default().push(e);
        outgoing.entry(e.from_id.as_str()).or_default().push(e);
    }

    for id in &topo.order {
        let Some(node) = by_id.get(id.as_str()) else {
            continue;
        };

        let in_edges = incoming.get(id.as_str());
        let has_formula = node
            .expr
            .as_deref()
            .map(|s| !s.trim().is_empty())
            .unwrap_or(false);
        let is_changed_source = changed_set.contains(id.as_str());
        let was_two_way_updated = updates_by_id.contains_key(id.as_str());

        if (is_changed_source && !has_formula) || (was_two_way_updated && !has_formula) {
            continue;
        }

        if in_edges.map(|v| v.is_empty()).unwrap_or(true) && !has_formula {
            continue;
        }

        let mut parent_vals: Vec<f64> = Vec::new();
        let mut ctx: HashMap<String, f64> = live_vars.clone();

        if let Some(edges_in) = in_edges {
            for e in edges_in {
                if let Some(&pv) = live_values.get(&e.from_id) {
                    parent_vals.push(pv);
                    if let Some(ev) = e
                        .variable_name
                        .as_deref()
                        .map(str::trim)
                        .filter(|s| !s.is_empty())
                    {
                        ctx.insert(ev.to_string(), pv);
                    }
                    if let Some(pn) = by_id.get(e.from_id.as_str()) {
                        if let Some(nv) = pn
                            .variable_name
                            .as_deref()
                            .map(str::trim)
                            .filter(|s| !s.is_empty())
                        {
                            ctx.insert(nv.to_string(), pv);
                        }
                    }
                }
            }
        }

        let sum: f64 = parent_vals.iter().sum();
        let count = parent_vals.len() as f64;
        let avg = if parent_vals.is_empty() { 0.0 } else { sum / count };
        let first = parent_vals.first().copied().unwrap_or(node.value);

        if !parent_vals.is_empty() {
            ctx.insert("input".to_string(), first);
            ctx.insert("sum".to_string(), sum);
            ctx.insert("avg".to_string(), avg);
            ctx.insert("count".to_string(), count);
            ctx.insert("first".to_string(), first);
        }

        if node.locked && (!parent_vals.is_empty() || has_formula) {
            diagnostics.push(DataFlowV2Diagnostic {
                code: "TARGET_LOCKED".to_string(),
                message: format!("Cannot overwrite locked node '{}'", id),
                tip: "Unlock this card or pause the incoming binding to allow updates.".to_string(),
                node_id: Some(id.clone()),
                edge_id: in_edges.and_then(|v| v.first()).map(|e| e.id.clone()),
            });
            continue;
        }

        let mut node_error: Option<DataFlowV2Diagnostic> = None;
        let computed: Option<f64> = if has_formula || node.kind == "calculator" {
            let raw_expr = node.expr.as_deref().unwrap_or("sum").trim();
            let template = if raw_expr.is_empty() { "sum" } else { raw_expr };
            let eval = evaluate_formula_with_vars(template, &ctx);
            if eval.ok {
                Some(eval.value)
            } else {
                let diag = DataFlowV2Diagnostic {
                    code: eval.error_code.unwrap_or_else(|| "FORMULA_SYNTAX".to_string()),
                    message: eval
                        .error_message
                        .unwrap_or_else(|| "Formula evaluation failed".to_string()),
                    tip: eval
                        .tip
                        .unwrap_or_else(|| "Check syntax and referenced variables.".to_string()),
                    node_id: Some(id.clone()),
                    edge_id: None,
                };
                diagnostics.push(diag.clone());
                node_error = Some(diag);
                None
            }
        } else if node.kind == "counter" && !parent_vals.is_empty() {
            Some(sum.round())
        } else if !parent_vals.is_empty() {
            Some(sum)
        } else {
            None
        };

        if let Some(next_val) = computed {
            live_values.insert(id.clone(), next_val);
            if let Some(vn) = node
                .variable_name
                .as_deref()
                .map(str::trim)
                .filter(|s| !s.is_empty())
            {
                live_vars.insert(vn.to_string(), next_val);
                variable_updates.insert(vn.to_string(), next_val);
            }
            if let Some(out_edges) = outgoing.get(id.as_str()) {
                for oe in out_edges {
                    if let Some(ev) = oe
                        .variable_name
                        .as_deref()
                        .map(str::trim)
                        .filter(|s| !s.is_empty())
                    {
                        live_vars.insert(ev.to_string(), next_val);
                        variable_updates.insert(ev.to_string(), next_val);
                    }
                }
            }
            updates_by_id.insert(
                id.clone(),
                DataFlowV2Update {
                    id: id.clone(),
                    value: next_val,
                    formatted: format_number(next_val),
                    source_count: parent_vals.len(),
                    error: None,
                },
            );
        } else if let Some(err_diag) = node_error {
            let prev = live_values.get(id).copied().unwrap_or(node.value);
            updates_by_id.insert(
                id.clone(),
                DataFlowV2Update {
                    id: id.clone(),
                    value: prev,
                    formatted: format_number(prev),
                    source_count: parent_vals.len(),
                    error: Some(err_diag),
                },
            );
        }
    }

    let mut updates: Vec<DataFlowV2Update> = updates_by_id.into_values().collect();
    updates.sort_by(|a, b| a.id.cmp(&b.id));

    DataFlowV2Result {
        updates,
        variable_updates,
        diagnostics,
        cycle_node_ids: topo.cycle_node_ids,
        evaluation_order: topo.order,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn vars(pairs: &[(&str, f64)]) -> HashMap<String, f64> {
        pairs.iter().map(|(k, v)| (k.to_string(), *v)).collect()
    }

    #[test]
    fn test_word_boundary_rate_vs_tax_rate() {
        let v = vars(&[("rate", 10.0), ("tax_rate", 0.2), ("rate_bonus", 5.0)]);
        let res = evaluate_formula_with_vars("rate * (1 + tax_rate) + rate_bonus", &v);
        assert!(res.ok, "unexpected error: {:?}", res);
        assert!((res.value - 17.0).abs() < 1e-9);
        assert_eq!(res.formatted, "17");
    }

    #[test]
    fn test_word_boundary_input_vs_throughput_and_sum_vs_summary() {
        let v = vars(&[("input", 4.0), ("throughput", 100.0), ("sum", 3.0), ("summary", 50.0)]);
        let res = evaluate_formula_with_vars("input + throughput + sum + summary", &v);
        assert!(res.ok);
        assert!((res.value - 157.0).abs() < 1e-9);
    }

    #[test]
    fn test_builtin_sum_and_avg() {
        let v = vars(&[("a", 10.0), ("b", 20.0), ("c", 30.0)]);
        let s = evaluate_formula_with_vars("SUM(a, b, c)", &v);
        assert!(s.ok && (s.value - 60.0).abs() < 1e-9);
        let a = evaluate_formula_with_vars("AVG(a, b, c)", &v);
        assert!(a.ok && (a.value - 20.0).abs() < 1e-9);
    }

    #[test]
    fn test_builtin_min_max_abs() {
        let v = vars(&[("x", -12.5)]);
        let res = evaluate_formula_with_vars("MAX(MIN(ABS(x), 10), 4)", &v);
        assert!(res.ok && (res.value - 10.0).abs() < 1e-9);
    }

    #[test]
    fn test_builtin_round_one_and_two_args() {
        let v = HashMap::new();
        let r1 = evaluate_formula_with_vars("ROUND(3.6)", &v);
        assert!(r1.ok && (r1.value - 4.0).abs() < 1e-9);
        let r2 = evaluate_formula_with_vars("ROUND(3.14159, 2)", &v);
        assert!(r2.ok && (r2.value - 3.14).abs() < 1e-9);
        assert_eq!(r2.formatted, "3.14");
    }

    #[test]
    fn test_builtin_clamp() {
        let v = HashMap::new();
        assert!((evaluate_formula_with_vars("CLAMP(150, 0, 100)", &v).value - 100.0).abs() < 1e-9);
        assert!((evaluate_formula_with_vars("CLAMP(-5, 0, 100)", &v).value - 0.0).abs() < 1e-9);
        assert!((evaluate_formula_with_vars("CLAMP(42, 0, 100)", &v).value - 42.0).abs() < 1e-9);
        let bad = evaluate_formula_with_vars("CLAMP(50, 100, 0)", &v);
        assert!(!bad.ok);
        assert_eq!(bad.error_code.as_deref(), Some("FORMULA_SYNTAX"));
    }

    #[test]
    fn test_builtin_if_and_short_circuit_div_by_zero() {
        let v = vars(&[("denom", 0.0), ("num", 42.0)]);
        let safe = evaluate_formula_with_vars("IF(denom == 0, 0, num / denom)", &v);
        assert!(safe.ok && safe.value == 0.0);

        let v2 = vars(&[("denom", 6.0), ("num", 42.0)]);
        let non_zero = evaluate_formula_with_vars("IF(denom != 0, num / denom, 0)", &v2);
        assert!(non_zero.ok && (non_zero.value - 7.0).abs() < 1e-9);
    }

    #[test]
    fn test_comparisons_and_power_precedence() {
        let v = vars(&[("x", 3.0), ("y", 9.0)]);
        assert!((evaluate_formula_with_vars("x ^ 2 == y", &v).value - 1.0).abs() < 1e-9);
        assert!((evaluate_formula_with_vars("x * 3 >= y", &v).value - 1.0).abs() < 1e-9);
        assert!((evaluate_formula_with_vars("x < 2", &v).value - 0.0).abs() < 1e-9);
    }

    #[test]
    fn test_division_by_zero_diagnostic_tip() {
        let v = vars(&[("a", 10.0), ("b", 0.0)]);
        let res = evaluate_formula_with_vars("a / b", &v);
        assert!(!res.ok);
        assert_eq!(res.error_code.as_deref(), Some("DIV_BY_ZERO"));
        assert!(res.tip.as_deref().unwrap_or("").contains("IF("));
    }

    #[test]
    fn test_unknown_variable_diagnostic_tip() {
        let v = vars(&[("price", 50.0), ("qty", 2.0)]);
        let res = evaluate_formula_with_vars("price * quantity", &v);
        assert!(!res.ok);
        assert_eq!(res.error_code.as_deref(), Some("UNKNOWN_VARIABLE"));
        assert_eq!(res.missing_vars, vec!["quantity".to_string()]);
        let tip = res.tip.unwrap_or_default();
        assert!(tip.contains("quantity") && tip.contains("price"));
    }

    #[test]
    fn test_syntax_error_diagnostic_tip() {
        let v = HashMap::new();
        let res = evaluate_formula_with_vars("(10 + 5", &v);
        assert!(!res.ok);
        assert_eq!(res.error_code.as_deref(), Some("FORMULA_SYNTAX"));
        assert!(res.tip.is_some());

        let bare_eq = evaluate_formula_with_vars("10 = 10", &v);
        assert!(!bare_eq.ok);
        assert_eq!(bare_eq.error_code.as_deref(), Some("FORMULA_SYNTAX"));
        assert!(bare_eq.tip.unwrap_or_default().contains("=="));
    }

    #[test]
    fn test_propagate_v1_uses_word_boundary_evaluator() {
        let updates = propagate_data_flow(
            &[
                DataFlowNode { id: "a".into(), kind: "counter".into(), value: 10.0, expr: None },
                DataFlowNode { id: "b".into(), kind: "counter".into(), value: 20.0, expr: None },
                DataFlowNode {
                    id: "c".into(),
                    kind: "calculator".into(),
                    value: 0.0,
                    expr: Some("ROUND(AVG(input, sum), 1) + count".into()),
                },
            ],
            &[
                LayoutEdgeInput { from_id: "a".into(), to_id: "c".into(), label: "".into() },
                LayoutEdgeInput { from_id: "b".into(), to_id: "c".into(), label: "".into() },
            ],
        );
        assert_eq!(updates.len(), 1);
        // input=10, sum=30 -> AVG=20, + count(2) = 22
        assert!((updates[0].value - 22.0).abs() < 1e-9);
    }

    #[test]
    fn test_two_way_propagation_no_oscillation() {
        let nodes = vec![
            DataFlowV2Node { id: "a".into(), kind: "slider".into(), value: 5.0, expr: None, variable_name: Some("seats".into()), locked: false },
            DataFlowV2Node { id: "b".into(), kind: "counter".into(), value: 42.0, expr: None, variable_name: Some("seats".into()), locked: false },
            DataFlowV2Node { id: "c".into(), kind: "other".into(), value: 1.0, expr: None, variable_name: None, locked: false },
        ];
        let edges = vec![
            DataFlowV2Edge { id: "e1".into(), from_id: "a".into(), to_id: "b".into(), mode: "two-way".into(), variable_name: Some("seats".into()), paused: false },
            DataFlowV2Edge { id: "e2".into(), from_id: "b".into(), to_id: "c".into(), mode: "two-way".into(), variable_name: None, paused: false },
            // Loop back to a — visited guard must stop oscillation cleanly
            DataFlowV2Edge { id: "e3".into(), from_id: "c".into(), to_id: "a".into(), mode: "two-way".into(), variable_name: None, paused: false },
        ];
        let res = propagate_data_flow_v2(&nodes, &edges, &HashMap::new(), &["b".to_string()]);
        assert!(res.cycle_node_ids.is_empty());
        assert!(res.diagnostics.is_empty());
        let a_upd = res.updates.iter().find(|u| u.id == "a").expect("a updated");
        let c_upd = res.updates.iter().find(|u| u.id == "c").expect("c updated");
        assert!((a_upd.value - 42.0).abs() < 1e-9);
        assert!((c_upd.value - 42.0).abs() < 1e-9);
        assert!((res.variable_updates.get("seats").copied().unwrap_or(0.0) - 42.0).abs() < 1e-9);
    }

    #[test]
    fn test_three_node_cycle_detection() {
        let nodes = vec![
            DataFlowV2Node { id: "n1".into(), kind: "calculator".into(), value: 1.0, expr: Some("input + 1".into()), variable_name: None, locked: false },
            DataFlowV2Node { id: "n2".into(), kind: "calculator".into(), value: 2.0, expr: Some("input + 1".into()), variable_name: None, locked: false },
            DataFlowV2Node { id: "n3".into(), kind: "calculator".into(), value: 3.0, expr: Some("input + 1".into()), variable_name: None, locked: false },
        ];
        let edges = vec![
            DataFlowV2Edge { id: "e1".into(), from_id: "n1".into(), to_id: "n2".into(), mode: "one-way".into(), variable_name: None, paused: false },
            DataFlowV2Edge { id: "e2".into(), from_id: "n2".into(), to_id: "n3".into(), mode: "one-way".into(), variable_name: None, paused: false },
            DataFlowV2Edge { id: "e3".into(), from_id: "n3".into(), to_id: "n1".into(), mode: "one-way".into(), variable_name: None, paused: false },
        ];
        let res = propagate_data_flow_v2(&nodes, &edges, &HashMap::new(), &[]);
        assert_eq!(res.cycle_node_ids.len(), 3);
        assert!(res.diagnostics.iter().any(|d| d.code == "CYCLE_DETECTED"));
    }

    #[test]
    fn test_v2_locked_target_and_formula_error_diagnostic() {
        let nodes = vec![
            DataFlowV2Node { id: "src".into(), kind: "counter".into(), value: 25.0, expr: None, variable_name: Some("rate".into()), locked: false },
            DataFlowV2Node { id: "locked_tgt".into(), kind: "counter".into(), value: 5.0, expr: None, variable_name: None, locked: true },
            DataFlowV2Node { id: "bad_calc".into(), kind: "calculator".into(), value: 0.0, expr: Some("rate / 0".into()), variable_name: None, locked: false },
        ];
        let edges = vec![
            DataFlowV2Edge { id: "e1".into(), from_id: "src".into(), to_id: "locked_tgt".into(), mode: "one-way".into(), variable_name: None, paused: false },
            DataFlowV2Edge { id: "e2".into(), from_id: "src".into(), to_id: "bad_calc".into(), mode: "one-way".into(), variable_name: None, paused: false },
        ];
        let res = propagate_data_flow_v2(&nodes, &edges, &HashMap::new(), &["src".to_string()]);
        assert!(res.diagnostics.iter().any(|d| d.code == "TARGET_LOCKED"));
        assert!(res.diagnostics.iter().any(|d| d.code == "DIV_BY_ZERO"));
        let bad_upd = res.updates.iter().find(|u| u.id == "bad_calc").expect("bad calc diagnostic update");
        assert!(bad_upd.error.is_some());
    }
}
