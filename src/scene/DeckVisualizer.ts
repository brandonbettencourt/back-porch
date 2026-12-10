import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import {
  type CameraPresetId,
  type CodeComplianceMetrics,
  DECK_CONSTANTS,
  type RailingConfig,
} from '../types';
import { computeDeckLayout, type DeckGeometryData } from '../geometry/deckLayout';
import { createMaterialLibrary, type MaterialLibrary } from './materials';
import { buildEnvironment } from './buildEnvironment';
import { buildRailingSystem, type RailingBuildResult } from './buildRailing';

export interface CameraPreset {
  id: CameraPresetId;
  label: string;
  position: THREE.Vector3;
  target: THREE.Vector3;
  fov: number;
}

interface CameraAnimation {
  startPos: THREE.Vector3;
  endPos: THREE.Vector3;
  startTarget: THREE.Vector3;
  endTarget: THREE.Vector3;
  startFov: number;
  endFov: number;
  startTime: number;
  duration: number;
}

export interface CornerWarningPinState {
  visible: boolean;
  x: number;
  y: number;
  overhang: number;
  zoomedIn: boolean;
}

export class DeckVisualizer {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private layout: DeckGeometryData;
  private materials: MaterialLibrary;
  private railingResult: RailingBuildResult | null = null;
  private cameraPresets: Record<CameraPresetId, CameraPreset>;
  private cameraAnim: CameraAnimation | null = null;
  private rafId = 0;
  private isLoopActive = false;
  private prevCamPos = new THREE.Vector3();
  private prevTarget = new THREE.Vector3();
  private cornerAnchors: Array<{ id: string; pos: THREE.Vector3; stairCorner: boolean }> = [];
  private activeHasContinuousStairs = false;
  private projectedPin = new THREE.Vector3();
  private cornerExposedOverhang = 0;
  private resizeObserver: ResizeObserver;
  private onMetricsChange?: (metrics: CodeComplianceMetrics) => void;
  private onPresetChange?: (preset: CameraPresetId | null) => void;
  private onCornerPinUpdate?: (pin: CornerWarningPinState) => void;

