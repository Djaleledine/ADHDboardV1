use serde::{Deserialize, Serialize};

use crate::rtree::{SpatialIndex, SpatialRect};

#[derive(Debug, Clone, Deserialize)]
pub struct SpatialDiffBatch {
    pub upserts: Vec<SpatialRect>,
    pub removes: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SpatialDiffSummary {
    pub upserted: usize,
    pub removed: usize,
    pub total_indexed: usize,
}

/// Applies an incremental batch of node upserts and removals to the R-Tree in O(k log n)
/// instead of triggering a full `bulk_load` on every small board edit.
pub fn apply_spatial_diff(spatial: &mut SpatialIndex, batch: SpatialDiffBatch) -> SpatialDiffSummary {
    let mut removed = 0usize;
    for id in &batch.removes {
        if spatial.remove(id) {
            removed += 1;
        }
    }
    let upserted = batch.upserts.len();
    for rect in batch.upserts {
        spatial.upsert(rect);
    }
    SpatialDiffSummary {
        upserted,
        removed,
        total_indexed: spatial.len(),
    }
}

/// Queries the R-Tree viewport and packs all visible rectangles into a flat Float32Array-ready
/// command buffer with stride 6: `[x, y, width, height, z_index, lod_level]`.
///
/// LOD levels:
/// - `0.0`: Full detail (`zoom >= 0.45`)
/// - `1.0`: Simplified card (`0.22 <= zoom < 0.45`)
/// - `2.0`: Color block / heatmap LOD (`zoom < 0.22`)
pub fn build_render_buffer(
    spatial: &SpatialIndex,
    min_x: f64,
    min_y: f64,
    max_x: f64,
    max_y: f64,
    zoom: f64,
) -> Vec<f32> {
    let mut visible = spatial.query_rect(min_x, min_y, max_x, max_y);
    visible.sort_by_key(|r| r.z_index);

    let lod: f32 = if zoom < 0.22 {
        2.0
    } else if zoom < 0.45 {
        1.0
    } else {
        0.0
    };

    let mut buf = Vec::with_capacity(visible.len() * 6);
    for r in visible {
        buf.push(r.min_x as f32);
        buf.push(r.min_y as f32);
        buf.push((r.max_x - r.min_x) as f32);
        buf.push((r.max_y - r.min_y) as f32);
        buf.push(r.z_index as f32);
        buf.push(lod);
    }
    buf
}
