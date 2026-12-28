use rstar::{PointDistance, RTree, RTreeObject, AABB};
use serde::{Deserialize, Serialize};
use std::collections::HashMap;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct SpatialRect {
    pub id: String,
    pub min_x: f64,
    pub min_y: f64,
    pub max_x: f64,
    pub max_y: f64,
    pub z_index: i32,
    #[serde(default)]
    pub node_type_id: u32,
    #[serde(default)]
    pub color_packed: u32,
}

impl SpatialRect {
    pub fn new(id: String, x: f64, y: f64, width: f64, height: f64, z_index: i32) -> Self {
        let min_x = x.min(x + width);
        let max_x = x.max(x + width);
        let min_y = y.min(y + height);
        let max_y = y.max(y + height);
        Self {
            id,
            min_x,
            min_y,
            max_x,
            max_y,
            z_index,
            node_type_id: 0,
            color_packed: 0,
        }
    }

    pub fn with_meta(mut self, node_type_id: u32, color_packed: u32) -> Self {
        self.node_type_id = node_type_id;
        self.color_packed = color_packed;
        self
    }

    pub fn contains_point(&self, px: f64, py: f64) -> bool {
        px >= self.min_x && px <= self.max_x && py >= self.min_y && py <= self.max_y
    }

    pub fn center(&self) -> [f64; 2] {
        [
            (self.min_x + self.max_x) * 0.5,
            (self.min_y + self.max_y) * 0.5,
        ]
    }
}

impl PartialEq for SpatialRect {
    fn eq(&self, other: &Self) -> bool {
        self.id == other.id
    }
}

impl RTreeObject for SpatialRect {
    type Envelope = AABB<[f64; 2]>;

    fn envelope(&self) -> Self::Envelope {
        AABB::from_corners([self.min_x, self.min_y], [self.max_x, self.max_y])
    }
}

impl PointDistance for SpatialRect {
    fn distance_2(&self, point: &[f64; 2]) -> f64 {
        let dx = if point[0] < self.min_x {
            self.min_x - point[0]
        } else if point[0] > self.max_x {
            point[0] - self.max_x
        } else {
            0.0
        };
        let dy = if point[1] < self.min_y {
            self.min_y - point[1]
        } else if point[1] > self.max_y {
            point[1] - self.max_y
        } else {
            0.0
        };
        dx * dx + dy * dy
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WorldBounds {
    pub min_x: f64,
    pub min_y: f64,
    pub max_x: f64,
    pub max_y: f64,
}

#[derive(Default)]
pub struct SpatialIndex {
    tree: RTree<SpatialRect>,
    by_id: HashMap<String, SpatialRect>,
}

impl SpatialIndex {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn len(&self) -> usize {
        self.by_id.len()
    }

    pub fn is_empty(&self) -> bool {
        self.by_id.is_empty()
    }

    pub fn clear(&mut self) {
        self.tree = RTree::new();
        self.by_id.clear();
    }

    /// Bulk-loads all rectangles using STR packing (Sort-Tile-Recursive) for optimal query speed.
    pub fn bulk_load(&mut self, items: Vec<SpatialRect>) {
        self.by_id.clear();
        let mut deduped = Vec::with_capacity(items.len());
        for item in items {
            self.by_id.insert(item.id.clone(), item.clone());
        }
        deduped.extend(self.by_id.values().cloned());
        self.tree = RTree::bulk_load(deduped);
    }

    /// Inserts or updates an item's bounding box in O(log n).
    pub fn upsert(&mut self, item: SpatialRect) {
        if let Some(existing) = self.by_id.remove(&item.id) {
            self.tree.remove(&existing);
        }
        self.by_id.insert(item.id.clone(), item.clone());
        self.tree.insert(item);
    }

    /// Removes an item by ID in O(log n).
    pub fn remove(&mut self, id: &str) -> bool {
        if let Some(existing) = self.by_id.remove(id) {
            self.tree.remove(&existing);
            true
        } else {
            false
        }
    }

    pub fn get(&self, id: &str) -> Option<&SpatialRect> {
        self.by_id.get(id)
    }

    /// Returns IDs of all nodes intersecting the viewport AABB, ordered back-to-front by z_index.
    pub fn viewport_cull(&self, min_x: f64, min_y: f64, max_x: f64, max_y: f64) -> Vec<String> {
        let envelope = AABB::from_corners([min_x.min(max_x), min_y.min(max_y)], [min_x.max(max_x), min_y.max(max_y)]);
        let mut matches: Vec<&SpatialRect> = self.tree.locate_in_envelope_intersecting(&envelope).collect();
        matches.sort_by(|a, b| a.z_index.cmp(&b.z_index).then_with(|| a.id.cmp(&b.id)));
        matches.into_iter().map(|r| r.id.clone()).collect()
    }

    /// Returns all intersecting SpatialRects for obstacle-aware routing or marquee selection.
    pub fn query_rect(&self, min_x: f64, min_y: f64, max_x: f64, max_y: f64) -> Vec<SpatialRect> {
        let envelope = AABB::from_corners([min_x.min(max_x), min_y.min(max_y)], [min_x.max(max_x), min_y.max(max_y)]);
        let mut matches: Vec<SpatialRect> = self
            .tree
            .locate_in_envelope_intersecting(&envelope)
            .cloned()
            .collect();
        matches.sort_by(|a, b| a.z_index.cmp(&b.z_index).then_with(|| a.id.cmp(&b.id)));
        matches
    }

    /// Hit-tests a world coordinate and returns the topmost (highest z_index) matching node ID.
    pub fn hit_test_point(&self, px: f64, py: f64) -> Option<String> {
        let envelope = AABB::from_point([px, py]);
        self.tree
            .locate_in_envelope_intersecting(&envelope)
            .filter(|r| r.contains_point(px, py))
            .max_by(|a, b| a.z_index.cmp(&b.z_index).then_with(|| a.id.cmp(&b.id)))
            .map(|r| r.id.clone())
    }

    /// Finds the nearest node to a given world coordinate.
    pub fn nearest_neighbor(&self, px: f64, py: f64) -> Option<String> {
        self.tree.nearest_neighbor(&[px, py]).map(|r| r.id.clone())
    }

    /// Computes overall bounding box of all nodes in the canvas (used for Zoom-to-Fit).
    pub fn world_bounds(&self) -> Option<WorldBounds> {
        if self.by_id.is_empty() {
            return None;
        }
        let mut min_x = f64::INFINITY;
        let mut min_y = f64::INFINITY;
        let mut max_x = f64::NEG_INFINITY;
        let mut max_y = f64::NEG_INFINITY;
        for rect in self.by_id.values() {
            min_x = min_x.min(rect.min_x);
            min_y = min_y.min(rect.min_y);
            max_x = max_x.max(rect.max_x);
            max_y = max_y.max(rect.max_y);
        }
        Some(WorldBounds {
            min_x,
            min_y,
            max_x,
            max_y,
        })
    }
}