  constructor(
    container: HTMLElement,
    initialConfig: RailingConfig,
    callbacks?: {
      onMetricsChange?: (metrics: CodeComplianceMetrics) => void;
      onPresetChange?: (preset: CameraPresetId | null) => void;
      onCornerPinUpdate?: (pin: CornerWarningPinState) => void;
    }
  ) {
    this.container = container;
    this.onMetricsChange = callbacks?.onMetricsChange;
    this.onPresetChange = callbacks?.onPresetChange;
    this.onCornerPinUpdate = callbacks?.onCornerPinUpdate;

    // 1. Renderer setup with high-quality daylight tone mapping & on-demand PCF soft shadows
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.setSize(container.clientWidth, container.clientHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.04;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    container.appendChild(this.renderer.domElement);

    // 2. Scene, Sky Gradient Background & Distance Fog
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#dce9f5');
    this.scene.fog = new THREE.Fog('#dce9f5', 560, 1380);

    // Subtle procedural studio/sky reflection map for satin paint & oiled wood sheen
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = envTex;
    this.scene.environmentIntensity = 0.28;
    pmrem.dispose();

    // Soft outdoor sky dome gradient
    this.addSkyDome();

    // 3. Camera & Smooth Damped OrbitControls
    const aspect = Math.max(container.clientWidth, 1) / Math.max(container.clientHeight, 1);
    this.camera = new THREE.PerspectiveCamera(42, aspect, 1.0, 3200);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.09;
    this.controls.maxPolarAngle = Math.PI * 0.85; // Allow looking up underneath railings & miter joints (ground-clamped dynamically in tick)
    this.controls.minDistance = 10;
    this.controls.maxDistance = 720;

    // Cancel camera animation immediately when user grabs the viewport, and wake render loop
    this.controls.addEventListener('start', () => {
      if (this.cameraAnim) {
        this.cameraAnim = null;
      }
      this.onPresetChange?.(null);
      this.requestRender();
    });
    this.controls.addEventListener('change', () => {
      this.requestRender();
    });

    // 4. Realistic Outdoor Daylight Lighting
    this.setupLighting();

    // 5. Deck Layout, Procedural Materials & Static Environment
    this.layout = computeDeckLayout();
    this.materials = createMaterialLibrary();
    const staticEnv = buildEnvironment(this.layout, this.materials);
    this.scene.add(staticEnv);

    // 6. Camera Presets tuned to the exact 5-sided half-octagon & bay house coordinates
    const p1 = this.layout.postVertices[1];
    const p2 = this.layout.postVertices[2];
    const p3 = this.layout.postVertices[3];
    const p4 = this.layout.postVertices[4]; // Right side 135-degree horizontal corner vertex
    const deckY = DECK_CONSTANTS.DECK_Y; // 21.6"
    const railTopY = deckY + DECK_CONSTANTS.RAIL_HEIGHT; // 57.6"
    const half = DECK_CONSTANTS.POST_SIZE / 2;

    // Candidate 45-degree exposed post corners (prioritized by best unoccluded screen visibility)
    this.cornerAnchors = [
      { id: 'corner-4', pos: new THREE.Vector3(p4.x + half, railTopY + 0.4, p4.z + half), stairCorner: false },
      { id: 'corner-3', pos: new THREE.Vector3(p3.x - half, railTopY + 0.4, p3.z - half), stairCorner: true },
      { id: 'corner-1', pos: new THREE.Vector3(p1.x - half, railTopY + 0.4, p1.z + half), stairCorner: false },
      { id: 'corner-2', pos: new THREE.Vector3(p2.x + half, railTopY + 0.4, p2.z - half), stairCorner: true },
    ];

    this.cameraPresets = {
      yard: {
        id: 'yard',
        label: 'Yard Eye-Level View',
        position: new THREE.Vector3(114, 52, 274),
        target: new THREE.Vector3(0, 40, 64),
        fov: 42,
      },
      'on-deck': {
        id: 'on-deck',
        label: 'On-Deck Perspective',
        position: new THREE.Vector3(-34, deckY + 54, 60),
        target: new THREE.Vector3(44, deckY + 24, 96),
        fov: 46,
      },
      'corner-miter': {
        id: 'corner-miter',
        label: 'Close-Up: Octagonal Corner Miter & Post Joint',
        position: new THREE.Vector3(p4.x + 34, railTopY + 13, p4.z + 18),
        target: new THREE.Vector3(p4.x, railTopY - 2, p4.z),
        fov: 36,
      },
      plan: {
        id: 'plan',
        label: 'Top-Down Plan View',
        position: new THREE.Vector3(0, 490, 58),
        target: new THREE.Vector3(0, deckY, 56),
        fov: 25,
      },
    };

    // Start in Yard Eye-Level View immediately (no initial animation delay)
    const initialPreset = this.cameraPresets.yard;
    this.camera.position.copy(initialPreset.position);
    this.camera.fov = initialPreset.fov;
    this.camera.updateProjectionMatrix();
    this.controls.target.copy(initialPreset.target);
    this.controls.update();

    // 7. Build Initial Railing Assembly (triggers shadow map bake + first render)
    this.updateConfig(initialConfig);

    // 8. Responsive Resize Handling
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);
  }

