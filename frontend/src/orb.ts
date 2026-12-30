import * as THREE from "three";
import type { AppState } from "./websocket-client";

// ── State colour palette ──────────────────────────────────────────────────────
const STATE_COLORS: Record<AppState, THREE.Color> = {
  idle: new THREE.Color(0.18, 0.05, 0.55),
  listening: new THREE.Color(0.0, 0.75, 0.55),
  thinking: new THREE.Color(0.9, 0.55, 0.0),
  speaking: new THREE.Color(0.05, 0.45, 1.0),
};

const STATE_GLOW: Record<AppState, string> = {
  idle: "rgba(70,20,200,0.35)",
  listening: "rgba(0,200,150,0.4)",
  thinking: "rgba(230,140,0,0.4)",
  speaking: "rgba(20,120,255,0.45)",
};

// ── GLSL shaders ─────────────────────────────────────────────────────────────
const VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uAudioLevel;
  uniform float uState;        // 0=idle 1=listening 2=thinking 3=speaking
  uniform vec3  uColor;
  uniform float uScale;        // pixels per world unit at distance 1

  attribute float aOffset;     // per-particle phase offset

  varying float vAlpha;
  varying vec3  vColor;

  // ── Value noise ──────────────────────────────────────────────────────────
  float hash(float n) { return fract(sin(n) * 43758.5453); }

  float noise3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float n = i.x + i.y * 157.0 + i.z * 113.0;
    return mix(
      mix(mix(hash(n+0.0),   hash(n+1.0),   f.x),
          mix(hash(n+157.0), hash(n+158.0), f.x), f.y),
      mix(mix(hash(n+113.0), hash(n+114.0), f.x),
          mix(hash(n+270.0), hash(n+271.0), f.x), f.y),
      f.z);
  }

  void main() {
    vec3 pos = position;
    float r   = length(pos);
    vec3  dir = normalize(pos);

    // ── Breathing noise ──────────────────────────────────────────────────
    float n = noise3(dir * 2.8 + uTime * 0.35 + aOffset * 0.15);
    float breathe = sin(uTime * 0.7 + aOffset * 6.2831) * 0.04;
    float disp = n * 0.22 + breathe;

    // ── Audio reactivity ─────────────────────────────────────────────────
    float audio = uAudioLevel * 0.5;

    // ── State effects ────────────────────────────────────────────────────
    float scale = 1.0;

    // Listening — expand & bubble
    if (uState > 0.5 && uState < 1.5) {
      scale = 1.12 + n * 0.08;
      disp += audio * 0.35;
    }

    // Thinking — slow spiral drift
    if (uState > 1.5 && uState < 2.5) {
      float angle = uTime * 2.5 + aOffset * 6.2831;
      pos.x += sin(angle) * 0.07 * n;
      pos.z += cos(angle) * 0.07 * n;
      scale = 1.08;
    }

    // Speaking — explosive expansion with audio
    if (uState > 2.5) {
      scale = 1.18 + audio * 0.55;
      disp += audio * 0.6;
    }

    pos = dir * (r + disp) * scale;

    vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);

    // ── Point size: bigger when audio is active ──────────────────────────
    // A size in world units, so the orb looks the same on every screen.
    float ptSize = 0.012 + n * 0.018 + uAudioLevel * 0.03;
    gl_PointSize  = ptSize * uScale / -mvPos.z;
    gl_Position   = projectionMatrix * mvPos;

    vAlpha = 0.35 + n * 0.65;
    vColor = uColor;
  }
`;

const FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  varying float vAlpha;
  varying vec3  vColor;

  void main() {
    vec2  coord = gl_PointCoord - vec2(0.5);
    float dist  = length(coord);
    if (dist > 0.5) discard;

    // Soft disc with inner glow
    float core = exp(-dist * 6.0);
    float edge = 1.0 - dist * 2.0;
    float alpha = edge * vAlpha + core * 0.55;

    vec3 color = vColor + core * vec3(0.5, 0.5, 0.8);
    gl_FragColor = vec4(color, clamp(alpha, 0.0, 1.0));
  }
`;

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Fibonacci-sphere distribution gives even coverage. */
function makeSpherePoints(count: number, radius: number) {
  const positions = new Float32Array(count * 3);
  const offsets   = new Float32Array(count);
  const phi       = Math.PI * (3 - Math.sqrt(5)); // golden angle

  for (let i = 0; i < count; i++) {
    const y     = 1 - (i / (count - 1)) * 2;
    const rr    = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = phi * i;
    positions[i * 3]     = Math.cos(theta) * rr * radius;
    positions[i * 3 + 1] = y * radius;
    positions[i * 3 + 2] = Math.sin(theta) * rr * radius;
    offsets[i]           = i / count;
  }
  return { positions, offsets };
}

// ── Orb class ─────────────────────────────────────────────────────────────────
export class Orb {
  private scene:    THREE.Scene;
  private camera:   THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;

  private outerMesh!: THREE.Points;
  private innerMesh!: THREE.Points;
  private glowMesh!:  THREE.Mesh;

  private outerUniforms!: Record<string, THREE.IUniform>;
  private innerUniforms!: Record<string, THREE.IUniform>;
  private glowMaterial!:  THREE.MeshBasicMaterial;

  private currentState: AppState = "idle";
  private targetColor  = STATE_COLORS.idle.clone();
  private currentColor = STATE_COLORS.idle.clone();

  private audioLevel  = 0;
  private clock       = new THREE.Clock();

  private canvas: HTMLCanvasElement;

