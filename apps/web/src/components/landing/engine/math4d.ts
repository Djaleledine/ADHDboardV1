/**
 * Pure 4D Tesseract (Hypercube) mathematics.
 * - 16 vertices in R^4: (+-1, +-1, +-1, +-1)
 * - 32 edges: pairs differing in exactly 1 bit (Hamming distance === 1)
 * - Orthogonal 4D rotations in XW, YW, ZW planes
 * - Perspective projection from R^4 -> R^3 with normalized w-depth for shading
 */

export interface Vec4 {
  x: number;
  y: number;
  z: number;
  w: number;
}

export interface ProjectedVertex {
  x: number;
  y: number;
  z: number;
  /** Normalized 4D depth in [0..1] (1 = closer in W to camera). */
  wNorm: number;
}

export type EdgePair = readonly [number, number];

function buildTesseractVertices(): readonly Vec4[] {
  const verts: Vec4[] = [];
  for (let i = 0; i < 16; i++) {
    verts.push({
      x: (i & 1) ? 1 : -1,
      y: (i & 2) ? 1 : -1,
      z: (i & 4) ? 1 : -1,
      w: (i & 8) ? 1 : -1,
    });
  }
  return verts;
}

function buildTesseractEdges(): readonly EdgePair[] {
  const edges: EdgePair[] = [];
  for (let i = 0; i < 16; i++) {
    for (let bit = 0; bit < 4; bit++) {
      const j = i ^ (1 << bit);
      if (j > i) {
        edges.push([i, j]);
      }
    }
  }
  return edges;
}

export const TESSERACT_VERTICES: readonly Vec4[] = buildTesseractVertices();
export const TESSERACT_EDGES: readonly EdgePair[] = buildTesseractEdges();

/**
 * Rotates a 4D vertex in the XW, YW, and ZW planes and projects it into 3D.
 * Safe against division by zero by enforcing a minimum denominator.
 */
export function rotate4DAndProject(
  v: Vec4,
  axw: number,
  ayw: number,
  azw: number,
  wCameraDist = 3.2,
  scale3D = 1.65
): ProjectedVertex {
  // 1. XW-plane rotation (signature inside-out hypercube inversion)
  const cxw = Math.cos(axw);
  const sxw = Math.sin(axw);
  const x1 = v.x * cxw - v.w * sxw;
  const w1 = v.x * sxw + v.w * cxw;

  // 2. YW-plane rotation
  const cyw = Math.cos(ayw);
  const syw = Math.sin(ayw);
  const y2 = v.y * cyw - w1 * syw;
  const w2 = v.y * syw + w1 * cyw;

  // 3. ZW-plane rotation
  const czw = Math.cos(azw);
  const szw = Math.sin(azw);
  const z3 = v.z * czw - w2 * szw;
  const w3 = v.z * szw + w2 * czw;

  // 4. Perspective projection from 4D -> 3D (clamped denominator avoids NaN/Inf)
  const denom = Math.max(0.4, wCameraDist - w3);
  const factor = scale3D / denom;

  const wNorm = Math.max(0, Math.min(1, (w3 + 1.5) / 3.0));
  return {
    x: x1 * factor,
    y: y2 * factor,
    z: z3 * factor,
    wNorm,
  };
}

/**
 * Projects all 16 vertices of the tesseract into a preallocated or fresh array.
 */
export function projectTesseract(
  axw: number,
  ayw: number,
  azw: number,
  wCameraDist = 3.2,
  scale3D = 1.65,
  out?: ProjectedVertex[]
): ProjectedVertex[] {
  const target = out ?? new Array<ProjectedVertex>(16);
  for (let i = 0; i < 16; i++) {
    const p = rotate4DAndProject(TESSERACT_VERTICES[i]!, axw, ayw, azw, wCameraDist, scale3D);
    if (target[i]) {
      target[i]!.x = p.x;
      target[i]!.y = p.y;
      target[i]!.z = p.z;
      target[i]!.wNorm = p.wNorm;
    } else {
      target[i] = p;
    }
  }
  return target;
}
