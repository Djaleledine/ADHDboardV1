use serde::{Deserialize, Serialize};
use std::collections::{HashMap, HashSet};

const VECTOR_DIM: usize = 128;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SearchDocument {
    pub id: String,
    pub title: String,
    pub body: String,
    pub tags: Vec<String>,
    /// Optional dense semantic embedding (e.g. 384-d from Transformers.js / ONNX WebGPU).
    /// When omitted, canvas-core computes a deterministic 128-d character trigram semantic vector.
    pub embedding: Option<Vec<f32>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SearchHit {
    pub id: String,
    pub score: f64,
    pub bm25_score: f64,
    pub vector_score: f64,
    pub snippet: String,
}

struct StoredDoc {
    id: String,
    title: String,
    body: String,
    term_freqs: HashMap<String, f64>,
    doc_len: f64,
    vector: Vec<f32>,
}

fn is_stopword(w: &str) -> bool {
    matches!(
        w,
        "the" | "and" | "for" | "that" | "with" | "this" | "from" | "are" | "was" | "were"
            | "have" | "has" | "had" | "not" | "but" | "you" | "your" | "into" | "about"
    )
}

fn normalize_token(token: &str) -> String {
    let mut s = token.to_ascii_lowercase();
    if s.len() > 4 {
        for suffix in ["ing", "ed", "es", "s"] {
            if s.ends_with(suffix) && s.len() > suffix.len() + 2 {
                s.truncate(s.len() - suffix.len());
                break;
            }
        }
    }
    s
}

fn tokenize(text: &str) -> Vec<String> {
    text.split(|c: char| !c.is_alphanumeric())
        .filter(|t| t.len() >= 2)
        .map(normalize_token)
        .filter(|t| !is_stopword(t))
        .collect()
}

/// Deterministic local character n-gram hashing into a unit-normalized dense vector.
/// Enables offline fuzzy/conceptual similarity matching without external model downloads.
fn compute_local_vector(text: &str) -> Vec<f32> {
    let mut vec = vec![0.0f32; VECTOR_DIM];
    let clean: String = text
        .to_ascii_lowercase()
        .chars()
        .map(|c| if c.is_alphanumeric() { c } else { ' ' })
        .collect();
    let bytes = clean.as_bytes();
    if bytes.len() < 3 {
        return vec;
    }

    for window in bytes.windows(3) {
        let mut h: u64 = 14695981039346656037;
        for &b in window {
            h ^= b as u64;
            h = h.wrapping_mul(1099511628211);
        }
        let idx = (h as usize) % VECTOR_DIM;
        let sign = if (h >> 63) == 0 { 1.0f32 } else { -1.0f32 };
        vec[idx] += sign;
    }

    let norm: f32 = vec.iter().map(|v| v * v).sum::<f32>().sqrt();
    if norm > 1e-6 {
        for v in &mut vec {
            *v /= norm;
        }
    }
    vec
}

fn cosine_similarity(a: &[f32], b: &[f32]) -> f64 {
    if a.len() != b.len() || a.is_empty() {
        return 0.0;
    }
    let mut dot = 0.0f64;
    let mut na = 0.0f64;
    let mut nb = 0.0f64;
    for (&x, &y) in a.iter().zip(b.iter()) {
        dot += (x as f64) * (y as f64);
        na += (x as f64) * (x as f64);
        nb += (y as f64) * (y as f64);
    }
    let denom = (na.sqrt() * nb.sqrt()).max(1e-9);
    (dot / denom).clamp(-1.0, 1.0)
}

#[derive(Default)]
pub struct LocalSearchIndex {
    docs: HashMap<String, StoredDoc>,
    doc_freqs: HashMap<String, usize>,
    total_len: f64,
}

impl LocalSearchIndex {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn len(&self) -> usize {
        self.docs.len()
    }

    pub fn clear(&mut self) {
        self.docs.clear();
        self.doc_freqs.clear();
        self.total_len = 0.0;
    }

    pub fn remove_document(&mut self, id: &str) {
        if let Some(old) = self.docs.remove(id) {
            self.total_len -= old.doc_len;
            for term in old.term_freqs.keys() {
                if let Some(df) = self.doc_freqs.get_mut(term) {
                    if *df <= 1 {
                        self.doc_freqs.remove(term);
                    } else {
                        *df -= 1;
                    }
                }
            }
        }
    }

    pub fn index_document(&mut self, doc: SearchDocument) {
        self.remove_document(&doc.id);

        let mut term_freqs: HashMap<String, f64> = HashMap::new();
        for t in tokenize(&doc.title) {
            *term_freqs.entry(t).or_insert(0.0) += 2.5;
        }
        for tag in &doc.tags {
            for t in tokenize(tag) {
                *term_freqs.entry(t).or_insert(0.0) += 2.0;
            }
        }
        for t in tokenize(&doc.body) {
            *term_freqs.entry(t).or_insert(0.0) += 1.0;
        }

        let doc_len: f64 = term_freqs.values().sum::<f64>().max(1.0);
        for term in term_freqs.keys() {
            *self.doc_freqs.entry(term.clone()).or_insert(0) += 1;
        }
        self.total_len += doc_len;

        let combined = format!("{} {} {}", doc.title, doc.tags.join(" "), doc.body);
        let vector = doc.embedding.unwrap_or_else(|| compute_local_vector(&combined));

        self.docs.insert(
            doc.id.clone(),
            StoredDoc {
                id: doc.id,
                title: doc.title,
                body: doc.body,
                term_freqs,
                doc_len,
                vector,
            },
        );
    }

    /// Hybrid Okapi BM25 + Dense Cosine Vector search fused with Reciprocal Rank Fusion (RRF).
    pub fn search(&self, query: &str, query_embedding: Option<&[f32]>, limit: usize) -> Vec<SearchHit> {
        if self.docs.is_empty() || query.trim().is_empty() {
            return Vec::new();
        }
        let query_terms: HashSet<String> = tokenize(query).into_iter().collect();
        let n_docs = self.docs.len() as f64;
        let avg_dl = (self.total_len / n_docs).max(1.0);
        let k1 = 1.5;
        let b = 0.75;

        let local_qvec = compute_local_vector(query);
        let qvec: &[f32] = query_embedding.unwrap_or(&local_qvec);

        let mut scored: Vec<(String, f64, f64)> = Vec::with_capacity(self.docs.len());

        for doc in self.docs.values() {
            let mut bm25 = 0.0;
            for term in &query_terms {
                if let Some(&tf) = doc.term_freqs.get(term) {
                    let df = *self.doc_freqs.get(term).unwrap_or(&0) as f64;
                    let idf = ((n_docs - df + 0.5) / (df + 0.5) + 1.0).ln();
                    let denom = tf + k1 * (1.0 - b + b * (doc.doc_len / avg_dl));
                    bm25 += idf * ((tf * (k1 + 1.0)) / denom);
                }
            }
            let vec_sim = if doc.vector.len() == qvec.len() {
                cosine_similarity(&doc.vector, qvec).max(0.0)
            } else {
                0.0
            };

            if bm25 > 0.0 || vec_sim > 0.12 {
                scored.push((doc.id.clone(), bm25, vec_sim));
            }
        }

        // Reciprocal Rank Fusion (RRF) across lexical & semantic rankings
        let mut bm25_order = scored.clone();
        bm25_order.sort_by(|a, b| b.1.partial_cmp(&a.1).unwrap_or(std::cmp::Ordering::Equal));
        let mut vec_order = scored.clone();
        vec_order.sort_by(|a, b| b.2.partial_cmp(&a.2).unwrap_or(std::cmp::Ordering::Equal));

        let mut rrf_scores: HashMap<String, (f64, f64, f64)> = HashMap::new();
        let rrf_k = 60.0;
        for (rank, (id, bm25, vec_sim)) in bm25_order.iter().enumerate() {
            let entry = rrf_scores.entry(id.clone()).or_insert((0.0, *bm25, *vec_sim));
            if *bm25 > 0.0 {
                entry.0 += 1.2 / (rrf_k + (rank as f64) + 1.0);
            }
        }
        for (rank, (id, bm25, vec_sim)) in vec_order.iter().enumerate() {
            let entry = rrf_scores.entry(id.clone()).or_insert((0.0, *bm25, *vec_sim));
            if *vec_sim > 0.12 {
                entry.0 += 1.0 / (rrf_k + (rank as f64) + 1.0);
            }
        }

        let mut hits: Vec<SearchHit> = rrf_scores
            .into_iter()
            .filter_map(|(id, (score, bm25_score, vector_score))| {
                let doc = self.docs.get(&id)?;
                let snippet = build_snippet(&doc.title, &doc.body, query);
                Some(SearchHit {
                    id,
                    score,
                    bm25_score,
                    vector_score,
                    snippet,
                })
            })
            .collect();

        hits.sort_by(|a, b| b.score.partial_cmp(&a.score).unwrap_or(std::cmp::Ordering::Equal));
        hits.truncate(limit.max(1));
        hits
    }
}

fn build_snippet(title: &str, body: &str, query: &str) -> String {
    let text = if body.trim().is_empty() { title } else { body };
    let lower_text = text.to_ascii_lowercase();
    let first_q = query
        .split_whitespace()
        .next()
        .unwrap_or("")
        .to_ascii_lowercase();

    if let Some(pos) = lower_text.find(&first_q) {
        let start = pos.saturating_sub(40);
        let end = (pos + 100).min(text.len());
        let slice = text
            .chars()
            .skip(text[..start].chars().count())
            .take(text[start..end].chars().count())
            .collect::<String>();
        let trimmed = slice.replace('\n', " ").trim().to_string();
        if start > 0 {
            format!("...{}", trimmed)
        } else {
            trimmed
        }
    } else {
        text.chars().take(120).collect::<String>().replace('\n', " ")
    }
}
