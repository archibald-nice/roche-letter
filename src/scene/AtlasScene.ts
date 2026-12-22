import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Euler,
  FrontSide,
  Group,
  HalfFloatType,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  PerspectiveCamera,
  PlaneGeometry,
  Points,
  Quaternion,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
} from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import type { ContentLanguageMode, GeoReference, Layout, NewsEvent, SceneOptions, SceneState, ThemeId } from '../domain';
import { themes } from '../domain';
import { eventTitle, messages, placeLabel, providerLabel, themeLabel } from '../i18n';
import type { Locale } from '../i18n';
import { decodeLandPoints } from '../geoCodec';
import {
  buildDust,
  buildLand,
  buildOrbit,
  buildPolarAxis,
  buildStars,
  clusterScaleForAspect,
  distributeOrbitAngles,
  disposeNode,
  eventSeed,
  globalOrbitPoint,
  latLonToVector,
  POLAR_AXIS_BASE_HALF_LENGTH,
  POLAR_AXIS_LOCKED_HALF_LENGTH,
  THEME_CLUSTERS,
  THEME_EXTENT_X,
  THEME_EXTENT_Y,
  THEME_LABEL_Y,
  THEME_ORDER,
  themeAnchor,
} from './geometry';
import type { DustBuild, LandBuild, LandMaterialUniforms, OrbitBuild, PolarAxisBuild, StarBuild } from './geometry';
import {
  atmosphereFragmentShader,
  atmosphereVertexShader,
  backgroundFragmentShader,
  backgroundVertexShader,
  eventFragmentShader,
  eventVertexShader,
  finishFragmentShader,
  finishVertexShader,
  sphereFragmentShader,
  sphereVertexShader,
  spireFragmentShader,
  spireVertexShader,
} from './shaders';
import {
  DEFAULT_GLOBE_PITCH,
  DEFAULT_GLOBE_YAW,
  applyDragToOrientation,
  clampGlobePitch,
  extractOrientationFromQuaternion,
  orientationForUnitVector,
  wrapAngle,
} from './globeOrientation';
import { buildRegionOutline, disposeRegionOutline } from './regionOutline';
import type { RegionOutline } from './regionOutline';
import type { AnchorRegion } from '../regions';
import { effectivePixelRatio, InteractionFrameBudget, SceneFrameBudget } from './renderBudget';
import landPointData from '../../assets/land-points.json';

const LAND_POINTS = decodeLandPoints(landPointData);
const FOV = 34;
const TAN_HALF = Math.tan((FOV * Math.PI) / 360);
const GLOBE_RADIUS = 1;
const EVENT_RADIUS = 1.006;
const INITIAL_GLOBE_SCALE = 0.6;
const MIN_ZOOM = 0.43;
const MAX_ZOOM = 1.56;
const FOCUS_DISTANCE_SCALE = 0.86;
const DRAG_RADIANS_PER_PIXEL = 0.0042;
const FLING_FRESH_MS = 20;
const FLING_STALE_MS = 80;
const INERTIA_DECAY = 2.8;
const VELOCITY_STOP_EPSILON = 0.002;
const AMBIENT_FRAME_MS = 1000 / 30;
const AMBIENT_FRAME_TOLERANCE_MS = 4;
const AUTO_ROTATE_DELAY_MS = 500;
const AUTO_ROTATE_RAMP_MS = 600;
const AUTO_ROTATE_RAD_PER_SEC = 0.036;
const MORPH_RATE = 2.25;
const MAX_ORBIT_NODES = 14;
const AXIAL_TILT_Z = -0.32;
const Z_AXIS = new Vector3(0, 0, 1);
const MOBILE_COMPOSITION: CameraComposition = { cx: 0.5, cy: 0.44, focusX: 0.5, focusY: 0.44 };
const LANDSCAPE_COMPOSITION: CameraComposition = { cx: 0.5, cy: 0.49, focusX: 0.46, focusY: 0.49 };
const NARROW_COMPOSITION: CameraComposition = { cx: 0.605, cy: 0.5, focusX: 0.59, focusY: 0.47 };
const DESKTOP_COMPOSITION: CameraComposition = { cx: 0.575, cy: 0.5, focusX: 0.555, focusY: 0.47 };

type MarkerRelation = GeoReference['relation'] | 'global';

interface MarkerAccumulator {
  key: string;
  label: string;
  relation: MarkerRelation;
  precision: GeoReference['precision'] | 'global';
  theme: ThemeId;
  eventIds: string[];
  latestTime: number;
  latestEvent: NewsEvent;
  lat: number;
  lon: number;
  global: boolean;
  globalSourceId?: string;
}

interface MarkerRecord {
  key: string;
  label: string;
  relation: MarkerRelation;
  theme: ThemeId;
  color: string;
  eventIds: string[];
  latestEvent: NewsEvent;
  isGlobal: boolean;
  globalSourceId?: string;
  seed: number;
  baseX: number;
  baseY: number;
  baseZ: number;
  themeX: number;
  themeY: number;
  themeZ: number;
  button: HTMLButtonElement;
  labelElement: HTMLSpanElement;
  countElement: HTMLSpanElement;
  labelWidth: number;
  labelDefault: boolean;
  hover: boolean;
  focused: boolean;
  visible: boolean;
  displayed: boolean;
  screenX: number;
  screenY: number;
  lastOpacity: string;
  lastFlipped: boolean;
  lastTransform: string;
  lastAim: string;
}

interface ThemeLabelRecord {
  theme: ThemeId;
  element: HTMLDivElement;
  x: number;
  y: number;
  visible: boolean;
}

interface PointerRecord {
  id: number;
  x: number;
  y: number;
}

interface CameraComposition {
  cx: number;
  cy: number;
  focusX: number;
  focusY: number;
}

const tmpVector = new Vector3();
const tmpVectorB = new Vector3();
const tmpVectorC = new Vector3();
const tmpColor = new Color();
const tmpQuat = new Quaternion();
const tmpMatrix = new Matrix4();
const UP_AXIS = new Vector3(0, 1, 0);
const X_AXIS = new Vector3(1, 0, 0);

function clamp(value: number, min: number, max: number): number {
  return value < min ? min : value > max ? max : value;
}

function smoothstep(min: number, max: number, value: number): number {
  const t = clamp((value - min) / (max - min), 0, 1);
  return t * t * (3 - 2 * t);
}

function estimateLabelWidth(text: string): number {
  let units = 0;
  for (let i = 0; i < text.length; i++) {
    units += text.charCodeAt(i) > 255 ? 11.5 : 6.2;
  }
  return Math.min(150, Math.ceil(units));
}

export class AtlasScene {
  private readonly canvas: HTMLCanvasElement;
  private readonly overlay: HTMLDivElement;
  private readonly onPick: SceneOptions['onPick'];
  private readonly onReady: SceneOptions['onReady'];
  private readonly onError: SceneOptions['onError'];
  private readonly onZoomChange?: SceneOptions['onZoomChange'];
  private readonly onViewReset?: SceneOptions['onViewReset'];
  private readonly onSlowInteraction?: SceneOptions['onSlowInteraction'];
  private readonly onMarkerHover?: SceneOptions['onMarkerHover'];
  private readonly onMarkerHoverPosition?: SceneOptions['onMarkerHoverPosition'];

  private readonly renderer!: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(FOV, 1, 0.1, 100);
  private readonly globeGroup = new Group();
  private readonly axialTiltGroup = new Group();
  private readonly axialTiltQuat = new Quaternion();
  private readonly earthCore = new Group();
  private readonly markerRoot = document.createElement('div');
  private readonly labelRoot = document.createElement('div');
  private readonly axisRoot = document.createElement('div');
  private readonly northPoleBtn = document.createElement('button');
  private readonly southPoleBtn = document.createElement('button');

  private readonly land!: LandBuild;
  private readonly dust!: DustBuild;
  private readonly stars!: StarBuild;
  private readonly orbit!: OrbitBuild;
  private readonly polarAxis!: PolarAxisBuild;
  private readonly sphereMaterial!: ShaderMaterial;
  private readonly atmosphereMaterial!: ShaderMaterial;
  private readonly eventMaterial!: ShaderMaterial;
  private readonly spireMaterial!: ShaderMaterial;
  private readonly backgroundMaterial!: ShaderMaterial;
  private readonly eventUniforms!: LandMaterialUniforms;
  private themeLabels: ThemeLabelRecord[] = [];
  private markers: MarkerRecord[] = [];
  private markerForEvent = new Map<string, MarkerRecord>();
  private eventPoints: Points | null = null;
  private eventSpires: InstancedMesh | null = null;

  private anchorOutline: RegionOutline | null = null;
  private anchorId: string | null = null;
  private anchorOpacity = 0;

  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private finishPass: ShaderPass | null = null;
  private outputPass: OutputPass | null = null;
  private postFailed = false;
  private resizeObserver: ResizeObserver | null = null;
  private rafHandle = 0;
  private disposed = false;
  private failed = false;
  private lastError = '';
  private contextLost = false;
  private contextErrorShown = false;
  private readyFired = false;

  private width = 1;
  private height = 1;
  private pixelRatio = 1;
  private mobile = false;
  private shortLandscape = false;
  private overlayOffsetX = 0;
  private overlayOffsetY = 0;
  private baseDistance = 4;
  private themeDistance = 4.4;
  private cameraDistance = 4;
  private cameraLookX = 0;
  private cameraLookY = 0;
  private desiredLookX = 0;
  private desiredLookY = 0;
  private zoom = 1;
  private zoomTarget = 1;
  private themeScale = 1;
  private orbitScale = 1;
  private progress = 0;
  private targetProgress = 0;
  private intro = 0;
  private elapsed = 0;
  private reducedMotion = false;
  private autoRotate = false;
  private ambientSince: number | null = null;
  private locale: Locale = 'zh-CN';
  private contentLang: ContentLanguageMode = 'original';
  private quality: SceneState['quality'] = 'full';
  private railOpen = true;
  private paused = false;
  private hoverPaused = false;
  private hoveredMarkerKey: string | null = null;
  private lastHoverX = Number.NaN;
  private lastHoverY = Number.NaN;
  private selectedId: string | null = null;
  private layoutTarget: Layout = 'globe';
  private lastEventsRef: readonly NewsEvent[] | null = null;
  private unread: SceneState['unread'] = new Map();
  private lastFrame = 0;
  private lastDrawAt = 0;
  private introActiveMs = 0;
  private ambientDelayTimer = 0;
  private ambientReady = false;
  private lastGestureAt = -Infinity;
  private readonly frameBudget = new InteractionFrameBudget();
  private readonly sceneFrameBudget = new SceneFrameBudget();
  private watchFrameRate = false;
  private lastDatasetPhase = -1;
  private lastDeclutter = 0;
  private hasSized = false;
  private lastResizeWidth = 0;
  private lastResizeHeight = 0;
  private lastResizeOffsetX = Number.NaN;
  private lastResizeOffsetY = Number.NaN;
  private lastResizeDpr = 0;
  private lastResizeQuality: SceneState['quality'] | '' = '';

  private readonly defaultQuat = new Quaternion();
  private readonly globeTargetQuat = new Quaternion();
  private readonly savedGlobeQuat = new Quaternion();
  private readonly dragEuler = new Euler(0, 0, 0, 'XYZ');
  private globePitch = DEFAULT_GLOBE_PITCH;
  private globeYaw = DEFAULT_GLOBE_YAW;
  private savedGlobePitch = DEFAULT_GLOBE_PITCH;
  private savedGlobeYaw = DEFAULT_GLOBE_YAW;
  private readonly focusScratch = new Vector3();
  private focusRecord: MarkerRecord | null = null;
  private detachedDistanceScale: number | null = null;
  private pendingFocusId: string | null = null;
  private themeTiltX = 0;
  private themeTiltY = 0;
  private velocityX = 0;
  private velocityY = 0;
  private inertiaSince = 0;
  private axisLocked = false;
  private axisLockProgress = 0;
  private axisHovered: 'north' | 'south' | null = null;
  private axisDrag: { pole: 'north' | 'south'; pointerId: number; startX: number; startY: number } | null = null;
  private lastAxisDragToggleAt = 0;

  private readonly pointers: PointerRecord[] = [];
  private pointerLastTime = 0;
  private dragDistance = 0;
  private pinchStartDistance = 0;
  private pinchStartZoom = 1;
  private suppressClickUntil = 0;
  private lastReportedZoom = 1;
  private markerPress: { id: number; startX: number; startY: number; timeStamp: number; pointerType: string } | null = null;
  private readonly fallbackPointerIds = new Set<number>();
  private markerWindowListenersActive = false;
  private hadMultiTouch = false;
  private lastTapTime = 0;
  private lastTapX = 0;
  private lastTapY = 0;

