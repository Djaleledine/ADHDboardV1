import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import {
  computeFormationCube,
  getPaletteForTheme,
  getWaveDelay,
  type FocusPreviewMode,
  type SuiteSubMode,
  type ThemeVariant,
} from "./formations";
import { createFlowArrowsRig, type FlowArrowsRig } from "./flowArrows3d";
import {
  createFpsWatchdog,
  getTierConfig,
  type FpsWatchdog,
  type QualityTier,
} from "./qualityTier";
import { advanceScrollVisual, staggeredMorphFactor } from "./scrollDamp";

export interface TesseractEngineOptions {
  canvas: HTMLCanvasElement;
  initialTier: QualityTier;
  onTierChange?: (tier: QualityTier) => void;
  onContextLost?: () => void;
  onReady?: () => void;
}



function detectDomTheme(): ThemeVariant {
  if (typeof document === "undefined") return "dark";
  const cls = document.documentElement.classList;
  if (cls.contains("light")) return "light";
  if (cls.contains("amoled")) return "amoled";
  return "dark";
}

function lerpNum(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Imperative Three.js 4D Tesseract + 64/48/27 Morphing Cube Engine.
 * Runs outside React state at 60-120 fps with <= 5 draw calls total.
 */
export class TesseractEngine {
  private readonly canvas: HTMLCanvasElement;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly stageGroup: THREE.Group;
  private readonly pmremGenerator: THREE.PMREMGenerator;
  private readonly envRT: THREE.WebGLRenderTarget;

  private readonly cubeGeo: RoundedBoxGeometry;
  private readonly cubeMat: THREE.MeshStandardMaterial | THREE.MeshPhysicalMaterial;
  private readonly cubeMesh: THREE.InstancedMesh;

  private readonly strutGeo: THREE.CylinderGeometry;
  private readonly strutMat: THREE.MeshStandardMaterial;
  private readonly strutMesh: THREE.InstancedMesh;

  private readonly vertexGeo: THREE.OctahedronGeometry;
  private readonly vertexMat: THREE.MeshStandardMaterial;
  private readonly vertexMesh: THREE.InstancedMesh;

  private readonly flowArrows: FlowArrowsRig;
  private readonly groundPlane: THREE.Mesh | null;
  private readonly groundGeo: THREE.CircleGeometry | null;
  private readonly groundMat: THREE.MeshBasicMaterial | null;

  private readonly keyLight: THREE.DirectionalLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly fillLight: THREE.HemisphereLight;

  private readonly dummy = new THREE.Object3D();
  private readonly tmpColorA = new THREE.Color();
  private readonly tmpColorB = new THREE.Color();
  private readonly tmpColorOut = new THREE.Color();
  private readonly tmpBgA = new THREE.Color();
  private readonly tmpBgB = new THREE.Color();

  private cubeCount: number;
  private waveDelays: number[];
  private tier: QualityTier;
  private watchdog: FpsWatchdog;
  private theme: ThemeVariant;
  private themeObserver: MutationObserver | null = null;

  private targetScroll = 0;
  private visualScroll = 0;
  private liveSeats = 50; // 50 -> 100 maps to seatsNorm 0..1
  private suiteMode: SuiteSubMode = "gantt";
  private focusMode: FocusPreviewMode = "corporate";
  private paused = false;
  private reducedMotion = false;
  private disposed = false;

  private pointerX = 0;
  private pointerY = 0;
  private smoothPtrX = 0;
  private smoothPtrY = 0;
  private isFinePointer = false;

  private width = 1280;
  private height = 800;
  private rafId: number | null = null;
  private lastTimestamp = 0;
  private elapsedTime = 0;

  private readonly onTierChange?: (tier: QualityTier) => void;
  private readonly onContextLost?: () => void;

  constructor(opts: TesseractEngineOptions) {
    this.canvas = opts.canvas;
    this.tier = opts.initialTier === 0 ? 1 : opts.initialTier;
    this.onTierChange = opts.onTierChange;
    this.onContextLost = opts.onContextLost;
    this.watchdog = createFpsWatchdog(this.tier);
    this.theme = detectDomTheme();

    const tierCfg = getTierConfig(this.tier);
    this.cubeCount = tierCfg.cubeCount;
    this.waveDelays = Array.from({ length: this.cubeCount }, (_, i) =>
      getWaveDelay(i, this.cubeCount)
    );

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: this.tier >= 2,
      alpha: true,
      powerPreference: this.tier >= 3 ? "high-performance" : "default",
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = this.theme === "light" ? 1.05 : 1.15;

    this.scene = new THREE.Scene();

    // Procedural studio lighting via RoomEnvironment (zero external HDRI fetches!)
    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRT = this.pmremGenerator.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRT.texture;
    roomEnv.dispose();

    this.camera = new THREE.PerspectiveCamera(42, 16 / 9, 0.1, 45);
    this.camera.position.set(0, 0.15, 7.2);

    this.stageGroup = new THREE.Group();
    this.scene.add(this.stageGroup);

    // 3-point studio lighting
    this.fillLight = new THREE.HemisphereLight(
      this.theme === "light" ? 0xf8fafc : 0xe0f2fe,
      this.theme === "light" ? 0x94a3b8 : 0x0f172a,
      this.theme === "light" ? 1.15 : 0.85
    );
    this.scene.add(this.fillLight);

    this.keyLight = new THREE.DirectionalLight(0xffffff, this.theme === "light" ? 2.1 : 1.85);
    this.keyLight.position.set(4.5, 6, 5.5);
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0x38bdf8, this.theme === "light" ? 0.9 : 1.65);
    this.rimLight.position.set(-5.5, 2.5, -4);
    this.scene.add(this.rimLight);

    // 1. Morphing Cube Lattice (single InstancedMesh draw call)
    this.cubeGeo = new RoundedBoxGeometry(1, 1, 1, this.tier >= 2 ? 3 : 2, 0.14);
    if (tierCfg.usePhysicalMaterial) {
      this.cubeMat = new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        metalness: 0.18,
        roughness: 0.24,
        clearcoat: 0.55,
        clearcoatRoughness: 0.22,
        envMapIntensity: 1.1,
      });
    } else {
      this.cubeMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        metalness: 0.2,
        roughness: 0.28,
        envMapIntensity: 0.95,
      });
    }
    this.cubeMesh = new THREE.InstancedMesh(this.cubeGeo, this.cubeMat, this.cubeCount);
    this.cubeMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.stageGroup.add(this.cubeMesh);

    // 2. 4D Tesseract Struts (32 chamfered rods = 1 draw call)
    this.strutGeo = new THREE.CylinderGeometry(0.024, 0.024, 1, this.tier >= 2 ? 10 : 6, 1);
    this.strutMat = new THREE.MeshStandardMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.35,
      metalness: 0.35,
      roughness: 0.22,
      transparent: true,
      opacity: 0.85,
    });
    this.strutMesh = new THREE.InstancedMesh(this.strutGeo, this.strutMat, 32);
    this.strutMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.stageGroup.add(this.strutMesh);

    // 3. 4D Tesseract Vertices (16 faceted nodes = 1 draw call)
    this.vertexGeo = new THREE.OctahedronGeometry(0.072, 0);
    this.vertexMat = new THREE.MeshStandardMaterial({
      color: 0xe0f2fe,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.55,
      metalness: 0.45,
      roughness: 0.16,
    });
    this.vertexMesh = new THREE.InstancedMesh(this.vertexGeo, this.vertexMat, 16);
    this.vertexMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.stageGroup.add(this.vertexMesh);

    // 4. 3D Bézier flow arrows (Ch 2 & Ch 5)
    this.flowArrows = createFlowArrowsRig();
    this.stageGroup.add(this.flowArrows.group);

    // 5. Soft radial contact shadow plane (desktop/tablet tiers)
    if (tierCfg.showGroundPlane) {
      this.groundGeo = new THREE.CircleGeometry(2.8, 48);
      this.groundMat = new THREE.MeshBasicMaterial({
        color: this.theme === "light" ? 0x0f172a : 0x000000,
        transparent: true,
        opacity: this.theme === "light" ? 0.08 : 0.26,
        depthWrite: false,
      });
      this.groundPlane = new THREE.Mesh(this.groundGeo, this.groundMat);
      this.groundPlane.rotation.x = -Math.PI / 2;
      this.groundPlane.position.y = -2.1;
      this.stageGroup.add(this.groundPlane);
    } else {
      this.groundGeo = null;
      this.groundMat = null;
      this.groundPlane = null;
    }

    // Event bindings
    this.handleContextLost = this.handleContextLost.bind(this);
    this.handlePointerMove = this.handlePointerMove.bind(this);
    this.handleVisibilityChange = this.handleVisibilityChange.bind(this);
    this.tick = this.tick.bind(this);

    this.canvas.addEventListener("webglcontextlost", this.handleContextLost, false);

    if (typeof window !== "undefined") {
      this.isFinePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
      this.reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (this.isFinePointer) {
        window.addEventListener("pointermove", this.handlePointerMove, { passive: true });
      }
      document.addEventListener("visibilitychange", this.handleVisibilityChange);

      this.themeObserver = new MutationObserver(() => {
        this.syncThemeFromDom();
      });
      this.themeObserver.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["class"],
      });
    }

    this.resize(window.innerWidth || 1280, window.innerHeight || 800);
    this.renderFrame(0.016);
    this.startLoop();
    opts.onReady?.();
  }

  private handleContextLost(e: Event) {
    e.preventDefault();
    this.stopLoop();
    this.onContextLost?.();
  }

  private handlePointerMove(e: PointerEvent) {
    if (!this.isFinePointer || this.paused) return;
    this.pointerX = (e.clientX / Math.max(1, this.width)) * 2 - 1;
    this.pointerY = (e.clientY / Math.max(1, this.height)) * 2 - 1;
  }

  private handleVisibilityChange() {
    if (document.hidden) {
      this.stopLoop();
    } else if (!this.disposed) {
      this.lastTimestamp = performance.now();
      this.startLoop();
    }
  }

  public setScrollTarget(progress: number) {
    this.targetScroll = Math.max(0, Math.min(6, progress));
    if (this.reducedMotion || this.paused) {
      this.visualScroll = this.targetScroll;
      this.renderFrame(0);
    }
  }

  public setLiveSeatsValue(seats: number) {
    this.liveSeats = Math.max(50, Math.min(100, seats));
    if (this.paused || this.reducedMotion) this.renderFrame(0);
  }

  public setSuiteSubMode(mode: SuiteSubMode) {
    this.suiteMode = mode;
    if (this.paused || this.reducedMotion) this.renderFrame(0);
  }

  public setFocusModePreview(mode: FocusPreviewMode) {
    this.focusMode = mode;
    if (this.paused || this.reducedMotion) this.renderFrame(0);
  }

  public setPaused(paused: boolean) {
    this.paused = paused;
    if (paused) {
      this.renderFrame(0);
      this.stopLoop();
    } else if (!this.disposed) {
      this.lastTimestamp = performance.now();
      this.startLoop();
    }
  }

  public syncThemeFromDom() {
    const nextTheme = detectDomTheme();
    if (nextTheme === this.theme) return;
    this.theme = nextTheme;
    const isLight = nextTheme === "light";
    this.renderer.toneMappingExposure = isLight ? 1.05 : 1.15;
    this.fillLight.color.setHex(isLight ? 0xf8fafc : 0xe0f2fe);
    this.fillLight.groundColor.setHex(isLight ? 0x94a3b8 : 0x0f172a);
    this.fillLight.intensity = isLight ? 1.15 : 0.85;
    this.keyLight.intensity = isLight ? 2.1 : 1.85;
    this.rimLight.intensity = isLight ? 0.9 : 1.65;
    if (this.groundMat) {
      this.groundMat.color.setHex(isLight ? 0x0f172a : 0x000000);
      this.groundMat.opacity = isLight ? 0.08 : 0.26;
    }
    this.renderFrame(0);
  }

  public resize(width: number, height: number) {
    if (this.disposed) return;
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);

    const cfg = getTierConfig(this.tier);
    const dpr = Math.min(window.devicePixelRatio || 1, cfg.dprCap);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(this.width, this.height, false);

    this.camera.aspect = this.width / this.height;
    // Mobile portrait: widen FOV & lift cube into the upper 38svh theater zone
    if (this.width < 768) {
      this.camera.fov = 52;
      this.camera.position.set(0, 0.2, 8.2);
    } else if (this.width < 1024) {
      this.camera.fov = 45;
      this.camera.position.set(0, 0.15, 7.6);
    } else {
      this.camera.fov = 42;
      this.camera.position.set(0, 0.15, 7.1);
    }
    this.camera.updateProjectionMatrix();
  }

  private startLoop() {
    if (this.rafId !== null || this.disposed) return;
    this.lastTimestamp = performance.now();
    this.rafId = window.requestAnimationFrame(this.tick);
  }

  private stopLoop() {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private tick(now: number) {
    if (this.disposed || this.paused) {
      this.rafId = null;
      return;
    }

    const rawDtMs = now - this.lastTimestamp;
    this.lastTimestamp = now;
    const dt = Math.min(rawDtMs / 1000, 0.05);

    // FPS watchdog steps down tier automatically if needed during scroll
    if (Math.abs(this.targetScroll - this.visualScroll) > 0.02) {
      const nextTier = this.watchdog.recordFrame(rawDtMs);
      if (nextTier !== null && nextTier < this.tier) {
        this.tier = nextTier;
        this.onTierChange?.(nextTier);
        if (nextTier === 0) {
          this.stopLoop();
          this.onContextLost?.();
          return;
        }
        const cfg = getTierConfig(nextTier);
        this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, cfg.dprCap));
      }
    }

    this.elapsedTime += this.reducedMotion ? 0 : dt;
    this.visualScroll = advanceScrollVisual(
      this.visualScroll,
      this.targetScroll,
      dt,
      this.reducedMotion
    );

    this.renderFrame(dt);
    this.rafId = window.requestAnimationFrame(this.tick);
  }

  private renderFrame(_dt: number) {
    const p = this.visualScroll;
    const chA = Math.min(6, Math.floor(p));
    const chB = Math.min(6, chA + 1);
    const frac = p - chA;

    const palA = getPaletteForTheme(this.theme, chA);
    const palB = getPaletteForTheme(this.theme, chB);

    // Smooth pointer parallax on desktop fine-pointer devices only
    const ptrDamp = this.reducedMotion ? 1 : 0.06;
    this.smoothPtrX += (this.pointerX - this.smoothPtrX) * ptrDamp;
    this.smoothPtrY += (this.pointerY - this.smoothPtrY) * ptrDamp;

    // Position the stage group responsively per viewport class
    const transBurst = Math.sin(frac * Math.PI); // 0 at chapter center, 1 mid-morph
    if (this.width < 768) {
      // Mobile: crisp unobstructed top 42svh showcase zone
      this.stageGroup.position.set(0, 1.42, 0.2);
      this.stageGroup.scale.setScalar(0.76 - transBurst * 0.08);
    } else if (this.width < 1024) {
      this.stageGroup.position.set(1.05, 0.05, -0.1);
      this.stageGroup.scale.setScalar(0.92 - transBurst * 0.08);
    } else {
      // Desktop: bold right-side sculpture so left copy stays crisp
      const haloShift = chA >= 5 ? lerpNum(0, -1.25, Math.max(0, p - 5)) : 0;
      this.stageGroup.position.set(1.85 + haloShift, 0.04, 0.2);
      this.stageGroup.scale.setScalar((chA >= 6 ? 1.12 : 1.06) - transBurst * 0.09);
    }

    // Dynamic sculptural orbit & isometric hero angle across chapters
    const chapterYaw = p * 0.72 + this.smoothPtrX * 0.22 + (this.reducedMotion ? 0 : Math.sin(this.elapsedTime * 0.35) * 0.08);
    const chapterPitch = 0.28 + Math.sin(p * 1.15) * 0.14 + this.smoothPtrY * 0.1;
    this.stageGroup.rotation.set(chapterPitch, chapterYaw, 0);

    // Subtle zoom/dezoom camera rhythm as you morph between chapters
    const baseZ = this.width < 768 ? 7.6 : this.width < 1024 ? 7.2 : 6.7;
    this.camera.position.z = baseZ + transBurst * 0.95;

    // Background subtly tinted toward chapter accent while staying strictly theme-faithful
    this.tmpBgA.set(palA.bgHex);
    this.tmpBgB.set(palB.bgHex);
    this.tmpBgA.lerp(this.tmpBgB, frac);
    this.rimLight.color.set(palA.secondary).lerp(this.tmpColorB.set(palB.secondary), frac);

    const ctx = {
      seatsNorm: (this.liveSeats - 50) / 50,
      suiteMode: this.suiteMode,
      focusMode: this.focusMode,
      time: this.reducedMotion ? 0 : this.elapsedTime,
    };

    // 1. Update morphing cube InstancedMesh with tactile shatter/swirl burst between chapters
    for (let i = 0; i < this.cubeCount; i++) {
      const t = staggeredMorphFactor(frac, this.waveDelays[i]!);
      const a = computeFormationCube(chA, i, this.cubeCount, this.theme, ctx);
      const b = computeFormationCube(chB, i, this.cubeCount, this.theme, ctx);

      // Per-cube radial swirl arc peak at mid-transition so shapes visibly morph & reassemble
      const localBurst = this.reducedMotion ? 0 : Math.sin(t * Math.PI);
      const angle = (i / Math.max(1, this.cubeCount)) * Math.PI * 2;
      const spread = localBurst * 0.58;
      const bx = Math.cos(angle + t * 1.4) * spread;
      const by = Math.sin(angle * 1.7 + t) * spread * 0.55;
      const bz = Math.sin(angle - t * 1.2) * spread;

      this.dummy.position.set(
        lerpNum(a.px, b.px, t) + bx,
        lerpNum(a.py, b.py, t) + by,
        lerpNum(a.pz, b.pz, t) + bz
      );
      this.dummy.rotation.set(
        lerpNum(a.rx, b.rx, t) + localBurst * 0.85,
        lerpNum(a.ry, b.ry, t) + localBurst * 1.1,
        lerpNum(a.rz, b.rz, t)
      );
      this.dummy.scale.set(
        lerpNum(a.sx, b.sx, t),
        lerpNum(a.sy, b.sy, t),
        lerpNum(a.sz, b.sz, t)
      );
      this.dummy.updateMatrix();
      this.cubeMesh.setMatrixAt(i, this.dummy.matrix);

      this.tmpColorA.set(a.colorHex);
      this.tmpColorB.set(b.colorHex);
      this.tmpColorOut.copy(this.tmpColorA).lerp(this.tmpColorB, t);
      this.cubeMesh.setColorAt(i, this.tmpColorOut);
    }
    this.cubeMesh.instanceMatrix.needsUpdate = true;
    if (this.cubeMesh.instanceColor) this.cubeMesh.instanceColor.needsUpdate = true;

    // 2. Keep background 4D wireframe hidden so the sculptural morphing cubes own the stage
    this.strutMesh.visible = false;
    this.vertexMesh.visible = false;

    // 3. Update glowing 3D Bézier flow arrows (visible in Ch 2 & Ch 5)
    this.flowArrows.update(ctx.time, p, palA.arrowA, palA.arrowB);

    // 4. Subtle ground shadow plane alpha fades when unfolded
    if (this.groundPlane && this.groundMat) {
      this.groundPlane.position.y = p > 0.8 && p < 2.2 ? -1.45 : -2.1;
    }

    this.renderer.render(this.scene, this.camera);
  }

  public dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.stopLoop();

    this.canvas.removeEventListener("webglcontextlost", this.handleContextLost);
    if (typeof window !== "undefined") {
      window.removeEventListener("pointermove", this.handlePointerMove);
      document.removeEventListener("visibilitychange", this.handleVisibilityChange);
    }
    this.themeObserver?.disconnect();

    this.cubeGeo.dispose();
    this.cubeMat.dispose();
    this.strutGeo.dispose();
    this.strutMat.dispose();
    this.vertexGeo.dispose();
    this.vertexMat.dispose();
    this.flowArrows.dispose();
    this.groundGeo?.dispose();
    this.groundMat?.dispose();
    this.envRT.dispose();
    this.pmremGenerator.dispose();
    this.renderer.dispose();
  }
}
