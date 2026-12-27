use serde::{Deserialize, Serialize};

use crate::geometry::Point2D;
use crate::gesture::{solve_pinch_zoom, PinchCameraResult};
use crate::rtree::WorldBounds;

pub const MIN_ZOOM: f64 = 0.05;
pub const MAX_ZOOM: f64 = 4.0;
pub const DEFAULT_SPRING_STIFFNESS: f64 = 180.0;
pub const DEFAULT_SPRING_DAMPING: f64 = 26.832815729997478; // 2 * sqrt(180) (critically damped)
pub const MAX_SPRING_DT_S: f64 = 0.05;

/// World-origin camera state: `(x, y)` is the top-left world coordinate visible in the viewport.
#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct CameraState {
    pub x: f64,
    pub y: f64,
    pub zoom: f64,
}

impl Default for CameraState {
    fn default() -> Self {
        Self {
            x: 0.0,
            y: 0.0,
            zoom: 1.0,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct CameraSpringResult {
    pub camera: CameraState,
    pub velocity: CameraState,
    pub settled: bool,
}

#[inline]
fn sanitize_finite(v: f64, fallback: f64) -> f64 {
    if v.is_finite() {
        v
    } else {
        fallback
    }
}

/// Clamps zoom to `[MIN_ZOOM, MAX_ZOOM]`, returning `1.0` for non-finite inputs.
#[inline]
pub fn clamp_zoom(z: f64) -> f64 {
    if !z.is_finite() {
        1.0
    } else {
        z.clamp(MIN_ZOOM, MAX_ZOOM)
    }
}

/// Projects a world-space point into screen-space viewport pixels.
#[inline]
pub fn world_to_screen(world: Point2D, cam: CameraState) -> Point2D {
    let z = clamp_zoom(cam.zoom);
    let cx = sanitize_finite(cam.x, 0.0);
    let cy = sanitize_finite(cam.y, 0.0);
    Point2D {
        x: (sanitize_finite(world.x, 0.0) - cx) * z,
        y: (sanitize_finite(world.y, 0.0) - cy) * z,
    }
}

/// Unprojects a screen-space viewport pixel coordinate into world space.
#[inline]
pub fn screen_to_world(screen: Point2D, cam: CameraState) -> Point2D {
    let z = clamp_zoom(cam.zoom);
    let cx = sanitize_finite(cam.x, 0.0);
    let cy = sanitize_finite(cam.y, 0.0);
    Point2D {
        x: cx + sanitize_finite(screen.x, 0.0) / z,
        y: cy + sanitize_finite(screen.y, 0.0) / z,
    }
}

/// Zooms the camera by `factor` while keeping the world point under `screen_pt` stationary.
pub fn zoom_at_point(cam: CameraState, screen_pt: Point2D, factor: f64) -> CameraState {
    let z0 = clamp_zoom(cam.zoom);
    let safe_factor = if factor.is_finite() && factor > 0.0 {
        factor
    } else {
        1.0
    };
    let z1 = clamp_zoom(z0 * safe_factor);
    let sx = sanitize_finite(screen_pt.x, 0.0);
    let sy = sanitize_finite(screen_pt.y, 0.0);
    let anchor = screen_to_world(
        Point2D { x: sx, y: sy },
        CameraState {
            x: cam.x,
            y: cam.y,
            zoom: z0,
        },
    );
    CameraState {
        x: anchor.x - sx / z1,
        y: anchor.y - sy / z1,
        zoom: z1,
    }
}

/// Pans the camera by a screen-space drag delta `(dx_screen, dy_screen)`.
pub fn pan_by_screen_delta(cam: CameraState, dx_screen: f64, dy_screen: f64) -> CameraState {
    let z = clamp_zoom(cam.zoom);
    let dx = sanitize_finite(dx_screen, 0.0);
    let dy = sanitize_finite(dy_screen, 0.0);
    CameraState {
        x: sanitize_finite(cam.x, 0.0) - dx / z,
        y: sanitize_finite(cam.y, 0.0) - dy / z,
        zoom: z,
    }
}

/// Computes the camera state that centers a peer's world coordinate inside the viewport.
///
/// Formula: `cam.x = peer_world_x - (viewport_w * 0.5) / zoom`,
///          `cam.y = peer_world_y - (viewport_h * 0.5) / zoom`.
pub fn follow_peer_camera(
    peer_world_x: f64,
    peer_world_y: f64,
    viewport_w: f64,
    viewport_h: f64,
    zoom: f64,
) -> CameraState {
    let z = clamp_zoom(zoom);
    let px = sanitize_finite(peer_world_x, 0.0);
    let py = sanitize_finite(peer_world_y, 0.0);
    let vw = sanitize_finite(viewport_w, 0.0).max(0.0);
    let vh = sanitize_finite(viewport_h, 0.0).max(0.0);
    CameraState {
        x: px - (vw * 0.5) / z,
        y: py - (vh * 0.5) / z,
        zoom: z,
    }
}

/// Computes a camera that frames `bounds` centered within the viewport with `padding_px` margin.
pub fn compute_fit_camera(
    bounds: &WorldBounds,
    viewport_w: f64,
    viewport_h: f64,
    padding_px: f64,
) -> CameraState {
    let vw = if viewport_w.is_finite() && viewport_w > 0.0 {
        viewport_w
    } else {
        1280.0
    };
    let vh = if viewport_h.is_finite() && viewport_h > 0.0 {
        viewport_h
    } else {
        800.0
    };
    let pad = if padding_px.is_finite() && padding_px >= 0.0 {
        padding_px
    } else {
        0.0
    };
    let min_x = sanitize_finite(bounds.min_x, 0.0);
    let min_y = sanitize_finite(bounds.min_y, 0.0);
    let max_x = sanitize_finite(bounds.max_x, min_x);
    let max_y = sanitize_finite(bounds.max_y, min_y);

    let avail_w = (vw - 2.0 * pad).max(1.0);
    let avail_h = (vh - 2.0 * pad).max(1.0);
    let bw = (max_x - min_x).abs().max(1.0);
    let bh = (max_y - min_y).abs().max(1.0);
    let zoom = clamp_zoom((avail_w / bw).min(avail_h / bh));
    let cx = (min_x + max_x) * 0.5;
    let cy = (min_y + max_y) * 0.5;

    follow_peer_camera(cx, cy, vw, vh, zoom)
}

#[inline]
fn step_spring_axis(pos: f64, target: f64, vel: f64, dt: f64, stiffness: f64, damping: f64) -> (f64, f64) {
    let mut p = pos;
    let mut v = vel;
    let sub_steps = 4u32;
    let h = dt / sub_steps as f64;
    for _ in 0..sub_steps {
        let accel = -stiffness * (p - target) - damping * v;
        v += accel * h;
        p += v * h;
    }
    if !p.is_finite() || !v.is_finite() {
        (target, 0.0)
    } else {
        (p, v)
    }
}

/// Integrates a critically damped spring camera transition clamping `dt_s` to `[0.0, 0.05]`.
///
/// Sub-stepping prevents instability on large `dt_s` (e.g. returning from a background tab)
/// or high stiffness values. Snaps cleanly to `target` with `settled = true` once within
/// position epsilon (`0.05 px`), zoom epsilon (`0.001`), and velocity epsilon (`0.05`).
pub fn spring_step_camera(
    curr: CameraState,
    target: CameraState,
    vel: CameraState,
    dt_s: f64,
    stiffness: f64,
    damping: f64,
) -> CameraSpringResult {
    let dt = if dt_s.is_finite() {
        dt_s.clamp(0.0, MAX_SPRING_DT_S)
    } else {
        0.0
    };
    let k = if stiffness.is_finite() && stiffness > 0.0 {
        stiffness
    } else {
        DEFAULT_SPRING_STIFFNESS
    };
    let c = if damping.is_finite() && damping >= 0.0 {
        damping
    } else {
        DEFAULT_SPRING_DAMPING
    };

    let cx = sanitize_finite(curr.x, 0.0);
    let cy = sanitize_finite(curr.y, 0.0);
    let cz = clamp_zoom(curr.zoom);
    let tx = sanitize_finite(target.x, cx);
    let ty = sanitize_finite(target.y, cy);
    let tz = clamp_zoom(target.zoom);
    let vx0 = sanitize_finite(vel.x, 0.0);
    let vy0 = sanitize_finite(vel.y, 0.0);
    let vz0 = sanitize_finite(vel.zoom, 0.0);

    let (nx, vx) = if dt > 0.0 {
        step_spring_axis(cx, tx, vx0, dt, k, c)
    } else {
        (cx, vx0)
    };
    let (ny, vy) = if dt > 0.0 {
        step_spring_axis(cy, ty, vy0, dt, k, c)
    } else {
        (cy, vy0)
    };
    let (raw_nz, raw_vz) = if dt > 0.0 {
        step_spring_axis(cz, tz, vz0, dt, k, c)
    } else {
        (cz, vz0)
    };
    let nz = clamp_zoom(raw_nz);
    let vz = if (nz - raw_nz).abs() > 1e-12 {
        0.0
    } else {
        raw_vz
    };

    let settled = (nx - tx).abs() < 0.05
        && (ny - ty).abs() < 0.05
        && (nz - tz).abs() < 0.001
        && vx.abs() < 0.05
        && vy.abs() < 0.05
        && vz.abs() < 0.05;

    if settled {
        CameraSpringResult {
            camera: CameraState {
                x: tx,
                y: ty,
                zoom: tz,
            },
            velocity: CameraState {
                x: 0.0,
                y: 0.0,
                zoom: 0.0,
            },
            settled: true,
        }
    } else {
        CameraSpringResult {
            camera: CameraState {
                x: nx,
                y: ny,
                zoom: nz,
            },
            velocity: CameraState {
                x: vx,
                y: vy,
                zoom: vz,
            },
            settled: false,
        }
    }
}

/// Convenience helper for `flyTo` transitions where `duration_ms == 0` snaps instantaneously.
pub fn step_fly_to_camera(
    curr: CameraState,
    target: CameraState,
    vel: CameraState,
    dt_s: f64,
    duration_ms: u32,
    stiffness: f64,
    damping: f64,
) -> CameraSpringResult {
    if duration_ms == 0 {
        let tz = clamp_zoom(target.zoom);
        let tx = sanitize_finite(target.x, 0.0);
        let ty = sanitize_finite(target.y, 0.0);
        return CameraSpringResult {
            camera: CameraState {
                x: tx,
                y: ty,
                zoom: tz,
            },
            velocity: CameraState {
                x: 0.0,
                y: 0.0,
                zoom: 0.0,
            },
            settled: true,
        };
    }
    spring_step_camera(curr, target, vel, dt_s, stiffness, damping)
}

/// Integrates `gesture::solve_pinch_zoom` with the world-origin `CameraState` convention.
pub fn solve_pinch_camera(
    p1_prev: Point2D,
    p2_prev: Point2D,
    p1_curr: Point2D,
    p2_curr: Point2D,
    cam: CameraState,
) -> PinchCameraResult {
    let z = clamp_zoom(cam.zoom);
    let cx = sanitize_finite(cam.x, 0.0);
    let cy = sanitize_finite(cam.y, 0.0);
    // `gesture::solve_pinch_zoom` uses screen-offset convention `screen = world * zoom + offset`.
    let res = solve_pinch_zoom(
        p1_prev,
        p2_prev,
        p1_curr,
        p2_curr,
        -cx * z,
        -cy * z,
        z,
        MIN_ZOOM,
        MAX_ZOOM,
    );
    let next_z = clamp_zoom(res.zoom);
    PinchCameraResult {
        x: -res.x / next_z,
        y: -res.y / next_z,
        zoom: next_z,
        scale_delta: res.scale_delta,
    }
}
