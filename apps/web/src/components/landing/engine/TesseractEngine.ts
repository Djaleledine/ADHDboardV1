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
  /** Optional direct DOM scroll reader sampled every animation frame (zero React lag). */
  getScrollTarget?: () => number;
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
 * Imperative Three.js Morphing Micro-Cube Particle Engine.
 * Renders 240 / 168 / 120 glowing chamfered micro-cubes in 1 single InstancedMesh draw call.
 * Reads live scroll directly in rAF so mobile & desktop morphing never lags or drops frames.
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
  private readonly flowArrows: FlowArrowsRig;

  private readonly keyLight: THREE.DirectionalLight;
  private readonly rimLight: THREE.DirectionalLight;
  private readonly fillLight: THREE.HemisphereLight;

  private readonly dummy = new THREE.Object3D();
  private readonly tmpColorA = new THREE.Color();
  private readonly tmpColorB = new THREE.Color();
  private readonly tmpColorOut = new THREE.Color();

  private readonly cubeCount: number;
  private readonly waveDelays: number[];
  private tier: QualityTier;
  private readonly watchdog: FpsWatchdog;
  private theme: ThemeVariant;
  private themeObserver: MutationObserver | null = null;

  private targetScroll = 0;
  private visualScroll = 0;
  private liveSeats = 50;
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

  private readonly getScrollTarget?: () => number;
  private readonly onTierChange?: (tier: QualityTier) => void;
  private readonly onContextLost?: () => void;

  constructor(opts: TesseractEngineOptions) {
    this.canvas = opts.canvas;
    this.tier = opts.initialTier === 0 ? 1 : opts.initialTier;
    this.getScrollTarget = opts.getScrollTarget;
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
      antialias: true,
      alpha: true,
      powerPreference: this.tier >= 3 ? "high-performance" : "default",
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = this.theme === "light" ? 1.08 : 1.24;

    this.scene = new THREE.Scene();

    // Procedural studio lighting via RoomEnvironment (zero external HDRI fetches!)
    this.pmremGenerator = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envRT = this.pmremGenerator.fromScene(roomEnv, 0.04);
    this.scene.environment = this.envRT.texture;
    roomEnv.dispose();

    this.camera = new THREE.PerspectiveCamera(44, 16 / 9, 0.1, 45);
    this.camera.position.set(0, 0.15, 6.8);

    this.stageGroup = new THREE.Group();
    this.scene.add(this.stageGroup);

    this.fillLight = new THREE.HemisphereLight(
      this.theme === "light" ? 0xf8fafc : 0xe0f2fe,
      this.theme === "light" ? 0x94a3b8 : 0x0f172a,
      this.theme === "light" ? 1.25 : 1.0
    );
    this.scene.add(this.fillLight);

    this.keyLight = new THREE.DirectionalLight(0xffffff, this.theme === "light" ? 2.2 : 2.1);
    this.keyLight.position.set(4.5, 6, 5.5);
    this.scene.add(this.keyLight);

    this.rimLight = new THREE.DirectionalLight(0x38bdf8, this.theme === "light" ? 1.0 : 1.9);
    this.rimLight.position.set(-5.5, 2.5, -4);
    this.scene.add(this.rimLight);

    // Single InstancedMesh of sleek beveled micro-cubes (particle feel + crisp 3D facets)
    this.cubeGeo = new RoundedBoxGeometry(1, 1, 1, 2, 0.22);
    if (tierCfg.usePhysicalMaterial) {
      this.cubeMat = new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        metalness: 0.22,
        roughness: 0.2,
        clearcoat: 0.65,
        clearcoatRoughness: 0.18,
        envMapIntensity: 1.25,
      });
    } else {
      this.cubeMat = new THREE.MeshStandardMaterial({
        color: 0xffffff,
        metalness: 0.24,
        roughness: 0.24,
        envMapIntensity: 1.15,
      });
    }
    this.cubeMesh = new THREE.InstancedMesh(this.cubeGeo, this.cubeMat, this.cubeCount);
    this.cubeMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.stageGroup.add(this.cubeMesh);

    // 3D Bézier flow arrows (visible cleanly in Ch 2 & Ch 5)
    this.flowArrows = createFlowArrowsRig();
    this.stageGroup.add(this.flowArrows.group);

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

    if (this.getScrollTarget) {
      this.targetScroll = Math.max(0, Math.min(6, this.getScrollTarget()));
      this.visualScroll = this.targetScroll;
    }

    this.resize(window.innerWidth || 1280, window.innerHeight || 800);
    this.renderFrame();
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
    } else if (!this.disposed && !this.paused) {
      this.lastTimestamp = performance.now();
      this.startLoop();
    }
  }

  public setScrollTarget(progress: number) {
    this.targetScroll = Math.max(0, Math.min(6, progress));
    if (this.reducedMotion || this.paused) {
      this.visualScroll = this.targetScroll;
      this.renderFrame();
    }
  }

  public setLiveSeatsValue(seats: number) {
    this.liveSeats = Math.max(50, Math.min(100, seats));
    if (this.paused || this.reducedMotion) this.renderFrame();
  }

  public setSuiteSubMode(mode: SuiteSubMode) {
    this.suiteMode = mode;
    if (this.paused || this.reducedMotion) this.renderFrame();
  }

  public setFocusModePreview(mode: FocusPreviewMode) {
    this.focusMode = mode;
    if (this.paused || this.reducedMotion) this.renderFrame();
  }

  public setPaused(paused: boolean) {
    this.paused = paused;
    if (paused) {
      this.renderFrame();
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
    this.renderer.toneMappingExposure = isLight ? 1.08 : 1.24;
    this.fillLight.color.setHex(isLight ? 0xf8fafc : 0xe0f2fe);
    this.fillLight.groundColor.setHex(isLight ? 0x94a3b8 : 0x0f172a);
    this.fillLight.intensity = isLight ? 1.25 : 1.0;
    this.keyLight.intensity = isLight ? 2.2 : 2.1;
    this.rimLight.intensity = isLight ? 1.0 : 1.9;
    this.renderFrame();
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
    if (this.width < 768) {
      this.camera.fov = 50;
      this.camera.position.set(0, 0.15, 7.2);
    } else if (this.width < 1024) {
      this.camera.fov = 45;
      this.camera.position.set(0, 0.15, 6.9);
    } else {
      this.camera.fov = 42;
      this.camera.position.set(0, 0.15, 6.6);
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

    // Sample true DOM scroll offset every frame (never depends on React re-renders!)
    if (this.getScrollTarget) {
      const live = this.getScrollTarget();
      if (Number.isFinite(live)) {
        this.targetScroll = Math.max(0, Math.min(6, live));
      }
    }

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

    this.renderFrame();
    this.rafId = window.requestAnimationFrame(this.tick);
  }

  private renderFrame() {
    const p = this.visualScroll;
    const chA = Math.min(6, Math.floor(p));
    const chB = Math.min(6, chA + 1);
    const frac = p - chA;

    const palA = getPaletteForTheme(this.theme, chA);
    const palB = getPaletteForTheme(this.theme, chB);

    const ptrDamp = this.reducedMotion ? 1 : 0.06;
    this.smoothPtrX += (this.pointerX - this.smoothPtrX) * ptrDamp;
    this.smoothPtrY += (this.pointerY - this.smoothPtrY) * ptrDamp;

    // Expressive mid-scroll particle dissolve / swirl peak
    const transBurst = Math.sin(frac * Math.PI);

    if (this.width < 768) {
      // Mobile: clear dedicated upper viewport particle theater (follows viewport everywhere!)
      this.stageGroup.position.set(0, 1.38, 0.1);
      this.stageGroup.scale.setScalar(0.84 - transBurst * 0.06);
    } else if (this.width < 1024) {
      this.stageGroup.position.set(1.0, 0.06, -0.05);
      this.stageGroup.scale.setScalar(0.96 - transBurst * 0.06);
    } else {
      const haloShift = chA >= 5 ? lerpNum(0, -1.2, Math.max(0, p - 5)) : 0;
      this.stageGroup.position.set(1.78 + haloShift, 0.04, 0.1);
      this.stageGroup.scale.setScalar((chA >= 6 ? 1.1 : 1.05) - transBurst * 0.07);
    }

    // Continuous sculptural orbit driven directly by scroll progress + subtle idle drift
    const yaw = p * 0.85 + this.smoothPtrX * 0.24 + (this.reducedMotion ? 0 : Math.sin(this.elapsedTime * 0.3) * 0.09);
    const pitch = 0.24 + Math.sin(p * 1.25) * 0.18 + this.smoothPtrY * 0.1;
    this.stageGroup.rotation.set(pitch, yaw, 0);

    // Subtle zoom/dezoom breathing as particles morph between chapters
    const baseZ = this.width < 768 ? 7.2 : this.width < 1024 ? 6.9 : 6.6;
    this.camera.position.z = baseZ + transBurst * 0.85;

    this.rimLight.color.set(palA.secondary).lerp(this.tmpColorB.set(palB.secondary), frac);

    const ctx = {
      seatsNorm: (this.liveSeats - 50) / 50,
      suiteMode: this.suiteMode,
      focusMode: this.focusMode,
      time: this.reducedMotion ? 0 : this.elapsedTime,
    };

    // Update all micro-cube particles with spiral wave swirl during morph
    for (let i = 0; i < this.cubeCount; i++) {
      const t = staggeredMorphFactor(frac, this.waveDelays[i]!);
      const a = computeFormationCube(chA, i, this.cubeCount, this.theme, ctx);
      const b = computeFormationCube(chB, i, this.cubeCount, this.theme, ctx);

      const localBurst = this.reducedMotion ? 0 : Math.sin(t * Math.PI);
      const angle = (i / Math.max(1, this.cubeCount)) * Math.PI * 6;
      const spread = localBurst * 0.72;
      const bx = Math.cos(angle + t * 2.1) * spread;
      const by = Math.sin(angle * 0.85 + t * 1.4) * spread * 0.58;
      const bz = Math.sin(angle - t * 1.8) * spread;

      const scaleSparkle = 1 + localBurst * 0.22;

      this.dummy.position.set(
        lerpNum(a.px, b.px, t) + bx,
        lerpNum(a.py, b.py, t) + by,
        lerpNum(a.pz, b.pz, t) + bz
      );
      this.dummy.rotation.set(
        lerpNum(a.rx, b.rx, t) + localBurst * 1.5,
        lerpNum(a.ry, b.ry, t) + localBurst * 1.8,
        lerpNum(a.rz, b.rz, t)
      );
      this.dummy.scale.set(
        lerpNum(a.sx, b.sx, t) * scaleSparkle,
        lerpNum(a.sy, b.sy, t) * scaleSparkle,
        lerpNum(a.sz, b.sz, t) * scaleSparkle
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

    this.flowArrows.update(ctx.time, p, palA.arrowA, palA.arrowB);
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
    this.flowArrows.dispose();
    this.envRT.dispose();
    this.pmremGenerator.dispose();
    this.renderer.dispose();
  }
}