  private readonly labelRects: number[] = [];
  private labelForced: MarkerRecord[] = [];

  private readonly onVisibilityChange = (): void => {
    if (this.disposed || this.failed) return;
    if (document.hidden) {
      this.velocityX = 0;
      this.velocityY = 0;
      this.stopLoop();
    } else {
      this.wake();
    }
  };

  private readonly onPageHide = (): void => {
    if (this.disposed || this.failed) return;
    this.velocityX = 0;
    this.velocityY = 0;
    this.stopLoop();
  };

  private readonly onPageShow = (): void => {
    if (this.disposed || this.failed || document.hidden) return;
    this.wake();
  };

  private readonly onWindowResize = (): void => {
    this.resize();
  };

  private readonly onWheel = (event: WheelEvent): void => {
    if (this.disposed || this.failed || this.contextLost) return;
    event.preventDefault();
    const delta = event.deltaY;
    const factor = Math.exp(clamp(delta, -240, 240) * 0.00135);
    const before = this.zoomTarget;
    this.setZoomTarget(before * factor);
    if (this.zoomTarget !== before) this.lastGestureAt = performance.now();
    this.velocityX = 0;
    this.velocityY = 0;
    this.wake();
  };

  private setZoomTarget(next: number): void {
    const clamped = clamp(next, MIN_ZOOM, MAX_ZOOM);
    this.zoomTarget = clamped;
    this.canvas.dataset.zoom = clamped.toFixed(2);
    if (Math.abs(clamped - this.lastReportedZoom) >= 0.015 || (clamped <= 0.86) !== (this.lastReportedZoom <= 0.86)) {
      this.lastReportedZoom = clamped;
      this.onZoomChange?.(clamped);
    }
  }

  private trySetPointerCapture(pointerId: number): boolean {
    try {
      this.canvas.setPointerCapture(pointerId);
      return this.canvas.hasPointerCapture(pointerId);
    } catch {
      return false;
    }
  }

  private beginTrackedPointer(id: number, x: number, y: number, timeStamp: number): void {
    this.pointers.push({ id, x, y });
    this.pointerLastTime = timeStamp;
    if (this.pointers.length === 1) {
      this.hadMultiTouch = false;
      this.dragDistance = 0;
      this.velocityX = 0;
      this.velocityY = 0;
      if (this.layoutTarget === 'globe') {
        const current = extractOrientationFromQuaternion(this.globeGroup.quaternion);
        this.globePitch = current.pitch;
        this.globeYaw = current.yaw;
      }
    } else {
      const first = this.pointers[0];
      const second = this.pointers[1];
      this.hadMultiTouch = true;
      this.pinchStartDistance = Math.hypot(second.x - first.x, second.y - first.y);
      this.pinchStartZoom = this.zoomTarget;
      this.dragDistance = 10;
    }
    this.wake();
  }

  private attachMarkerWindowListeners(): void {
    if (this.markerWindowListenersActive) return;
    this.markerWindowListenersActive = true;
    window.addEventListener('pointermove', this.onMarkerWindowMove);
    window.addEventListener('pointerup', this.onMarkerWindowEnd);
    window.addEventListener('pointercancel', this.onMarkerWindowEnd);
  }

  private detachMarkerWindowListenersIfIdle(): void {
    if (!this.markerWindowListenersActive || this.markerPress || this.fallbackPointerIds.size > 0) return;
    this.markerWindowListenersActive = false;
    window.removeEventListener('pointermove', this.onMarkerWindowMove);
    window.removeEventListener('pointerup', this.onMarkerWindowEnd);
    window.removeEventListener('pointercancel', this.onMarkerWindowEnd);
  }

  private promoteMarkerPress(): void {
    const press = this.markerPress;
    if (!press) return;
    this.markerPress = null;
    const captured = this.trySetPointerCapture(press.id);
    if (!captured) {
      this.fallbackPointerIds.add(press.id);
    } else {
      this.detachMarkerWindowListenersIfIdle();
    }
    this.beginTrackedPointer(press.id, press.startX, press.startY, press.timeStamp);
  }

  private readonly onMarkerPointerDown = (event: PointerEvent): void => {
    if (this.disposed || this.failed || this.contextLost) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (this.pointers.length === 1) {
      this.onPointerDown(event);
      return;
    }
    if (this.markerPress && this.markerPress.id !== event.pointerId) {
      this.suppressClickUntil = performance.now() + 260;
      this.promoteMarkerPress();
      this.onPointerDown(event);
      return;
    }
    this.markerPress = {
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      timeStamp: event.timeStamp,
      pointerType: event.pointerType,
    };
    this.attachMarkerWindowListeners();
  };

  private readonly onMarkerWindowMove = (event: PointerEvent): void => {
    if (this.disposed || this.failed || this.contextLost) return;
    if (this.markerPress && event.pointerId === this.markerPress.id) {
      if (event.pointerType === 'mouse' && (event.buttons & 1) === 0) {
        this.markerPress = null;
        this.detachMarkerWindowListenersIfIdle();
        return;
      }
      if (Math.hypot(event.clientX - this.markerPress.startX, event.clientY - this.markerPress.startY) > 6) {
        this.suppressClickUntil = performance.now() + 260;
        this.promoteMarkerPress();
        this.onPointerMove(event);
      }
      return;
    }
    if (this.fallbackPointerIds.has(event.pointerId) && event.target !== this.canvas) {
      this.onPointerMove(event);
    }
  };

  private readonly onMarkerWindowEnd = (event: PointerEvent): void => {
    if (this.markerPress && event.pointerId === this.markerPress.id) {
      this.markerPress = null;
      this.detachMarkerWindowListenersIfIdle();
      return;
    }
    if (this.fallbackPointerIds.has(event.pointerId)) {
      this.fallbackPointerIds.delete(event.pointerId);
      this.detachMarkerWindowListenersIfIdle();
      if (event.target !== this.canvas) {
        this.endPointer(event);
      }
    }
  };

  private readonly onPointerDown = (event: PointerEvent): void => {
    if (this.disposed || this.failed || this.contextLost) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (this.hoveredMarkerKey !== null) {
      this.hoveredMarkerKey = null;
      this.lastHoverX = Number.NaN;
      this.lastHoverY = Number.NaN;
      this.onMarkerHover?.(null);
    }
    if (this.markerPress && event.pointerId !== this.markerPress.id) {
      this.suppressClickUntil = performance.now() + 260;
      this.promoteMarkerPress();
    }
    // The mouse may press again before a move reports its missed release.
    this.endPointer(event);
    if (this.pointers.length >= 2) return;
    const captured = this.trySetPointerCapture(event.pointerId);
    if (!captured) {
      this.fallbackPointerIds.add(event.pointerId);
      this.attachMarkerWindowListeners();
    }
    this.beginTrackedPointer(event.pointerId, event.clientX, event.clientY, event.timeStamp);
  };

  private readonly onPointerMove = (event: PointerEvent): void => {
    if (this.disposed || this.failed || this.contextLost) return;
    const pointer = this.pointers.find(item => item.id === event.pointerId);
    if (!pointer) return;
    if (event.type === 'pointermove' && event.pointerType === 'mouse' && (event.buttons & 1) === 0) {
      this.endPointer(event);
      return;
    }
    const dx = event.clientX - pointer.x;
    const dy = event.clientY - pointer.y;
    if (dx === 0 && dy === 0) return;
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    this.lastGestureAt = performance.now();
    const deltaSeconds = Math.max(8, event.timeStamp - this.pointerLastTime) / 1000;
    this.pointerLastTime = event.timeStamp;

    if (this.pointers.length >= 2) {
      const first = this.pointers[0];
      const second = this.pointers[1];
      const distance = Math.hypot(second.x - first.x, second.y - first.y);
      if (this.pinchStartDistance > 4 && distance > 4) {
        this.setZoomTarget(this.pinchStartZoom * (this.pinchStartDistance / distance));
      }
      this.dragDistance = 12;
      this.velocityX = 0;
      this.velocityY = 0;
      this.wake();
      return;
    }

    this.dragDistance += Math.abs(dx) + Math.abs(dy);
    if (this.dragDistance > 6) this.suppressClickUntil = performance.now() + 220;

    if (this.layoutTarget === 'globe' && this.focusRecord) {
      if (this.dragDistance <= 6) return;
      // Preserve the current zoom when the user takes over from reading focus.
      this.detachedDistanceScale = this.cameraDistance / this.layoutCameraDistance();
      this.focusRecord = null;
      this.pendingFocusId = null;
    }

    if (this.layoutTarget === 'themes') {
      this.themeTiltY = clamp(this.themeTiltY + dx * 0.0021, -0.26, 0.26);
      this.themeTiltX = clamp(this.themeTiltX + dy * 0.0015, -0.16, 0.16);
      this.globeTargetQuat.setFromEuler(this.dragEuler.set(this.themeTiltX, this.themeTiltY, 0, 'YXZ'));
      this.velocityX = 0;
      this.velocityY = 0;
    } else {
      const tiltZ = this.axialTiltGroup.rotation.z;
      const cosT = Math.cos(tiltZ);
      const sinT = Math.sin(tiltZ);
      const localDx = dx * cosT - dy * sinT;
      const localDy = dx * sinT + dy * cosT;
      const pitchDelta = localDy * DRAG_RADIANS_PER_PIXEL;
      const yawDelta = localDx * DRAG_RADIANS_PER_PIXEL;
      const stepped = applyDragToOrientation({ pitch: this.globePitch, yaw: this.globeYaw }, pitchDelta, yawDelta, this.axisLocked);
      this.globePitch = stepped.orientation.pitch;
      this.globeYaw = stepped.orientation.yaw;
      this.syncGlobeTargetFromAngles(true);
      const weight = Math.pow(0.55, deltaSeconds * 60);
      this.velocityY = this.velocityY * weight + clamp(yawDelta / deltaSeconds, -3.4, 3.4) * (1 - weight);
      this.velocityX = this.axisLocked || stepped.clampedPitch
        ? 0
        : this.velocityX * weight + clamp(pitchDelta / deltaSeconds, -3.4, 3.4) * (1 - weight);
    }
    this.wake();
  };

  private readonly endPointer = (event: PointerEvent): void => {
    this.fallbackPointerIds.delete(event.pointerId);
    this.detachMarkerWindowListenersIfIdle();
    const index = this.pointers.findIndex(item => item.id === event.pointerId);
    if (index < 0) return;
    const released = event.type === 'pointerup';
    if (released && this.pointers.length === 1) this.onPointerMove(event);
    this.pointers.splice(index, 1);
    if (this.canvas.hasPointerCapture(event.pointerId)) this.canvas.releasePointerCapture(event.pointerId);
    if (this.pointers.length === 1) {
      this.pinchStartDistance = 0;
      this.pointerLastTime = event.timeStamp;
      return;
    }
    const carry = released && !this.reducedMotion && this.dragDistance > 6 && this.focusRecord === null
      && this.layoutTarget === 'globe' && this.progress < 0.05
      ? 1 - smoothstep(FLING_FRESH_MS, FLING_STALE_MS, event.timeStamp - this.pointerLastTime)
      : 0;
    this.velocityX *= carry;
    this.velocityY *= carry;
    this.inertiaSince = event.timeStamp;
    if (this.pointers.length === 0) {
      if (released && !this.hadMultiTouch && this.dragDistance <= 6 && this.layoutTarget === 'globe') {
        const now = performance.now();
        if (this.lastTapTime > 0 && now - this.lastTapTime <= 320 && Math.hypot(event.clientX - this.lastTapX, event.clientY - this.lastTapY) <= 28) {
          this.lastTapTime = 0;
          this.resetView();
          this.onViewReset?.();
          return;
        }
        this.lastTapTime = now;
        this.lastTapX = event.clientX;
        this.lastTapY = event.clientY;
      } else if (this.dragDistance > 6 || this.hadMultiTouch) {
        this.lastTapTime = 0;
      }
    }
    this.wake();
  };

  private readonly onContextLost = (event: Event): void => {
    event.preventDefault();
    if (this.disposed) return;
    this.contextLost = true;
    this.stopLoop();
    this.contextErrorShown = true;
    this.reportTransientError('三维上下文暂时中断，正在等待浏览器恢复。');
  };

  private readonly onContextRestored = (): void => {
    if (this.disposed) return;
    this.contextLost = false;
    this.disposePost();
    this.resize();
    this.contextRecoveryPending = true;
    this.wake();
  };

  private contextRecoveryPending = false;

