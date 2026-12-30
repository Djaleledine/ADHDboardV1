import * as THREE from "three";

export interface FlowArrowsRig {
  group: THREE.Group;
  update(time: number, chapterProgress: number, colorAHex: string, colorBHex: string): void;
  dispose(): void;
}

const VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uOpacity;
  uniform vec3 uColorA;
  uniform vec3 uColorB;
  varying vec2 vUv;

  void main() {
    float flow = fract(vUv.x * 3.0 - uTime * 0.85);
    float pulse = smoothstep(0.0, 0.25, flow) * (1.0 - smoothstep(0.25, 0.72, flow));
    vec3 baseCol = mix(uColorA, uColorB, vUv.x);
    vec3 finalCol = mix(baseCol * 0.45, baseCol * 1.45, pulse);
    float edgeFade = smoothstep(0.0, 0.08, vUv.x) * (1.0 - smoothstep(0.92, 1.0, vUv.x));
    float alpha = uOpacity * edgeFade * (0.28 + pulse * 0.72);
    gl_FragColor = vec4(finalCol, alpha);
  }
`;

function createCurveMesh(
  points: THREE.Vector3[],
  radius: number,
  colorA: string,
  colorB: string
): { mesh: THREE.Mesh; material: THREE.ShaderMaterial; geometry: THREE.TubeGeometry } {
  const curve = new THREE.CatmullRomCurve3(points);
  const geometry = new THREE.TubeGeometry(curve, 36, radius, 8, false);
  const material = new THREE.ShaderMaterial({
    vertexShader: VERTEX_SHADER,
    fragmentShader: FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uColorA: { value: new THREE.Color(colorA) },
      uColorB: { value: new THREE.Color(colorB) },
    },
  });
  const mesh = new THREE.Mesh(geometry, material);
  return { mesh, material, geometry };
}

/**
 * Procedural 3D Bézier spline arrows with custom GLSL travelling pulse shader.
 * Visible smoothly during Chapter 2 (Reactive Data-Flow Pipeline) and Chapter 5 (CRDT Sync).
 */
export function createFlowArrowsRig(): FlowArrowsRig {
  const group = new THREE.Group();
  group.name = "vc-flow-arrows";

  const curveDefs: THREE.Vector3[][] = [
    // Arrow 1: Input stack -> Formula prism
    [
      new THREE.Vector3(-1.35, 0.18, 0.05),
      new THREE.Vector3(-0.78, 0.55, 0.25),
      new THREE.Vector3(-0.22, 0.16, 0.08),
    ],
    // Arrow 2: Formula prism -> ROI chart bars
    [
      new THREE.Vector3(0.22, 0.12, 0.08),
      new THREE.Vector3(0.66, 0.52, 0.22),
      new THREE.Vector3(1.12, 0.28, 0.05),
    ],
    // Arrow 3: Cross-device feedback arc (lower spline)
    [
      new THREE.Vector3(-1.15, -0.45, 0.1),
      new THREE.Vector3(0.0, -0.92, 0.35),
      new THREE.Vector3(1.25, -0.42, 0.1),
    ],
  ];

  const items = curveDefs.map((pts, idx) =>
    createCurveMesh(pts, idx === 2 ? 0.022 : 0.028, "#10b981", "#f59e0b")
  );
  for (const item of items) {
    group.add(item.mesh);
  }

  return {
    group,
    update(time: number, chapterProgress: number, colorAHex: string, colorBHex: string) {
      // Peak visibility near Ch 2 (Reactive Arrows) and Ch 5 (Desktop <-> Mobile Sync)
      const ch2Weight = Math.max(0, 1 - Math.abs(chapterProgress - 2.0) * 1.35);
      const ch5Weight = Math.max(0, 1 - Math.abs(chapterProgress - 5.0) * 1.35);
      const opacity = Math.min(0.95, Math.max(ch2Weight, ch5Weight * 0.85));

      group.visible = opacity > 0.02;
      if (!group.visible) return;

      for (let i = 0; i < items.length; i++) {
        const { material } = items[i]!;
        material.uniforms.uTime!.value = time + i * 0.45;
        material.uniforms.uOpacity!.value = opacity;
        material.uniforms.uColorA!.value.set(colorAHex);
        material.uniforms.uColorB!.value.set(colorBHex);
      }
    },
    dispose() {
      for (const item of items) {
        item.geometry.dispose();
        item.material.dispose();
      }
    },
  };
}