  private addSkyDome(): void {
    const skyGeo = new THREE.SphereGeometry(1500, 32, 20);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color('#7db0e3') },
        horizonColor: { value: new THREE.Color('#e4eff8') },
        groundColor: { value: new THREE.Color('#c8d5c2') },
      },
      vertexShader: `
        varying vec3 vWorldPosition;
        void main() {
          vec4 worldPosition = modelMatrix * vec4(position, 1.0);
          vWorldPosition = worldPosition.xyz;
          gl_Position = projectionMatrix * viewMatrix * worldPosition;
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 horizonColor;
        uniform vec3 groundColor;
        varying vec3 vWorldPosition;
        void main() {
          float h = normalize(vWorldPosition).y;
          vec3 col = h >= 0.0
            ? mix(horizonColor, topColor, pow(clamp(h, 0.0, 1.0), 0.55))
            : mix(horizonColor, groundColor, clamp(-h * 4.0, 0.0, 1.0));
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const sky = new THREE.Mesh(skyGeo, skyMat);
    this.scene.add(sky);
  }

  private setupLighting(): void {
    // Sky + lawn bounce hemisphere light
    const hemi = new THREE.HemisphereLight('#d6e8ff', '#5e7346', 0.92);
    hemi.position.set(0, 300, 0);
    this.scene.add(hemi);

    // Primary warm afternoon sunlight with crisp soft shadows (baked on config changes)
    const sun = new THREE.DirectionalLight('#fff4e0', 2.25);
    sun.position.set(175, 255, 225);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 2048;
    sun.shadow.mapSize.height = 2048;
    sun.shadow.camera.near = 60;
    sun.shadow.camera.far = 750;
    const d = 195;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.00045;
    sun.shadow.normalBias = 0.03;
    this.scene.add(sun);

    // Opposite cool sky fill so drip kerfs, miter undersides & shaded urn curves read cleanly
    const fill = new THREE.DirectionalLight('#d4e5ff', 0.55);
    fill.position.set(-190, 130, 120);
    this.scene.add(fill);

    // Subtle warm ground bounce fill from below for inspecting underside drip kerfs
    const bounce = new THREE.DirectionalLight('#dfe6c8', 0.24);
    bounce.position.set(40, -60, 160);
    this.scene.add(bounce);
  }

  public updateConfig(config: RailingConfig): void {
    // Keep painted porch skirting slats & stair skirt matched to the active white railing finish
    // (staying Monterey White HC-27 when previewing natural oiled Sapele wood railings)
    const skirtColor =
      config.finish === 'crisp-white' ? '#f6f5f1' : '#e9e5d0';
    this.materials.sapeleSkirt.color.set(skirtColor);

    if (this.railingResult) {
      this.scene.remove(this.railingResult.group);
      this.railingResult.dispose();
      this.railingResult = null;
    }

    const result = buildRailingSystem(this.layout, config, this.materials);
    this.railingResult = result;
    this.cornerExposedOverhang = result.metrics.cornerExposedOverhang;
    this.activeHasContinuousStairs =
      config.railingStyle === 'continuous-cap' &&
      config.stairNewelTreatment === 'continuous-return';
    this.scene.add(result.group);
    this.renderer.shadowMap.needsUpdate = true;
    this.onMetricsChange?.(result.metrics);
    this.requestRender();
  }

  public goToPreset(presetId: CameraPresetId, durationMs = 560): void {
    const preset = this.cameraPresets[presetId];
    if (!preset) return;

    this.cameraAnim = {
      startPos: this.camera.position.clone(),
      endPos: preset.position.clone(),
      startTarget: this.controls.target.clone(),
      endTarget: preset.target.clone(),
      startFov: this.camera.fov,
      endFov: preset.fov,
      startTime: performance.now(),
      duration: durationMs,
    };
    this.onPresetChange?.(presetId);
    this.requestRender();
  }

  private handleResize(): void {
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.requestRender();
  }

  private requestRender(): void {
    if (!this.isLoopActive) {
      this.isLoopActive = true;
      this.rafId = requestAnimationFrame(this.tick);
    }
  }

  private updateCornerPinProjection(): void {
    if (!this.onCornerPinUpdate) return;
    if (this.cornerExposedOverhang <= 0) {
      this.onCornerPinUpdate({ visible: false, x: 0, y: 0, overhang: 0, zoomedIn: false });
      return;
    }

    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    const panelEl = document.getElementById('config-panel');
    const panelExpanded = panelEl ? !panelEl.classList.contains('is-collapsed') : true;
    const rightPanelLeft = panelExpanded && width > 780 ? width - 360 : width - 16;
    const leftHudRight = width > 780 ? 370 : 16;

    // Evaluate all currently exposed corners and pick the best unoccluded one in the open viewport
    let chosen: { x: number; y: number; dist: number; clear: boolean; score: number } | null = null;

    for (const anchor of this.cornerAnchors) {
      if (anchor.stairCorner && !this.activeHasContinuousStairs) continue;

      this.projectedPin.copy(anchor.pos).project(this.camera);
      if (this.projectedPin.z < -1 || this.projectedPin.z > 1) continue;

      const sx = (this.projectedPin.x * 0.5 + 0.5) * width;
      const sy = (-this.projectedPin.y * 0.5 + 0.5) * height;
      if (sx < 24 || sx > width - 24 || sy < 60 || sy > height - 70) continue;

      const dist = this.camera.position.distanceTo(anchor.pos);
      const pinHalfW = 128;
      const clearRight = sx + pinHalfW <= rightPanelLeft;
      const clearLeft = sy > 485 || sx - pinHalfW >= leftHudRight;
      const clear = clearRight && clearLeft;

      // Strongly prefer fully unoccluded corners; among those prefer closest to camera (e.g. P4 when zoomed in, P3 in Yard view)
      const inOpenBand = sx >= leftHudRight && sx <= rightPanelLeft;
      const score = (clear ? 10000 : inOpenBand ? 5000 : 0) - dist;

      if (!chosen || score > chosen.score) {
        chosen = { x: sx, y: sy, dist, clear, score };
      }
    }

    if (!chosen) {
      this.onCornerPinUpdate({ visible: false, x: 0, y: 0, overhang: 0, zoomedIn: false });
      return;
    }

    // Ensure the pin never slides behind the right configurator panel even on narrow viewports
    const safeX = Math.min(chosen.x, Math.max(150, rightPanelLeft - 132));

    this.onCornerPinUpdate({
      visible: true,
      x: safeX,
      y: chosen.y,
      overhang: this.cornerExposedOverhang,
      zoomedIn: chosen.dist < 58,
    });
  }

  private tick = (): void => {
    this.isLoopActive = false;

    let keepGoing = false;

    if (this.cameraAnim) {
      const now = performance.now();
      const rawT = Math.min(1, (now - this.cameraAnim.startTime) / this.cameraAnim.duration);
      const t = rawT < 0.5 ? 4 * rawT * rawT * rawT : 1 - Math.pow(-2 * rawT + 2, 3) / 2;

      this.camera.position.lerpVectors(this.cameraAnim.startPos, this.cameraAnim.endPos, t);
      this.controls.target.lerpVectors(
        this.cameraAnim.startTarget,
        this.cameraAnim.endTarget,
        t
      );
      this.camera.fov = THREE.MathUtils.lerp(this.cameraAnim.startFov, this.cameraAnim.endFov, t);
      this.camera.updateProjectionMatrix();

      if (rawT >= 1) {
        this.cameraAnim = null;
      } else {
        keepGoing = true;
      }
    }

    // Dynamically allow looking up underneath railings/joints while keeping camera cleanly above the lawn (y >= 3.5")
    const orbitDist = Math.max(this.camera.position.distanceTo(this.controls.target), 1);
    const minCamY = 3.5;
    const cosPhiMin = THREE.MathUtils.clamp(
      (minCamY - this.controls.target.y) / orbitDist,
      -0.95,
      0.99
    );
    this.controls.maxPolarAngle = Math.min(Math.PI * 0.85, Math.acos(cosPhiMin));

    this.prevCamPos.copy(this.camera.position);
    this.prevTarget.copy(this.controls.target);
    this.controls.update();

    const camDelta =
      this.prevCamPos.distanceToSquared(this.camera.position) +
      this.prevTarget.distanceToSquared(this.controls.target);
    if (camDelta > 1e-5) {
      keepGoing = true;
    }

    this.renderer.render(this.scene, this.camera);
    this.updateCornerPinProjection();

    if (keepGoing) {
      this.requestRender();
    }
  };

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    this.isLoopActive = false;
    this.resizeObserver.disconnect();
    this.controls.dispose();
    if (this.railingResult) {
      this.railingResult.dispose();
    }
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}