  constructor(canvasId = "orb-canvas") {
    this.canvas = document.getElementById(canvasId) as HTMLCanvasElement;

    // ── Scene setup ────────────────────────────────────────────────────────
    this.scene    = new THREE.Scene();
    this.camera   = new THREE.PerspectiveCamera(60, 1, 0.1, 100);
    this.camera.position.z = 3.2;

    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: true,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setClearColor(0x000000, 0);

    this._buildOrb();
    this._buildGlow();
    this._resize();
    window.addEventListener("resize", () => this._resize());
  }

  private _makeUniforms(color: THREE.Color): Record<string, THREE.IUniform> {
    return {
      uTime:       { value: 0 },
      uAudioLevel: { value: 0 },
      uState:      { value: 0 },
      uColor:      { value: color.clone() },
      uScale:      { value: 600 },
    };
  }

  private _buildOrb(): void {
    const color = STATE_COLORS.idle.clone();

    // Outer shell — 6 000 particles
    const { positions: op, offsets: oo } = makeSpherePoints(6000, 1.0);
    const outerGeo = new THREE.BufferGeometry();
    outerGeo.setAttribute("position", new THREE.BufferAttribute(op, 3));
    outerGeo.setAttribute("aOffset",  new THREE.BufferAttribute(oo, 1));

    this.outerUniforms = this._makeUniforms(color);
    const outerMat = new THREE.ShaderMaterial({
      vertexShader:   VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      uniforms:       this.outerUniforms,
      transparent:    true,
      depthWrite:     false,
      blending:       THREE.AdditiveBlending,
    });

    this.outerMesh = new THREE.Points(outerGeo, outerMat);
    this.scene.add(this.outerMesh);

    // Inner core — 2 000 particles at smaller radius
    const { positions: ip, offsets: io } = makeSpherePoints(2000, 0.62);
    const innerGeo = new THREE.BufferGeometry();
    innerGeo.setAttribute("position", new THREE.BufferAttribute(ip, 3));
    innerGeo.setAttribute("aOffset",  new THREE.BufferAttribute(io, 1));

    this.innerUniforms = this._makeUniforms(color);
    const innerMat = new THREE.ShaderMaterial({
      vertexShader:   VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      uniforms:       this.innerUniforms,
      transparent:    true,
      depthWrite:     false,
      blending:       THREE.AdditiveBlending,
    });

    this.innerMesh = new THREE.Points(innerGeo, innerMat);
    this.scene.add(this.innerMesh);
  }

  private _buildGlow(): void {
    // Soft billboard plane behind the orb for ambient glow
    const geo = new THREE.PlaneGeometry(5, 5);
    // Fades to nothing before the edge, or the plane shows up as a square.
    const size = 128;
    const fade = document.createElement("canvas");
    fade.width = fade.height = size;
    const ctx = fade.getContext("2d")!;
    const gradient = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    gradient.addColorStop(0, "#fff");
    gradient.addColorStop(1, "#000");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);

    this.glowMaterial = new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(fade),
      color: 0x4414c8,
      transparent: true,
      opacity: 0.12,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.glowMesh = new THREE.Mesh(geo, this.glowMaterial);
    this.glowMesh.position.z = -1.5;
    this.scene.add(this.glowMesh);
  }

  private _resize(): void {
    const container = this.canvas.parentElement!;
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (!w || !h) return;
    this.camera.aspect = w / h;
    // Step back when the area is narrow, so the sides are not cut off.
    this.camera.position.z = 3.6 / Math.min(1, this.camera.aspect);
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);

    const halfFov = THREE.MathUtils.degToRad(this.camera.fov / 2);
    const scale = (h * this.renderer.getPixelRatio()) / (2 * Math.tan(halfFov));
    this.outerUniforms["uScale"].value = scale;
    this.innerUniforms["uScale"].value = scale;
  }

  // ── Public API ────────────────────────────────────────────────────────────

  setState(state: AppState): void {
    this.currentState = state;
    this.targetColor  = STATE_COLORS[state].clone();

    // Update glow CSS on the canvas container
    const glowDiv = document.getElementById("orb-glow");
    if (glowDiv) {
      glowDiv.style.background = `radial-gradient(circle, ${STATE_GLOW[state]} 0%, transparent 70%)`;
    }
  }

  setAudioLevel(level: number): void {
    this.audioLevel = Math.min(1, Math.max(0, level));
  }

  render(): void {
    const t = this.clock.getElapsedTime();

    // Lerp colour toward target
    this.currentColor.lerp(this.targetColor, 0.04);

    const stateIndex = ["idle", "listening", "thinking", "speaking"].indexOf(this.currentState);

    // Update outer uniforms
    this.outerUniforms["uTime"].value       = t;
    this.outerUniforms["uAudioLevel"].value = this.audioLevel;
    this.outerUniforms["uState"].value      = stateIndex;
    this.outerUniforms["uColor"].value.copy(this.currentColor);

    // Update inner uniforms (offset time slightly for depth)
    this.innerUniforms["uTime"].value       = t + 1.2;
    this.innerUniforms["uAudioLevel"].value = this.audioLevel;
    this.innerUniforms["uState"].value      = stateIndex;
    this.innerUniforms["uColor"].value.copy(
      this.currentColor.clone().multiplyScalar(1.6)
    );

    // Slow global rotation
    this.outerMesh.rotation.y = t * 0.07;
    this.outerMesh.rotation.x = Math.sin(t * 0.04) * 0.15;
    this.innerMesh.rotation.y = -t * 0.12;

    // Glow plane brightness scales with audio
    this.glowMaterial.opacity = 0.08 + this.audioLevel * 0.2;
    this.glowMaterial.color.copy(this.currentColor);

    this.renderer.render(this.scene, this.camera);
  }
}