  constructor(options: SceneOptions) {
    this.canvas = options.canvas;
    this.overlay = options.overlay;
    this.onPick = options.onPick;
    this.onReady = options.onReady;
    this.onError = options.onError;
    this.onZoomChange = options.onZoomChange;
    this.onViewReset = options.onViewReset;
    this.onSlowInteraction = options.onSlowInteraction;
    this.onMarkerHover = options.onMarkerHover;
    this.onMarkerHoverPosition = options.onMarkerHoverPosition;
    this.canvas.dataset.ready = 'false';
    this.canvas.dataset.layout = 'globe';
    this.canvas.dataset.quality = 'full';
    this.canvas.dataset.anchor = '';
    this.canvas.dataset.zoom = '1.00';
    this.canvas.dataset.axisLocked = 'false';
    this.canvas.dataset.axialTilt = AXIAL_TILT_Z.toFixed(2);
    this.markerRoot.style.position = 'absolute';
    this.markerRoot.style.inset = '0';
    this.markerRoot.style.overflow = 'hidden';
    this.markerRoot.style.pointerEvents = 'none';
    this.markerRoot.style.zIndex = '2';
    this.axisRoot.style.position = 'absolute';
    this.axisRoot.style.inset = '0';
    this.axisRoot.style.overflow = 'hidden';
    this.axisRoot.style.pointerEvents = 'none';
    this.axisRoot.style.zIndex = '2';
    this.labelRoot.style.position = 'absolute';
    this.labelRoot.style.inset = '0';
    this.labelRoot.style.overflow = 'hidden';
    this.labelRoot.style.pointerEvents = 'none';
    this.labelRoot.style.zIndex = '1';
    this.setupAxisHandle(this.northPoleBtn, 'north');
    this.setupAxisHandle(this.southPoleBtn, 'south');
    this.axisRoot.append(this.northPoleBtn, this.southPoleBtn);
    this.updateAxisHandleText();
    this.overlay.appendChild(this.labelRoot);
    this.overlay.appendChild(this.axisRoot);
    this.overlay.appendChild(this.markerRoot);

    try {
      this.renderer = new WebGLRenderer({
        canvas: this.canvas,
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
        stencil: false,
      });
      this.renderer.outputColorSpace = SRGBColorSpace;
      this.renderer.toneMapping = ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.08;
      this.renderer.debug.checkShaderErrors = true;
      this.renderer.debug.onShaderError = (gl, program, vertexShader, fragmentShader): void => {
        const vertexLog = gl.getShaderInfoLog(vertexShader) || '';
        const fragmentLog = gl.getShaderInfoLog(fragmentShader) || '';
        const programLog = gl.getProgramInfoLog(program) || '';
        const log = (fragmentLog || vertexLog || programLog).trim().replace(/\s+/g, ' ').slice(0, 180);
        this.reportError(log ? `着色器编译失败：${log}` : '着色器编译失败。');
      };
    } catch (error) {
      this.reportError(this.describeError(error, '无法初始化 WebGL 场景。'));
      return;
    }

    this.defaultQuat.setFromEuler(new Euler(DEFAULT_GLOBE_PITCH, DEFAULT_GLOBE_YAW, 0, 'XYZ'));
    this.globeGroup.quaternion.copy(this.defaultQuat);
    this.globeTargetQuat.copy(this.defaultQuat);
    this.savedGlobeQuat.copy(this.defaultQuat);
    this.axialTiltGroup.rotation.z = AXIAL_TILT_Z;
    this.axialTiltQuat.setFromAxisAngle(Z_AXIS, AXIAL_TILT_Z);
    this.axialTiltGroup.add(this.globeGroup);
    this.scene.add(this.axialTiltGroup);

    const backgroundMaterial = new ShaderMaterial({
      uniforms: {
        uDeep: { value: new Color('#03090b') },
        uGlow: { value: new Color('#0a1c1e') },
        uHorizon: { value: new Color('#183c3a') },
        uCenter: { value: new Vector2(0.55, 0.5) },
        uAspect: { value: 1.6 },
        uIntro: { value: 0 },
      },
      vertexShader: backgroundVertexShader,
      fragmentShader: backgroundFragmentShader,
      depthTest: false,
      depthWrite: false,
    });
    this.backgroundMaterial = backgroundMaterial;
    const background = new Mesh(new PlaneGeometry(2, 2), backgroundMaterial);
    background.frustumCulled = false;
    background.renderOrder = -100;
    this.scene.add(background);

    this.stars = buildStars(540);
    const starPoints = new Points(this.stars.geometry, this.stars.material);
    starPoints.frustumCulled = false;
    starPoints.renderOrder = -50;
    this.scene.add(starPoints);

    this.land = buildLand(LAND_POINTS);
    const landPoints = new Points(this.land.geometry, this.land.material);
    landPoints.frustumCulled = false;
    landPoints.renderOrder = 2;
    this.globeGroup.add(landPoints);

    this.dust = buildDust(1900);
    const dustPoints = new Points(this.dust.geometry, this.dust.material);
    dustPoints.frustumCulled = false;
    dustPoints.renderOrder = 1;
    this.globeGroup.add(dustPoints);

    this.sphereMaterial = new ShaderMaterial({
      uniforms: {
        uDeep: { value: new Color('#041012') },
        uMid: { value: new Color('#0a2020') },
        uRim: { value: new Color('#284a45') },
        uOpacity: { value: 1 },
      },
      vertexShader: sphereVertexShader,
      fragmentShader: sphereFragmentShader,
      transparent: true,
      depthWrite: false,
      side: FrontSide, // Do not blend unordered rear triangles over the globe fill.
    });
    const sphere = new Mesh(new SphereGeometry(GLOBE_RADIUS, 96, 64), this.sphereMaterial);
    sphere.renderOrder = 0;
    this.earthCore.add(sphere);

    this.atmosphereMaterial = new ShaderMaterial({
      uniforms: {
        uColor: { value: new Color('#5f9c91') },
        uOpacity: { value: 1 },
      },
      vertexShader: atmosphereVertexShader,
      fragmentShader: atmosphereFragmentShader,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
    });
    const atmosphere = new Mesh(new SphereGeometry(1.018, 64, 48), this.atmosphereMaterial);
    atmosphere.renderOrder = 3;
    this.earthCore.add(atmosphere);
    this.globeGroup.add(this.earthCore);

    this.orbit = buildOrbit();
    this.globeGroup.add(this.orbit.group);

    this.polarAxis = buildPolarAxis();
    this.globeGroup.add(this.polarAxis.group);

    this.eventUniforms = {
      uProgress: { value: 0 },
      uThemeScale: { value: 1 },
      uPixelRatio: { value: 1 },
      uCameraDistance: { value: 4 },
      uIntro: { value: 0 },
      uPointScale: { value: 1 },
    };
    this.eventMaterial = new ShaderMaterial({
      uniforms: this.eventUniforms,
      vertexShader: eventVertexShader,
      fragmentShader: eventFragmentShader,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: AdditiveBlending,
    });
    this.spireMaterial = new ShaderMaterial({
      uniforms: {
        uProgress: { value: 0 },
        uIntro: { value: 0 },
        uTime: { value: 0 },
        uOpacity: { value: 1 },
      },
      vertexShader: spireVertexShader,
      fragmentShader: spireFragmentShader,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      blending: AdditiveBlending,
      side: DoubleSide,
    });

    this.buildThemeLabels();
    this.camera.position.set(0, 0, this.baseDistance);
    this.camera.lookAt(0, 0, 0);

    this.resizeObserver = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => this.resize());
    this.resizeObserver?.observe(this.canvas);
    window.addEventListener('resize', this.onWindowResize, { passive: true });
    window.addEventListener('pagehide', this.onPageHide);
    window.addEventListener('pageshow', this.onPageShow);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    (document as EventTarget).addEventListener('freeze', this.onPageHide);
    (document as EventTarget).addEventListener('resume', this.onPageShow);
    this.canvas.addEventListener('webglcontextlost', this.onContextLost, false);
    this.canvas.addEventListener('webglcontextrestored', this.onContextRestored, false);
    this.canvas.addEventListener('wheel', this.onWheel, { passive: false });
    this.markerRoot.addEventListener('wheel', this.onWheel, { passive: false });
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerup', this.endPointer);
    this.canvas.addEventListener('pointercancel', this.endPointer);
    this.canvas.addEventListener('lostpointercapture', this.endPointer);
    this.resize();
    this.wake();
  }

  update(state: SceneState): void {
    if (this.disposed || this.failed) return;
    const reducedChanged = state.reducedMotion !== this.reducedMotion;
    const autoRotateChanged = state.autoRotate !== this.autoRotate;
    const nextPaused = Boolean(state.paused);
    const pausedChanged = nextPaused !== this.paused;
    this.reducedMotion = state.reducedMotion;
    this.autoRotate = state.autoRotate;
    this.paused = nextPaused;
    if (this.watchFrameRate !== state.watchFrameRate) {
      this.watchFrameRate = state.watchFrameRate;
      this.frameBudget.reset();
      this.sceneFrameBudget.reset();
    }
    const qualityChanged = state.quality !== this.quality;
    this.quality = state.quality;
    if (qualityChanged) this.applyQuality();
    const railChanged = state.railOpen !== this.railOpen;
    this.railOpen = state.railOpen;
    if (railChanged) this.lastDeclutter = -Infinity;

    const layoutChanged = state.layout !== this.layoutTarget;
    if (layoutChanged) {
      this.detachedDistanceScale = null;
      this.velocityX = 0;
      this.velocityY = 0;
      const previousLayout = this.layoutTarget;
      this.layoutTarget = state.layout;
      this.canvas.dataset.layout = state.layout;
      if (state.layout === 'themes') {
        if (previousLayout === 'globe') {
          const saved = extractOrientationFromQuaternion(this.globeGroup.quaternion);
          this.savedGlobePitch = saved.pitch;
          this.savedGlobeYaw = saved.yaw;
          this.savedGlobeQuat.copy(this.globeGroup.quaternion);
        }
        this.themeTiltX = 0;
        this.themeTiltY = 0;
        this.globeTargetQuat.identity();
      } else if (!state.selectedId || !this.resolveFocus(state.selectedId)) {
        this.globePitch = this.savedGlobePitch;
        this.globeYaw = this.savedGlobeYaw;
        this.syncGlobeTargetFromAngles(false);
      }
    }
    this.targetProgress = state.layout === 'themes' ? 1 : 0;
    if (state.reducedMotion) {
      this.progress = this.targetProgress;
      this.intro = 1;
      this.axisLockProgress = this.axisLocked ? 1 : 0;
      this.velocityX = 0;
      this.velocityY = 0;
    }

    const selectionChanged = state.selectedId !== this.selectedId;
    this.selectedId = state.selectedId;
    const eventsChanged = state.events !== this.lastEventsRef;
    const mailChanged = this.unread !== state.unread;
    this.unread = state.unread;
    if (mailChanged && !eventsChanged) for (const marker of this.markers) this.updateMarkerText(marker);
    if (eventsChanged) {
      this.lastEventsRef = state.events;
      this.rebuildMarkers(state.events);
    } else {
      this.applySelection();
    }
    if (this.focusRecord && !this.markers.includes(this.focusRecord)) this.focusRecord = null;
    this.canvas.dataset.selected = state.selectedId ?? '';

    if (selectionChanged) {
      if (state.selectedId) {
        if (!this.resolveFocus(state.selectedId)) this.focusRecord = null;
      } else {
        this.focusRecord = null;
      }
    }
    if (qualityChanged || railChanged || layoutChanged || selectionChanged || eventsChanged || mailChanged
      || pausedChanged || reducedChanged || autoRotateChanged) {
      this.wake();
    }
  }

  setLocale(locale: Locale, contentLang: ContentLanguageMode = this.contentLang): void {
    if (this.disposed || this.failed || (this.locale === locale && this.contentLang === contentLang)) return;
    this.locale = locale;
    this.contentLang = contentLang;
    for (const marker of this.markers) this.updateMarkerText(marker);
    for (const label of this.themeLabels) label.element.textContent = themeLabel(label.theme, locale);
    this.updateAxisHandleText();
    this.lastDeclutter = -Infinity;
    this.wake();
  }

  focusEvent(id: string): void {
    if (this.disposed || this.failed) return;
    if (!this.resolveFocus(id)) this.pendingFocusId = id;
    this.wake();
  }

  resetView(): void {
    if (this.disposed || this.failed) return;
    this.focusRecord = null;
    this.detachedDistanceScale = null;
    this.pendingFocusId = null;
    this.setZoomTarget(1);
    this.velocityX = 0;
    this.velocityY = 0;
    this.themeTiltX = 0;
    this.themeTiltY = 0;
    this.globePitch = DEFAULT_GLOBE_PITCH;
    this.globeYaw = DEFAULT_GLOBE_YAW;
    this.savedGlobePitch = DEFAULT_GLOBE_PITCH;
    this.savedGlobeYaw = DEFAULT_GLOBE_YAW;
    this.savedGlobeQuat.copy(this.defaultQuat);
    this.syncGlobeTargetFromAngles(false);
    this.wake();
  }

  /**
   * Draws the selected country's boundary on the globe. `reveal` turns the
   * globe toward the region while the globe is active without dismissing any open reader.
   */
  setAnchorRegion(region: AnchorRegion | null, reveal: boolean): void {
    if (this.disposed || this.failed) return;
    if (!region) {
      this.clearAnchor();
      this.wake();
      return;
    }
    if (this.anchorId !== region.id || !this.anchorOutline) {
      this.clearAnchor();
      const outline = buildRegionOutline(region, GLOBE_RADIUS);
      if (!outline) {
        this.wake();
        return;
      }
      outline.material.uniforms.uOpacity.value = 0;
      this.anchorOutline = outline;
      this.anchorId = region.id;
      this.anchorOpacity = 0;
      this.earthCore.add(outline.root);
    }
    this.canvas.dataset.anchor = region.id;
    if (reveal) this.revealAnchor(region);
    this.wake();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.stopLoop();
    this.resizeObserver?.disconnect();
    window.removeEventListener('resize', this.onWindowResize);
    window.removeEventListener('pagehide', this.onPageHide);
    window.removeEventListener('pageshow', this.onPageShow);
    document.removeEventListener('visibilitychange', this.onVisibilityChange);
    (document as EventTarget).removeEventListener('freeze', this.onPageHide);
    (document as EventTarget).removeEventListener('resume', this.onPageShow);
    this.canvas.removeEventListener('webglcontextlost', this.onContextLost);
    this.canvas.removeEventListener('webglcontextrestored', this.onContextRestored);
    this.canvas.removeEventListener('wheel', this.onWheel);
    this.markerRoot.removeEventListener('wheel', this.onWheel);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerup', this.endPointer);
    this.canvas.removeEventListener('pointercancel', this.endPointer);
    this.canvas.removeEventListener('lostpointercapture', this.endPointer);
    this.markerPress = null;
    this.fallbackPointerIds.clear();
    this.detachMarkerWindowListenersIfIdle();

    this.disposePost();
    this.clearAnchor();

    for (const child of [...this.scene.children]) {
      this.scene.remove(child);
      disposeNode(child);
    }
    if (this.eventMaterial) this.eventMaterial.dispose();
    if (this.spireMaterial) this.spireMaterial.dispose();
    if (this.renderer) {
      this.renderer.dispose();
      this.renderer.debug.onShaderError = null;
    }
    this.eventPoints = null;
    this.eventSpires = null;
    this.markers = [];
    this.markerForEvent.clear();
    this.markerRoot.remove();
    this.axisRoot.remove();
    this.labelRoot.remove();
    this.themeLabels = [];
    this.lastEventsRef = null;
    this.canvas.dataset.ready = 'false';
    this.canvas.dataset.markers = '0';
  }

  private syncGlobeTargetFromAngles(immediate: boolean): void {
    this.globePitch = clampGlobePitch(this.globePitch);
    this.globeYaw = wrapAngle(this.globeYaw);
    this.dragEuler.set(this.globePitch, this.globeYaw, 0, 'XYZ');
    this.globeTargetQuat.setFromEuler(this.dragEuler);
    if (immediate) this.globeGroup.quaternion.copy(this.globeTargetQuat);
  }

  private revealAnchor(region: AnchorRegion): void {
    if (this.layoutTarget !== 'globe') return;
    const focus = region.focus;
    if (!focus || focus.length < 2) return;
    const lon = focus[0];
    const lat = focus[1];
    if (!Number.isFinite(lon) || !Number.isFinite(lat)) return;
    this.focusRecord = null;
    this.pendingFocusId = null;
    this.detachedDistanceScale = null;
    const vector = latLonToVector(clamp(lat, -90, 90), lon);
    const target = orientationForUnitVector(vector[0], vector[1], vector[2]);
    if (!this.axisLocked) this.globePitch = target.pitch;
    this.globeYaw = target.yaw;
    this.savedGlobePitch = this.globePitch;
    this.savedGlobeYaw = target.yaw;
    this.syncGlobeTargetFromAngles(false);
    this.savedGlobeQuat.copy(this.globeTargetQuat);
    this.velocityX = 0;
    this.velocityY = 0;
  }

  private clearAnchor(): void {
    if (this.anchorOutline) {
      disposeRegionOutline(this.anchorOutline);
      this.anchorOutline = null;
    }
    this.anchorId = null;
    this.anchorOpacity = 0;
    this.canvas.dataset.anchor = '';
  }

  private updateAnchor(dt: number): void {
    const outline = this.anchorOutline;
    if (!outline) return;
    const target = (1 - smoothstep(0.16, 0.52, this.progress)) * this.intro;
    if (this.reducedMotion) this.anchorOpacity = target;
    else this.anchorOpacity += (target - this.anchorOpacity) * (1 - Math.exp(-14 * dt));
    if (target < 0.002 && this.anchorOpacity < 0.004) this.anchorOpacity = 0;
    outline.material.uniforms.uOpacity.value = this.anchorOpacity;
    outline.root.visible = this.anchorOpacity > 0.004;
  }

  private resolveFocus(id: string): boolean {
    const record = this.markerForEvent.get(id);
    if (!record) return false;
    this.focusRecord = record;
    this.detachedDistanceScale = null;
    this.velocityX = 0;
    this.velocityY = 0;
    this.pendingFocusId = null;
    if (!record.isGlobal && this.layoutTarget === 'globe') {
      const target = orientationForUnitVector(record.baseX / EVENT_RADIUS, record.baseY / EVENT_RADIUS, record.baseZ / EVENT_RADIUS);
      if (!this.axisLocked) this.globePitch = target.pitch;
      this.globeYaw = target.yaw;
      this.syncGlobeTargetFromAngles(false);
    }
    this.applySelection();
    return true;
  }

  setHoverPause(paused: boolean): void {
    if (this.hoverPaused === paused) return;
    this.hoverPaused = paused;
    if (!paused) this.wake(true);
  }

  private rebuildMarkers(events: readonly NewsEvent[]): void {
    if (this.hoveredMarkerKey !== null) {
      this.hoveredMarkerKey = null;
      this.lastHoverX = Number.NaN;
      this.lastHoverY = Number.NaN;
      this.onMarkerHover?.(null);
    }
    if (this.eventPoints) {
      this.globeGroup.remove(this.eventPoints);
      this.eventPoints.geometry.dispose();
      this.eventPoints = null;
    }
    if (this.eventSpires) {
      this.globeGroup.remove(this.eventSpires);
      this.eventSpires.geometry.dispose();
      this.eventSpires = null;
    }
    this.markers = [];
    this.markerForEvent = new Map();
    this.markerRoot.replaceChildren();
    this.labelRects.length = 0;
    this.labelForced.length = 0;
    this.lastDeclutter = -Infinity;

    const accumulators = new Map<string, MarkerAccumulator>();
    const globalAccumulators = new Map<string, MarkerAccumulator>();
    const publishedTimes = new Map<string, number>();

    for (const event of events) {
      const published = Date.parse(event.publishedAt);
      const publishedTime = Number.isFinite(published) ? published : 0;
      publishedTimes.set(event.id, Math.max(publishedTime, publishedTimes.get(event.id) ?? 0));
      let eventHasLocation = false;
      for (const location of event.locations) {
        if (!Number.isFinite(location.lat) || !Number.isFinite(location.lon)) continue;
        const lat = clamp(location.lat, -90, 90);
        const lon = ((location.lon + 540) % 360) - 180;
        eventHasLocation = true;
        const key = `${location.relation}:${lat.toFixed(2)}:${lon.toFixed(2)}`;
        let group = accumulators.get(key);
        if (!group) {
          group = {
            key,
            label: location.label,
            relation: location.relation,
            precision: location.precision,
            theme: event.theme,
            eventIds: [],
            latestTime: publishedTime,
            latestEvent: event,
            lat,
            lon,
            global: false,
          };
          accumulators.set(key, group);
        }
        if (!group.eventIds.includes(event.id)) group.eventIds.push(event.id);
        if (publishedTime >= group.latestTime) {
          group.latestTime = publishedTime;
          group.latestEvent = event;
          group.theme = event.theme;
        }
      }
      if (!eventHasLocation) {
        const key = `global:${event.sourceId}:${event.theme}`;
        let group = globalAccumulators.get(key);
        if (!group) {
          group = {
            key,
            label: '',
            relation: 'global',
            precision: 'global',
            theme: event.theme,
            eventIds: [],
            latestTime: publishedTime,
            latestEvent: event,
            lat: 0,
            lon: 0,
            global: true,
            globalSourceId: event.sourceId,
          };
          globalAccumulators.set(key, group);
        }
        group.eventIds.push(event.id);
        if (publishedTime > group.latestTime || (publishedTime === group.latestTime && event.id < group.latestEvent.id)) {
          group.latestTime = publishedTime;
          group.latestEvent = event;
        }
      }
    }

    const byKey = (a: MarkerAccumulator, b: MarkerAccumulator) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
    const byRecency = (a: MarkerAccumulator, b: MarkerAccumulator) => b.latestTime - a.latestTime || byKey(a, b);
    const globalGroups = [...globalAccumulators.values()];
    if (globalGroups.length > MAX_ORBIT_NODES) {
      globalGroups.sort((a, b) => b.eventIds.length - a.eventIds.length || byRecency(a, b));
      const overflow = globalGroups.splice(MAX_ORBIT_NODES - 1).sort(byRecency);
      const latest = overflow[0];
      const themeKey = `global:overflow:${latest.theme}`;
      const singleTheme = overflow.every(group => group.theme === latest.theme);
      globalGroups.push({
        ...latest,
        key: singleTheme && !globalGroups.some(group => group.key === themeKey) ? themeKey : 'global:overflow',
        globalSourceId: undefined,
        eventIds: overflow.flatMap(group => group.eventIds),
      });
    }

    const globalCount = globalGroups.length;
    const orbitAngles = distributeOrbitAngles(globalGroups.map(group => group.key), 0.22);
    const groups = [...accumulators.values(), ...globalGroups].sort(byKey);

    const positions = new Float32Array(groups.length * 3);
    const themePositions = new Float32Array(groups.length * 3);
    const colors = new Float32Array(groups.length * 3);
    const seeds = new Float32Array(groups.length);
    const sizes = new Float32Array(groups.length);
    const culls = new Float32Array(groups.length);

    for (let index = 0; index < groups.length; index++) {
      const group = groups[index];
      group.eventIds.sort((a, b) => (publishedTimes.get(b) ?? 0) - (publishedTimes.get(a) ?? 0));
      const globalAngle = orbitAngles.get(group.key);
      const base = globalAngle !== undefined
        ? globalOrbitPoint(globalAngle).map(value => value * this.orbitScale)
        : latLonToVector(group.lat, group.lon).map(value => value * EVENT_RADIUS);
      const localTheme = themeAnchor(group.theme, group.key, 1);
      const seed = eventSeed(group.key);
      const colorString = themes[group.theme].color;
      tmpColor.set(colorString);
      colors[index * 3] = tmpColor.r;
      colors[index * 3 + 1] = tmpColor.g;
      colors[index * 3 + 2] = tmpColor.b;
      positions[index * 3] = base[0];
      positions[index * 3 + 1] = base[1];
      positions[index * 3 + 2] = base[2];
      themePositions[index * 3] = localTheme[0];
      themePositions[index * 3 + 1] = localTheme[1];
      themePositions[index * 3 + 2] = localTheme[2];
      seeds[index] = seed;
      sizes[index] = 2.3 + Math.min(4.2, Math.sqrt(group.eventIds.length) * 1.45);
      culls[index] = group.global ? 0 : 1;

      const record: MarkerRecord = {
        key: group.key,
        label: group.label,
        relation: group.relation,
        theme: group.theme,
        color: colorString,
        eventIds: group.eventIds,
        latestEvent: group.latestEvent,
        isGlobal: group.global,
        globalSourceId: group.globalSourceId,
        seed,
        baseX: base[0],
        baseY: base[1],
        baseZ: base[2],
        themeX: localTheme[0],
        themeY: localTheme[1],
        themeZ: localTheme[2],
        button: document.createElement('button'),
        labelElement: document.createElement('span'),
        countElement: document.createElement('span'),
        labelWidth: 0,
        labelDefault: false,
        hover: false,
        focused: false,
        visible: false,
        displayed: false,
        screenX: 0,
        screenY: 0,
        lastOpacity: '',
        lastFlipped: false,
        lastTransform: '',
        lastAim: '',
      };
      this.createMarkerElement(record, group);
      this.markers.push(record);
      for (const eventId of group.eventIds) {
        const existing = this.markerForEvent.get(eventId);
        if (!existing || (existing.relation !== 'event' && record.relation === 'event')) {
          this.markerForEvent.set(eventId, record);
        }
      }
    }

    if (groups.length > 0) {
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new BufferAttribute(positions, 3));
      geometry.setAttribute('aTheme', new BufferAttribute(themePositions, 3));
      geometry.setAttribute('aColor', new BufferAttribute(colors, 3));
      geometry.setAttribute('aSeed', new BufferAttribute(seeds, 1));
      geometry.setAttribute('aSize', new BufferAttribute(sizes, 1));
      geometry.setAttribute('aCull', new BufferAttribute(culls, 1));
      this.eventPoints = new Points(geometry, this.eventMaterial);
      this.eventPoints.frustumCulled = false;
      this.eventPoints.renderOrder = 4;
      this.globeGroup.add(this.eventPoints);
    }

    const locatedGroups = groups.filter(group => !group.global);
    if (locatedGroups.length > 0) {
      const spireGeo = new CylinderGeometry(0.001, 0.0042, 1, 6, 1, true);
      spireGeo.translate(0, 0.5, 0);
      const spireColors = new Float32Array(locatedGroups.length * 3);
      const spireSeeds = new Float32Array(locatedGroups.length);
      const spires = new InstancedMesh(spireGeo, this.spireMaterial, locatedGroups.length);

      for (let i = 0; i < locatedGroups.length; i++) {
        const group = locatedGroups[i];
        const normal = latLonToVector(group.lat, group.lon);
        tmpVector.set(normal[0], normal[1], normal[2]).normalize();
        const height = Math.min(0.135, 0.036 + 0.024 * Math.log2(1 + group.eventIds.length));
        if (tmpVector.y < -0.9999) {
          tmpQuat.setFromAxisAngle(X_AXIS, Math.PI);
        } else {
          tmpQuat.setFromUnitVectors(UP_AXIS, tmpVector);
        }
        tmpVectorB.copy(tmpVector).multiplyScalar(EVENT_RADIUS);
        tmpVectorC.set(1, height, 1);
        tmpMatrix.compose(tmpVectorB, tmpQuat, tmpVectorC);
        spires.setMatrixAt(i, tmpMatrix);
        tmpColor.set(themes[group.theme].color);
        spireColors[i * 3] = tmpColor.r;
        spireColors[i * 3 + 1] = tmpColor.g;
        spireColors[i * 3 + 2] = tmpColor.b;
        spireSeeds[i] = eventSeed(group.key);
      }

      spireGeo.setAttribute('aColor', new InstancedBufferAttribute(spireColors, 3));
      spireGeo.setAttribute('aSeed', new InstancedBufferAttribute(spireSeeds, 1));
      spires.instanceMatrix.needsUpdate = true;
      spires.frustumCulled = false;
      spires.renderOrder = 3;
      this.eventSpires = spires;
      this.globeGroup.add(spires);
    }

    this.canvas.dataset.markers = String(this.markers.length);
    this.canvas.dataset.globalNodes = String(globalCount);
    if (this.selectedId && this.detachedDistanceScale === null) {
      const selectedRecord = this.markerForEvent.get(this.selectedId);
      if (selectedRecord) this.focusRecord = selectedRecord;
    }
    if (this.pendingFocusId) {
      const pending = this.pendingFocusId;
      if (!this.resolveFocus(pending)) this.pendingFocusId = null;
    }
    this.applySelection();
  }

  private createMarkerElement(record: MarkerRecord, group: MarkerAccumulator): void {
    const button = record.button;
    button.type = 'button';
    button.className = `atlas-marker${record.isGlobal ? ' is-global' : ''}`;
    button.style.left = '0';
    button.style.top = '0';
    button.style.pointerEvents = 'auto';
    button.style.zIndex = '2';
    button.dataset.relation = record.relation;
    button.dataset.precision = group.precision;
    button.dataset.count = String(record.eventIds.length);
    button.style.setProperty('--marker-color', record.color);
    button.style.setProperty('--event-color', record.color);
    button.style.setProperty('--marker-seed', record.seed.toFixed(3));

    const dot = document.createElement('span');
    dot.className = 'marker-dot';
    dot.setAttribute('aria-hidden', 'true');
    if (record.isGlobal) {
      const svgNs = 'http://www.w3.org/2000/svg';
      const svg = document.createElementNS(svgNs, 'svg');
      svg.setAttribute('class', 'orbit-diamond');
      svg.setAttribute('viewBox', '0 0 18 18');
      svg.setAttribute('width', '16');
      svg.setAttribute('height', '16');
      svg.setAttribute('aria-hidden', 'true');
      const d = 'M16.5 9 L9 4 L2.5 9 L9 14 Z';
      const basePath = document.createElementNS(svgNs, 'path');
      basePath.setAttribute('class', 'orbit-diamond-shape');
      basePath.setAttribute('d', d);
      const flowPath = document.createElementNS(svgNs, 'path');
      flowPath.setAttribute('class', 'orbit-diamond-flow');
      flowPath.setAttribute('d', d);
      flowPath.setAttribute('pathLength', '100');
      svg.append(basePath, flowPath);
      dot.appendChild(svg);
    }
    const label = record.labelElement;
    label.className = 'marker-label';
    const count = record.countElement;
    count.className = 'marker-count';
    count.textContent = String(record.eventIds.length);
    count.hidden = record.eventIds.length <= 1;
    count.setAttribute('aria-hidden', 'true');
    button.append(dot, label, count);
    button.tabIndex = -1;
    button.style.display = 'none';
    label.style.display = 'none';

    this.updateMarkerText(record);
    button.setAttribute('aria-pressed', 'false');
    button.dataset.hoverPreview = 'true';

    button.addEventListener('pointerdown', this.onMarkerPointerDown);
    button.addEventListener('click', event => {
      event.stopPropagation();
      if (performance.now() < this.suppressClickUntil) return;
      if (this.disposed || this.failed) return;
      const first = record.eventIds[0];
      if (!first) return;
      this.onPick(first, record.eventIds.slice());
    });
    button.addEventListener('pointerenter', event => {
      record.hover = true;
      this.setLabelDisplay(record, true);
      if (event.pointerType === 'touch' || this.mobile) return;
      this.hoveredMarkerKey = record.key;
      this.lastHoverX = record.screenX;
      this.lastHoverY = record.screenY;
      this.onMarkerHover?.({
        key: record.key,
        eventIds: record.eventIds.slice(),
        x: record.screenX,
        y: record.screenY,
        isUnlocated: record.isGlobal,
      });
    });
    button.addEventListener('pointerleave', event => {
      record.hover = false;
      this.setLabelDisplay(record, record.labelDefault || record.focused);
      if (event.pointerType === 'touch') return;
      if (this.hoveredMarkerKey === record.key) {
        this.hoveredMarkerKey = null;
        this.lastHoverX = Number.NaN;
        this.lastHoverY = Number.NaN;
        this.onMarkerHover?.(null);
      }
    });
    button.addEventListener('focus', () => {
      record.focused = true;
      this.setLabelDisplay(record, true);
    });
    button.addEventListener('blur', () => {
      record.focused = false;
      this.setLabelDisplay(record, record.labelDefault || record.hover);
    });

    this.markerRoot.appendChild(button);
  }

  private updateMarkerText(record: MarkerRecord): void {
    const locale = this.locale;
    const t = messages[locale];
    const theme = themeLabel(record.theme, locale);
    const global = t.footer.global;
    const place = record.label ? placeLabel(record.label, locale) : '';
    const orbitLabel = record.globalSourceId
      ? providerLabel(record.latestEvent.sources[0]?.name || record.globalSourceId, locale)
      : theme;
    const name = record.isGlobal ? `${orbitLabel} · ${t.marker.unlocated}` : place || t.marker.unnamedPlace;
    const count = record.eventIds.length;
    const group = count > 1;
    const relation = record.relation === 'global' ? global : t.reader.relations[record.relation];
    const title = eventTitle(record.latestEvent, locale, this.contentLang);
    const detail = record.isGlobal
      ? t.marker.detailUnlocated(global, orbitLabel, count)
      : group
        ? t.marker.detailGroup(name, count, relation)
        : t.marker.detailSingle(name, title, relation);
    record.labelElement.textContent = name;
    record.labelWidth = estimateLabelWidth(name) + (count > 1 ? 28 : 0);
    let kind: 'discovery' | 'update' | undefined;
    for (const id of record.eventIds) {
      kind = this.unread.get(id)?.kind ?? kind;
      if (kind === 'update') break;
    }
    if (kind) record.button.dataset.letter = kind;
    else delete record.button.dataset.letter;
    const suffix = kind ? ` · ${kind === 'update' ? t.tagFilter.update : t.tagFilter.mail}` : '';
    record.button.setAttribute('aria-label', `${detail}${t.marker.openHint(group)}${suffix}`);
    record.button.dataset.tooltip = `${t.marker.tooltip(name, group)}${group ? ` · ${count}` : ''}${suffix}`;
  }

  private buildThemeLabels(): void {
    for (const theme of THEME_ORDER) {
      const element = document.createElement('div');
      element.className = 'atlas-theme-label';
      element.setAttribute('aria-hidden', 'true');
      element.textContent = themeLabel(theme, this.locale);
      element.style.left = '0';
      element.style.top = '0';
      element.style.display = 'none';
      element.style.pointerEvents = 'none';
      this.labelRoot.appendChild(element);
      this.themeLabels.push({ theme, element, x: 0, y: 0, visible: false });
    }
  }


  private applySelection(): void {
    for (const record of this.markers) {
      const selected = this.selectedId !== null && record.eventIds.includes(this.selectedId);
      record.button.classList.toggle('is-selected', selected);
      record.button.setAttribute('aria-pressed', selected ? 'true' : 'false');
      record.button.style.zIndex = selected ? '5' : '2';
      if (selected) {
        record.labelDefault = true;
        this.setLabelDisplay(record, true);
      }
    }
  }

  private setLabelDisplay(record: MarkerRecord, show: boolean): void {
    if (!record.button.isConnected) return;
    const next = show ? '' : 'none';
    if (record.labelElement.style.display !== next) record.labelElement.style.display = next;
  }

  private describeError(error: unknown, fallback: string): string {
    if (error instanceof Error && error.message) {
      return `${fallback} ${error.message}`.slice(0, 260);
    }
    return fallback;
  }

  private reportError(message: string): void {
    if (this.disposed) return;
    this.failed = true;
    this.stopLoop();
    this.recordNotice(message);
  }

  private reportTransientError(message: string): void {
    if (this.disposed) return;
    this.recordNotice(message);
  }

  private recordNotice(message: string): void {
    if (this.lastError === message) return;
    this.lastError = message;
    this.canvas.dataset.error = message;
    this.onError(message);
  }

  private disposePost(): void {
    this.finishPass?.material.dispose();
    this.outputPass?.material.dispose();
    const bloom = this.bloomPass as (UnrealBloomPass & { dispose?: () => void }) | null;
    bloom?.dispose?.();
    this.composer?.dispose();
    this.composer = null;
    this.bloomPass = null;
    this.finishPass = null;
    this.outputPass = null;
    this.postFailed = false;
  }

  private applyQuality(): void {
    if (this.failed || this.disposed) return;
    this.canvas.dataset.quality = this.quality;
    this.syncRendererSize();
    if (this.quality === 'full') this.ensureComposer();
    else this.disposePost();
  }

  private ensureComposer(): void {
    if (this.composer || this.postFailed || this.failed || this.quality !== 'full') return;
    try {
      const size = this.renderer.getSize(new Vector2());
      let msaaTarget: WebGLRenderTarget | undefined;
      if (this.renderer.capabilities.isWebGL2 && (this.renderer.capabilities.maxSamples || 0) > 0) {
        try {
          // All 12 scene ShaderMaterials use depthWrite: false; restore depthBuffer: true if opaque 3D geometry is added.
          msaaTarget = new WebGLRenderTarget(Math.max(1, this.width), Math.max(1, this.height), {
            type: HalfFloatType,
            samples: Math.min(4, this.renderer.capabilities.maxSamples),
            depthBuffer: false,
            resolveDepthBuffer: false,
          });
        } catch {
          msaaTarget?.dispose();
          msaaTarget = undefined;
        }
      }
      const composer = msaaTarget ? new EffectComposer(this.renderer, msaaTarget) : new EffectComposer(this.renderer);
      const renderPass = new RenderPass(this.scene, this.camera);
      const bloom = new UnrealBloomPass(new Vector2(size.x, size.y), 0.34, 0.58, 0.34);
      const output = new OutputPass();
      const finish = new ShaderPass({
        uniforms: {
          tDiffuse: { value: null },
          uResolution: { value: new Vector2(1, 1) },
          uTime: { value: 0 },
        },
        vertexShader: finishVertexShader,
        fragmentShader: finishFragmentShader,
      });
      composer.addPass(renderPass);
      composer.addPass(bloom);
      composer.addPass(output);
      composer.addPass(finish);
      composer.setPixelRatio(this.pixelRatio);
      composer.setSize(this.width, this.height);
      finish.uniforms.uResolution.value.set(this.width * this.pixelRatio, this.height * this.pixelRatio);
      this.composer = composer;
      this.bloomPass = bloom;
      this.outputPass = output;
      this.finishPass = finish;
    } catch (error) {
      this.postFailed = true;
      this.composer = null;
      this.reportTransientError(this.describeError(error, '后处理不可用，已保留轻量场景。'));
    }
  }

  private syncRendererSize(): void {
    if (this.failed || this.disposed || !this.renderer) return;
    this.pixelRatio = effectivePixelRatio(this.width, this.height, window.devicePixelRatio || 1, this.quality);
    this.canvas.dataset.pixelRatio = this.pixelRatio.toFixed(2);
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.setSize(this.width, this.height, false);
    this.canvas.style.width = '100%';
    this.canvas.style.height = '100%';
    this.land.uniforms.uPixelRatio.value = this.pixelRatio;
    this.dust.uniforms.uPixelRatio.value = this.pixelRatio;
    this.orbit.dustUniforms.uPixelRatio.value = this.pixelRatio;
    this.stars.material.uniforms.uPixelRatio.value = this.pixelRatio;
    this.eventUniforms.uPixelRatio.value = this.pixelRatio;
    if (this.composer) {
      this.composer.setPixelRatio(this.pixelRatio);
      this.composer.setSize(this.width, this.height);
      this.finishPass?.uniforms.uResolution.value.set(this.width * this.pixelRatio, this.height * this.pixelRatio);
    }
  }

  private resize(): void {
    if (this.disposed || this.failed) return;
    const rect = this.canvas.getBoundingClientRect();
    const nextWidth = Math.max(1, Math.round(rect.width || this.overlay.clientWidth || window.innerWidth));
    const nextHeight = Math.max(1, Math.round(rect.height || this.overlay.clientHeight || window.innerHeight));
    const overlayRect = this.overlay.getBoundingClientRect();
    const nextOffsetX = rect.left - overlayRect.left;
    const nextOffsetY = rect.top - overlayRect.top;
    const dpr = window.devicePixelRatio || 1;
    if (
      this.hasSized
      && nextWidth === this.lastResizeWidth
      && nextHeight === this.lastResizeHeight
      && nextOffsetX === this.lastResizeOffsetX
      && nextOffsetY === this.lastResizeOffsetY
      && dpr === this.lastResizeDpr
      && this.quality === this.lastResizeQuality
    ) {
      return;
    }
    this.lastResizeWidth = nextWidth;
    this.lastResizeHeight = nextHeight;
    this.lastResizeOffsetX = nextOffsetX;
    this.lastResizeOffsetY = nextOffsetY;
    this.lastResizeDpr = dpr;
    this.lastResizeQuality = this.quality;
    this.width = nextWidth;
    this.height = nextHeight;
    this.overlayOffsetX = nextOffsetX;
    this.overlayOffsetY = nextOffsetY;
    const aspect = this.width / this.height;
    const wasMobile = this.mobile;
    this.shortLandscape = this.height <= 500 && this.width > this.height;
    this.mobile = this.width <= 760 || this.shortLandscape;
    this.themeScale = clusterScaleForAspect(aspect);
    this.orbitScale = this.mobile ? 0.90 : 0.91;

    const fullRadiusPixels = this.shortLandscape ? this.height * 0.34
      : this.mobile ? clamp(Math.min(this.width * 0.41, this.height * 0.235), 108, 220)
        : clamp(Math.min(this.height * 0.415, this.width * 0.29), 180, 520);
    const focalPixels = this.height / (2 * TAN_HALF);
    const fullBaseDistance = focalPixels / fullRadiusPixels;
    this.baseDistance = fullBaseDistance / INITIAL_GLOBE_SCALE;

    const fitX = (THEME_EXTENT_X * this.themeScale * 1.18) / (TAN_HALF * aspect);
    const fitY = ((THEME_EXTENT_Y + 0.25) * this.themeScale * 1.18) / TAN_HALF;
    this.themeDistance = Math.max(fullBaseDistance * 0.96, fitX, fitY);

    if (!this.hasSized) {
      this.cameraDistance = this.baseDistance;
      const initial = this.composition();
      const halfHeight = this.baseDistance * TAN_HALF;
      const halfWidth = halfHeight * aspect;
      this.cameraLookX = -(initial.cx - 0.5) * 2 * halfWidth;
      this.cameraLookY = (initial.cy - 0.5) * 2 * halfHeight;
      this.desiredLookX = this.cameraLookX;
      this.desiredLookY = this.cameraLookY;
      this.hasSized = true;
    }
    this.camera.aspect = aspect;
    this.camera.fov = FOV;
    this.camera.updateProjectionMatrix();
    this.camera.position.set(0, 0, this.cameraDistance);
    this.camera.lookAt(this.cameraLookX, this.cameraLookY, 0);
    this.camera.updateMatrixWorld(true);

    this.syncRendererSize();
    this.backgroundMaterial.uniforms.uAspect.value = aspect;
    this.orbit.group.scale.setScalar(this.orbitScale);
    this.land.uniforms.uThemeScale.value = this.themeScale;
    this.dust.uniforms.uThemeScale.value = this.themeScale;
    this.eventUniforms.uThemeScale.value = this.themeScale;
    this.canvas.dataset.width = String(this.width);
    this.canvas.dataset.height = String(this.height);
    if (this.hasSized && wasMobile !== this.mobile && this.lastEventsRef) {
      this.rebuildMarkers(this.lastEventsRef);
      if (this.focusRecord && !this.markers.includes(this.focusRecord)) this.focusRecord = null;
    }
    this.wake();
  }

  private composition(): CameraComposition {
    if (this.shortLandscape) return LANDSCAPE_COMPOSITION;
    return this.mobile ? MOBILE_COMPOSITION : this.width < 1180 ? NARROW_COMPOSITION : DESKTOP_COMPOSITION;
  }

  private markerPosition(record: MarkerRecord, target: Vector3): Vector3 {
    const local = clamp((this.progress - record.seed * 0.34) / 0.66, 0, 1);
    const eased = local * local * (3 - 2 * local);
    const envelope = Math.sin(eased * Math.PI);
    const scale = this.themeScale;
    const dx = record.baseX - record.themeX * scale;
    const dy = record.baseY - record.themeY * scale;
    const dz = record.baseZ - record.themeZ * scale;
    const curl = 0.05 * envelope;
    const x = record.themeX * scale + dx * (1 - eased) + curl * Math.sin(record.seed * 47 + eased * 5.7);
    const y = record.themeY * scale + dy * (1 - eased) + curl * Math.cos(record.seed * 37 - eased * 4.3);
    const z = record.themeZ * scale + dz * (1 - eased) + curl * Math.sin(record.seed * 67 + eased * 6.1);
    target.set(x, y, z);
    return target.applyQuaternion(this.globeGroup.quaternion).applyQuaternion(this.axialTiltQuat);
  }

  private updateCamera(dt: number): void {
    if (this.failed || this.disposed) return;
    const desiredDistance = this.desiredCameraDistance();
    const distanceRate = this.reducedMotion ? 16 : 3.1;
    this.zoom += (this.zoomTarget - this.zoom) * (1 - Math.exp(-(this.reducedMotion ? 18 : 7) * dt));
    this.cameraDistance += (desiredDistance - this.cameraDistance) * (1 - Math.exp(-distanceRate * dt));

    const comp = this.composition();
    const layoutEase = smoothstep(0, 1, this.progress);
    const baseCx = this.mix(comp.cx, this.mobile ? 0.5 : 0.51, layoutEase);
    const baseCy = this.mix(comp.cy, this.mobile && !this.shortLandscape ? 0.34 : 0.5, layoutEase);
    const aspect = this.width / this.height;
    const halfHeight = desiredDistance * TAN_HALF;
    const halfWidth = halfHeight * aspect;
    let targetLookX = -(baseCx - 0.5) * 2 * halfWidth;
    let targetLookY = (baseCy - 0.5) * 2 * halfHeight;
    let fx = baseCx;
    let fy = baseCy;
    // On the globe, rotate the location into view without translating the globe.
    // Only the thematic layout tracks a marker's projected position.
    if (this.focusRecord && layoutEase > 0) {
      this.markerPosition(this.focusRecord, this.focusScratch);
      const depth = Math.max(1.1, desiredDistance - this.focusScratch.z);
      const focusWeight = this.focusRecord.isGlobal ? 0.65 : 1;
      const focusX = this.mix(comp.cx, comp.focusX, focusWeight);
      const focusY = this.mix(comp.cy, comp.focusY, focusWeight);
      targetLookX = this.mix(targetLookX, this.focusScratch.x - (focusX - 0.5) * 2 * depth * TAN_HALF * aspect, layoutEase);
      targetLookY = this.mix(targetLookY, this.focusScratch.y + (focusY - 0.5) * 2 * depth * TAN_HALF, layoutEase);
      fx = this.mix(baseCx, focusX, layoutEase);
      fy = this.mix(baseCy, focusY, layoutEase);
    }

    this.desiredLookX = targetLookX;
    this.desiredLookY = targetLookY;
    const lookRate = this.reducedMotion ? 18 : 2.9;
    const lookBlend = 1 - Math.exp(-lookRate * dt);
    this.cameraLookX += (targetLookX - this.cameraLookX) * lookBlend;
    this.cameraLookY += (targetLookY - this.cameraLookY) * lookBlend;
    this.camera.position.set(0, 0, this.cameraDistance);
    this.camera.lookAt(this.cameraLookX, this.cameraLookY, 0);
    this.camera.updateMatrixWorld(true);

    this.backgroundMaterial.uniforms.uCenter.value.set(fx, 1 - fy);
  }

  private mix(a: number, b: number, t: number): number {
    return a + (b - a) * t;
  }

  private updateGroup(dt: number, now: number): void {
    if (this.layoutTarget === 'globe' && this.progress < 0.05) {
      const canMove = !this.focusRecord && this.pointers.length === 0 && !this.reducedMotion;
      const speed = Math.hypot(this.velocityX, this.velocityY);
      if (canMove && speed >= VELOCITY_STOP_EPSILON) {
        // The first frame only integrates time after the release, not time spent dragging.
        const coastDt = Math.min(dt, Math.max(0, (now - this.inertiaSince) / 1000));
        const decay = Math.exp(-INERTIA_DECAY * coastDt);
        const advance = (1 - decay) / INERTIA_DECAY;
        const stepped = applyDragToOrientation(
          { pitch: this.globePitch, yaw: this.globeYaw },
          this.velocityX * advance,
          this.velocityY * advance,
          this.axisLocked,
        );
        this.globePitch = stepped.orientation.pitch;
        this.globeYaw = stepped.orientation.yaw;
        this.syncGlobeTargetFromAngles(true);
        this.velocityX = this.axisLocked || stepped.clampedPitch ? 0 : this.velocityX * decay;
        this.velocityY *= decay;
      } else if (speed > 0 && speed < VELOCITY_STOP_EPSILON) {
        this.velocityX = 0;
        this.velocityY = 0;
      }
      if (this.ambientSince !== null) {
        const factor = smoothstep(0, AUTO_ROTATE_RAMP_MS, now - this.ambientSince - AUTO_ROTATE_DELAY_MS);
        this.globeYaw += dt * AUTO_ROTATE_RAD_PER_SEC * factor;
        this.syncGlobeTargetFromAngles(true);
      }
    }

    const rate = this.reducedMotion ? 20 : 7.2;
    if (!this.globeGroup.quaternion.equals(this.globeTargetQuat)) {
      this.globeGroup.quaternion.slerp(this.globeTargetQuat, 1 - Math.exp(-rate * dt));
    }
    const tiltZ = AXIAL_TILT_Z * (1 - smoothstep(0, 0.72, this.progress));
    this.axialTiltGroup.rotation.z = tiltZ;
    this.axialTiltQuat.setFromAxisAngle(Z_AXIS, tiltZ);
  }

  private projectMarkers(now: number): void {
    const w = this.width;
    const h = this.height;
    const cameraView = this.camera.position;
    tmpVector.set(0, 0, 0).project(this.camera);
    const globeCenterX = this.overlayOffsetX + (tmpVector.x * 0.5 + 0.5) * w;
    const globeCenterY = this.overlayOffsetY + (-tmpVector.y * 0.5 + 0.5) * h;
    for (const record of this.markers) {
      this.markerPosition(record, tmpVector);
      let presence: number;
      if (record.isGlobal) {
        presence = this.intro;
      } else {
        tmpVectorB.copy(tmpVector).normalize();
        tmpVectorC.copy(cameraView).sub(tmpVector).normalize();
        const facing = tmpVectorB.dot(tmpVectorC);
        const themeMix = smoothstep(0.25, 0.68, this.progress);
        presence = Math.max(smoothstep(-0.03, 0.12, facing), themeMix);
      }
      tmpVector.project(this.camera);
      const x = this.overlayOffsetX + (tmpVector.x * 0.5 + 0.5) * w;
      const y = this.overlayOffsetY + (-tmpVector.y * 0.5 + 0.5) * h;
      record.screenX = x;
      record.screenY = y;
      const inBounds = tmpVector.z > -1 && tmpVector.z < 1 && x > 6 && x < w - 6
        && y > (this.shortLandscape ? 64 : this.mobile ? 108 : 115)
        && y < h - (this.shortLandscape ? 56 : this.mobile ? 124 : 135);
      const rightObscured = this.selectedId !== null
        ? x > w - 460 && y > 110
        : this.railOpen
          ? x > w - 365 && y > 150
          : x > w - 115 && y > 165 && y < 245;
      const leftObscured = x < 350 && y > 400 && y < h - 160;
      const obscured = !this.mobile && (rightObscured || leftObscured);
      const displayVisible = inBounds && !obscured && presence > 0.02;
      record.visible = displayVisible && presence > 0.22;
      const focusable = displayVisible && presence > 0.6;
      const tabIndex = focusable ? 0 : -1;
      if (record.button.tabIndex !== tabIndex) record.button.tabIndex = tabIndex;
      if (record.displayed !== displayVisible) {
        record.button.style.display = displayVisible ? '' : 'none';
        record.displayed = displayVisible;
        if (!displayVisible && document.activeElement === record.button) record.button.blur();
      }
      if (displayVisible) {
        const opacityStr = presence >= 0.995 ? '' : presence.toFixed(2);
        if (record.lastOpacity !== opacityStr) {
          record.lastOpacity = opacityStr;
          record.button.style.opacity = opacityStr;
        }
        const flipped = x > w - 185;
        if (record.lastFlipped !== flipped) {
          record.lastFlipped = flipped;
          record.button.style.flexDirection = flipped ? 'row-reverse' : '';
        }
        const transformStr = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(${flipped ? 'calc(-100% + 12px)' : '-12px'}, -50%)`;
        if (record.lastTransform !== transformStr) {
          record.lastTransform = transformStr;
          record.button.style.transform = transformStr;
        }
        if (record.isGlobal) {
          const aimStr = `${(Math.atan2(globeCenterY - y, globeCenterX - x) * (180 / Math.PI)).toFixed(1)}deg`;
          if (record.lastAim !== aimStr) {
            record.lastAim = aimStr;
            record.button.style.setProperty('--orbit-aim', aimStr);
          }
        }
        if (this.hoveredMarkerKey === record.key && (Math.abs(x - this.lastHoverX) > 0.25 || Math.abs(y - this.lastHoverY) > 0.25)) {
          this.lastHoverX = x;
          this.lastHoverY = y;
          this.onMarkerHoverPosition?.(x, y);
        }
      }
    }
    if (now - this.lastDeclutter > 190) {
      this.lastDeclutter = now;
      this.updateLabelCollisions();
    }
    this.projectAxisHandles();
  }

  private setupAxisHandle(button: HTMLButtonElement, pole: 'north' | 'south'): void {
    button.type = 'button';
    button.className = 'polar-axis-handle';
    button.dataset.pole = pole;
    button.style.left = '0';
    button.style.top = '0';
    button.style.display = 'none';
    button.style.pointerEvents = 'auto';
    button.innerHTML = `<span class="polar-axis-tip" aria-hidden="true"></span><span class="polar-axis-arrow" aria-hidden="true"><svg viewBox="0 0 14 14" width="12" height="12" aria-hidden="true"><path d="M7 11V3M4 6l3-3 3 3" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/></svg></span>`;
    button.addEventListener('pointerenter', () => {
      this.axisHovered = pole;
      this.wake(true);
    });
    button.addEventListener('pointerleave', () => {
      if (this.axisHovered === pole) this.axisHovered = null;
      this.wake(true);
    });
    button.addEventListener('focus', () => {
      this.axisHovered = pole;
      this.wake(true);
    });
    button.addEventListener('blur', () => {
      if (this.axisHovered === pole) this.axisHovered = null;
      this.wake(true);
    });
    button.addEventListener('pointerdown', event => {
      if (this.disposed || this.failed || this.contextLost) return;
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      event.stopPropagation();
      this.axisDrag = { pole, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY };
      try {
        button.setPointerCapture(event.pointerId);
      } catch {
        // Ignore capture failure on synthetic test pointers.
      }
    });
    button.addEventListener('pointermove', event => {
      const drag = this.axisDrag;
      if (!drag || drag.pointerId !== event.pointerId || drag.pole !== pole) return;
      const tiltAngle = -this.axialTiltGroup.rotation.z;
      const northOut = (event.clientX - drag.startX) * Math.sin(tiltAngle) + (drag.startY - event.clientY) * Math.cos(tiltAngle);
      const outward = pole === 'north' ? northOut : -northOut;
      if (!this.axisLocked && outward >= 14) {
        this.lastAxisDragToggleAt = performance.now();
        this.axisDrag = null;
        this.setAxisLocked(true);
      } else if (this.axisLocked && outward <= -14) {
        this.lastAxisDragToggleAt = performance.now();
        this.axisDrag = null;
        this.setAxisLocked(false);
      }
    });
    const endDrag = (event: PointerEvent) => {
      if (this.axisDrag && this.axisDrag.pointerId === event.pointerId) {
        this.axisDrag = null;
      }
      if (button.hasPointerCapture(event.pointerId)) {
        button.releasePointerCapture(event.pointerId);
      }
    };
    button.addEventListener('pointerup', endDrag);
    button.addEventListener('pointercancel', endDrag);
    button.addEventListener('click', event => {
      event.stopPropagation();
      if (this.disposed || this.failed) return;
      if (performance.now() - this.lastAxisDragToggleAt < 350) return;
      this.setAxisLocked(!this.axisLocked);
    });
  }

  private setAxisLocked(locked: boolean): void {
    if (this.axisLocked === locked) return;
    this.axisLocked = locked;
    this.canvas.dataset.axisLocked = String(locked);
    this.velocityX = 0;
    if (locked) {
      this.globePitch = DEFAULT_GLOBE_PITCH;
      this.syncGlobeTargetFromAngles(this.reducedMotion);
    }
    this.updateAxisHandleText();
    this.wake();
  }

  private updateAxisHandleText(): void {
    const copy = messages[this.locale].axis;
    const aria = this.axisLocked ? copy.unlockAria : copy.lockAria;
    const tip = this.axisLocked ? copy.unlockTip : copy.lockTip;
    for (const btn of [this.northPoleBtn, this.southPoleBtn]) {
      btn.setAttribute('aria-pressed', this.axisLocked ? 'true' : 'false');
      btn.setAttribute('aria-label', aria);
      btn.dataset.tooltip = tip;
    }
  }

  private projectAxisHandles(): void {
    const show = this.layoutTarget === 'globe' && this.progress < 0.25 && this.intro > 0.2;
    const axisLen = this.polarAxis.uniforms.uLength.value;
    const tiltDeg = `${((-this.axialTiltGroup.rotation.z * 180) / Math.PI).toFixed(1)}deg`;
    const entries: Array<[HTMLButtonElement, number]> = [
      [this.northPoleBtn, axisLen],
      [this.southPoleBtn, -axisLen],
    ];
    for (const [btn, localY] of entries) {
      if (!show) {
        btn.style.display = 'none';
        continue;
      }
      tmpVector.set(0, localY, 0).applyQuaternion(this.globeGroup.quaternion).applyQuaternion(this.axialTiltQuat);
      tmpVector.project(this.camera);
      const x = this.overlayOffsetX + (tmpVector.x * 0.5 + 0.5) * this.width;
      const y = this.overlayOffsetY + (-tmpVector.y * 0.5 + 0.5) * this.height;
      const visible = tmpVector.z > -1 && tmpVector.z < 1 && x > 18 && x < this.width - 18
        && y > (this.shortLandscape ? 64 : this.mobile ? 104 : 84)
        && y < this.height - (this.shortLandscape ? 56 : this.mobile ? 92 : 84);
      if (!visible) {
        btn.style.display = 'none';
        continue;
      }
      btn.style.display = '';
      btn.style.setProperty('--axis-tilt', tiltDeg);
      btn.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%)`;
    }
  }

  private updateLabelCollisions(): void {
    this.labelRects.length = 0;
    this.labelForced.length = 0;
    for (const record of this.markers) {
      record.labelDefault = false;
      if (!record.visible) this.setLabelDisplay(record, false);
    }
    for (const record of this.markers) {
      if (!record.visible) continue;
      const selected = this.selectedId !== null && record.eventIds.includes(this.selectedId);
      if (selected || record.hover || record.focused) this.labelForced.push(record);
    }
    for (const record of this.labelForced) this.reserveLabel(record, true);

    let budget = this.mobile ? 4 : 9;
    for (const record of this.markers) {
      if (record.isGlobal || !record.visible || this.labelForced.includes(record) || record.eventIds.length <= 1) continue;
      if (this.reserveLabel(record, false)) budget--;
    }
    for (const record of this.markers) {
      if (record.isGlobal || !record.visible || this.labelForced.includes(record) || record.labelDefault || record.eventIds.length > 1) continue;
      if (budget <= 0) break;
      if (this.reserveLabel(record, false)) budget--;
    }
    for (const record of this.markers) {
      if (!record.visible) continue;
      this.setLabelDisplay(record, record.labelDefault || record.hover || record.focused);
    }
  }

  private reserveLabel(record: MarkerRecord, force: boolean): boolean {
    const width = record.labelWidth + 24;
    const left = record.screenX > this.width - 185 ? record.screenX - width - 10 : record.screenX + 10;
    const top = record.screenY - 12;
    const right = left + width;
    const bottom = top + 26;
    for (let i = 0; i < this.labelRects.length; i += 4) {
      const overlaps = left < this.labelRects[i + 2]
        && right > this.labelRects[i]
        && top < this.labelRects[i + 3]
        && bottom > this.labelRects[i + 1];
      if (overlaps && !force) return false;
    }
    record.labelDefault = true;
    this.labelRects.push(left, top, right, bottom);
    return true;
  }

  private updateThemeLabels(): void {
    const opacity = smoothstep(0.42, 0.92, this.progress);
    for (const label of this.themeLabels) {
      if (opacity < 0.01) {
        label.visible = false;
        label.element.style.display = 'none';
        continue;
      }
      const center = THEME_CLUSTERS[label.theme];
      const labelDirection = center[1] >= 0 ? 1 : -1;
      tmpVector.set(
        center[0] * this.themeScale,
        (center[1] + labelDirection * (this.mobile ? (labelDirection > 0 ? 0.36 : 0.28) : THEME_LABEL_Y)) * this.themeScale,
        center[2] * this.themeScale,
      );
      tmpVector.applyQuaternion(this.globeGroup.quaternion).applyQuaternion(this.axialTiltQuat);
      tmpVector.project(this.camera);
      const x = this.overlayOffsetX + (tmpVector.x * 0.5 + 0.5) * this.width;
      const y = this.overlayOffsetY + (-tmpVector.y * 0.5 + 0.5) * this.height;
      label.x = x;
      label.y = y;
      label.visible = true;
      label.element.style.display = '';
      label.element.style.opacity = String(opacity);
      label.element.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%)`;
    }
  }


  private updateOrbit(dt: number): void {
    const fade = (1 - smoothstep(0.05, 0.42, this.progress)) * this.intro;
    const targetOpacity = fade * (this.mobile ? 0.42 : 0.30);
    const prev = this.orbit.uniforms.uOpacity.value;
    const nextOpacity = this.reducedMotion ? targetOpacity : prev + (targetOpacity - prev) * Math.min(1, 1 - Math.exp(-10 * dt));
    this.orbit.uniforms.uOpacity.value = nextOpacity;
    this.orbit.uniforms.uTime.value = this.reducedMotion ? 0 : this.elapsed;
    this.orbit.uniforms.uReducedMotion.value = this.reducedMotion ? 1 : 0;
    this.orbit.dustUniforms.uOpacity.value = nextOpacity;
    this.orbit.dustUniforms.uCameraDistance.value = this.cameraDistance;
    this.orbit.dustUniforms.uPixelRatio.value = this.pixelRatio;
    this.orbit.group.visible = nextOpacity > 0.004;

    const lockTarget = this.axisLocked ? 1 : 0;
    if (this.reducedMotion) {
      this.axisLockProgress = lockTarget;
    } else {
      this.axisLockProgress += (lockTarget - this.axisLockProgress) * (1 - Math.exp(-10 * dt));
      if (Math.abs(lockTarget - this.axisLockProgress) < 0.002) this.axisLockProgress = lockTarget;
    }
    const axisLength = POLAR_AXIS_BASE_HALF_LENGTH
      + (POLAR_AXIS_LOCKED_HALF_LENGTH - POLAR_AXIS_BASE_HALF_LENGTH) * this.axisLockProgress;
    const axisOpacity = (1 - smoothstep(0.05, 0.35, this.progress)) * this.intro;
    this.polarAxis.uniforms.uLength.value = axisLength;
    this.polarAxis.uniforms.uLock.value = this.axisLockProgress;
    this.polarAxis.uniforms.uOpacity.value = axisOpacity;
    this.polarAxis.uniforms.uHover.value = this.axisHovered === 'north' ? 1 : this.axisHovered === 'south' ? -1 : 0;
    this.polarAxis.group.visible = axisOpacity > 0.004;
  }

  private updateUniforms(dt = 0.016): void {
    const eased = smoothstep(0, 1, this.progress);
    this.land.uniforms.uProgress.value = this.progress;
    this.dust.uniforms.uProgress.value = this.progress;
    this.eventUniforms.uProgress.value = this.progress;
    this.land.uniforms.uIntro.value = this.intro;
    this.dust.uniforms.uIntro.value = this.intro;
    this.eventUniforms.uIntro.value = this.intro;
    this.land.uniforms.uCameraDistance.value = this.cameraDistance;
    this.dust.uniforms.uCameraDistance.value = this.cameraDistance;
    this.eventUniforms.uCameraDistance.value = this.cameraDistance;
    this.land.uniforms.uPixelRatio.value = this.pixelRatio;
    this.dust.uniforms.uPixelRatio.value = this.pixelRatio;
    this.eventUniforms.uPixelRatio.value = this.pixelRatio;
    this.land.material.uniforms.uThemeScale.value = this.themeScale;
    this.dust.material.uniforms.uThemeScale.value = this.themeScale;
    this.eventMaterial.uniforms.uThemeScale.value = this.themeScale;

    this.sphereMaterial.uniforms.uOpacity.value = (1 - eased * 0.995) * this.intro;
    this.atmosphereMaterial.uniforms.uOpacity.value = (1 - eased) * this.intro;
    const coreScale = 1 - eased * 0.82;
    this.earthCore.scale.setScalar(coreScale);
    this.earthCore.visible = this.sphereMaterial.uniforms.uOpacity.value > 0.006;
    this.backgroundMaterial.uniforms.uIntro.value = this.intro;
    this.stars.material.uniforms.uIntro.value = this.intro;
    this.stars.material.uniforms.uTime.value = this.reducedMotion ? 0 : this.elapsed;
    this.spireMaterial.uniforms.uProgress.value = this.progress;
    this.spireMaterial.uniforms.uIntro.value = this.intro;
    this.spireMaterial.uniforms.uTime.value = this.reducedMotion ? 0 : this.elapsed;
    this.spireMaterial.uniforms.uOpacity.value = this.quality === 'full' ? 1 : 0;
    if (this.eventSpires) {
      this.eventSpires.visible = this.quality === 'full' && this.progress < 0.45 && this.intro > 0.01;
    }
    if (this.finishPass) this.finishPass.uniforms.uTime.value = this.reducedMotion ? 0 : this.elapsed;
    this.updateThemeLabels();
    this.updateOrbit(dt);
  }

  private updateDataset(): void {
    const phase = Math.round(this.progress * 20) / 20;
    if (phase !== this.lastDatasetPhase) {
      this.lastDatasetPhase = phase;
      this.canvas.dataset.phase = phase.toFixed(2);
    }
    if (this.canvas.dataset.layout !== this.layoutTarget) this.canvas.dataset.layout = this.layoutTarget;
    const selected = this.selectedId ?? '';
    const anchor = this.anchorId ?? '';
    if (this.canvas.dataset.anchor !== anchor) this.canvas.dataset.anchor = anchor;
    if (this.canvas.dataset.selected !== selected) this.canvas.dataset.selected = selected;
    if (this.canvas.dataset.quality !== this.quality) this.canvas.dataset.quality = this.quality;
  }

  private tick = (now: number): void => {
    if (this.disposed) return;
    this.rafHandle = 0;
    if (this.failed || this.contextLost) return;
    if (document.hidden) {
      this.stopLoop();
      return;
    }
    const frameMs = this.lastFrame ? now - this.lastFrame : 0;
    // Draw ambient spin at most about 30 fps; input invalidation restores the interactive cadence.
    if (this.ambientSince !== null && this.lastFrame > 0 && frameMs < AMBIENT_FRAME_MS - AMBIENT_FRAME_TOLERANCE_MS) {
      this.rafHandle = requestAnimationFrame(this.tick);
      return;
    }
    this.lastFrame = now;
    const drawIntervalMs = this.lastDrawAt > 0 ? now - this.lastDrawAt : 0;
    this.lastDrawAt = now;
    const dt = frameMs > 0 ? Math.min(0.05, frameMs / 1000) : 1 / 60;
    if (!this.reducedMotion && this.intro < 1 && frameMs > 0 && frameMs <= 250) {
      this.introActiveMs += frameMs;
    }
    if (this.watchFrameRate && this.quality === 'full') {
      const slowInteractive = this.frameBudget.sample(frameMs, this.intro === 1 && now - this.lastGestureAt < 250);
      const slowIntro = !this.reducedMotion && this.intro < 1
        && this.sceneFrameBudget.sampleIntro(frameMs, this.introActiveMs);
      const slowAmbient = this.ambientSince !== null && this.ambientReady
        && this.sceneFrameBudget.sampleAmbient(drawIntervalMs, Math.max(0, now - this.ambientSince - AUTO_ROTATE_DELAY_MS));
      if (slowInteractive || slowIntro || slowAmbient) {
        this.watchFrameRate = false;
        this.frameBudget.reset();
        this.sceneFrameBudget.reset();
        this.onSlowInteraction?.();
      }
    }
    this.elapsed += this.reducedMotion ? 0 : dt;
    this.intro = this.reducedMotion ? 1 : Math.min(1, this.intro + dt / 1.15);
    if (this.reducedMotion) {
      this.progress = this.targetProgress;
    } else {
      const rate = 1 - Math.exp(-MORPH_RATE * dt);
      this.progress += (this.targetProgress - this.progress) * rate;
      if (Math.abs(this.targetProgress - this.progress) < 0.0008) this.progress = this.targetProgress;
    }

    this.updateGroup(dt, now);
    this.updateCamera(dt);
    this.updateUniforms(dt);
    this.updateAnchor(dt);
    this.updateDataset();
    this.projectMarkers(now);
    this.renderFrame(dt);
    if (this.failed || this.contextLost) return;
    const anchorTarget = this.anchorOutline ? (1 - smoothstep(0.16, 0.52, this.progress)) * this.intro : 0;
    const orbitTarget = (1 - smoothstep(0.05, 0.42, this.progress)) * this.intro * (this.mobile ? 0.42 : 0.30);
    // Keep the final frame on screen unless the globe is free to spin.
    if (this.intro === 1 && now - this.lastGestureAt >= 250
      && Math.abs(this.targetProgress - this.progress) < 0.002
      && Math.abs(this.zoomTarget - this.zoom) < 0.002
      && Math.abs(this.cameraDistance - this.desiredCameraDistance()) < 0.01
      && Math.abs(this.cameraLookX - this.desiredLookX) < 0.006
      && Math.abs(this.cameraLookY - this.desiredLookY) < 0.006
      && this.pointers.length === 0
      && Math.hypot(this.velocityX, this.velocityY) < VELOCITY_STOP_EPSILON
      && (!this.anchorOutline || Math.abs(anchorTarget - this.anchorOpacity) < 0.004)
      && Math.abs(orbitTarget - this.orbit.uniforms.uOpacity.value) < 0.004
      && Math.abs(Number(this.axisLocked) - this.axisLockProgress) < 0.004
      && this.globeGroup.quaternion.angleTo(this.globeTargetQuat) < 0.002) {
      if (this.autoRotate && this.layoutTarget === 'globe' && !this.focusRecord && !this.selectedId
        && !this.anchorOutline && !this.paused && !this.hoverPaused && !this.reducedMotion && this.pointers.length === 0) {
        if (!this.ambientReady) {
          if (this.ambientDelayTimer === 0) {
            this.ambientDelayTimer = window.setTimeout(() => {
              this.ambientDelayTimer = 0;
              if (this.disposed || this.failed || this.contextLost || document.hidden) return;
              this.ambientReady = true;
              this.ambientSince = performance.now() - AUTO_ROTATE_DELAY_MS;
              this.lastFrame = 0;
              this.lastDrawAt = 0;
              this.rafHandle = requestAnimationFrame(this.tick);
            }, AUTO_ROTATE_DELAY_MS);
          }
          return;
        }
        this.ambientSince ??= now - AUTO_ROTATE_DELAY_MS;
      } else {
        this.stopLoop();
        return;
      }
    }
    if (this.rafHandle === 0) this.rafHandle = requestAnimationFrame(this.tick);
  };

  private layoutCameraDistance(): number {
    return this.mix(this.baseDistance, this.themeDistance, smoothstep(0, 1, this.progress)) * this.zoom;
  }

  private desiredCameraDistance(): number {
    const scale = this.focusRecord
      ? this.focusRecord.isGlobal ? this.mix(1, FOCUS_DISTANCE_SCALE, smoothstep(0, 1, this.progress)) : FOCUS_DISTANCE_SCALE
      : this.detachedDistanceScale ?? 1;
    return this.layoutCameraDistance() * scale;
  }

  private renderFrame(dt: number): void {
    if (!this.renderer) return;
    if (this.quality === 'full') this.ensureComposer();
    try {
      if (this.quality === 'full' && this.composer) {
        this.composer.render(dt);
      } else {
        this.renderer.render(this.scene, this.camera);
      }
      if (this.contextRecoveryPending) {
        this.contextRecoveryPending = false;
        if (this.contextErrorShown) {
          this.contextErrorShown = false;
          this.lastError = '';
          delete this.canvas.dataset.error;
          this.onError('');
        }
      }
      if (!this.readyFired && !this.failed && (this.reducedMotion || this.intro >= 0.45)) {
        this.readyFired = true;
        this.canvas.dataset.ready = 'true';
        this.onReady();
      }
    } catch (error) {
      if (this.contextLost) return;
      this.reportError(this.describeError(error, '场景渲染中断。'));
    }
  }

  private clearAmbientDelay(): void {
    if (this.ambientDelayTimer !== 0) {
      window.clearTimeout(this.ambientDelayTimer);
      this.ambientDelayTimer = 0;
    }
  }

  private wake(preserveAmbient = false): void {
    if (!preserveAmbient) {
      this.clearAmbientDelay();
      this.ambientSince = null;
      this.ambientReady = false;
      this.sceneFrameBudget.resetAmbient();
    }
    if (this.disposed || this.failed || this.contextLost || document.hidden || this.rafHandle !== 0) return;
    if (!this.lastFrame) this.canvas.dataset.rendering = 'true';
    this.rafHandle = requestAnimationFrame(this.tick);
  }

  private stopLoop(): void {
    this.clearAmbientDelay();
    if (this.rafHandle !== 0) {
      cancelAnimationFrame(this.rafHandle);
      this.rafHandle = 0;
    }
    this.lastFrame = 0;
    this.lastDrawAt = 0;
    this.ambientSince = null;
    this.ambientReady = false;
    this.introActiveMs = 0;
    this.lastGestureAt = -Infinity;
    this.frameBudget.reset();
    this.sceneFrameBudget.reset();
    delete this.canvas.dataset.rendering;
  }
}
