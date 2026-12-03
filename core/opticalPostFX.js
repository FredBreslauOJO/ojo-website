import * as THREE from 'three-raw';
import { gsap } from 'gsap';

export function checkWebGLSupport() {
  try {
    const testCanvas = document.createElement('canvas');
    const gl = testCanvas.getContext('webgl2') || testCanvas.getContext('webgl');
    return Boolean(gl);
  } catch {
    return false;
  }
}

export const OPTICAL_CONFIG = {
  durationMs: 620,
  warpIntensity: 0.95,
  curvature: 1.45,
  zoomAmount: 0.14,
  chromaAmount: 0.85,
  textDepthZ: 220,

  rippleRadiusPx: 90,
  rippleStrength: 0.36,
  rippleReverb: 0.82,

  fallbackFadeOnly: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches || false,
};

const VERT_QUAD = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const FRAG_RIPPLE_SIM = /* glsl */ `
  precision highp float;
  varying vec2 vUv;

  uniform sampler2D tPrev;
  uniform vec2 uTexel;
  uniform vec2 uResolution;
  uniform vec2 uMousePx;
  uniform vec2 uPrevMousePx;
  uniform float uRadiusPx;
  uniform float uReverb;
  uniform float uPointerMoved;

  void main() {
    vec4 state = texture2D(tPrev, vUv);
    float nL = texture2D(tPrev, vUv - vec2(uTexel.x, 0.0)).r;
    float nR = texture2D(tPrev, vUv + vec2(uTexel.x, 0.0)).r;
    float nD = texture2D(tPrev, vUv - vec2(0.0, uTexel.y)).r;
    float nU = texture2D(tPrev, vUv + vec2(0.0, uTexel.y)).r;

    float avg = 0.25 * (nL + nR + nD + nU);
    float waveSpeed = mix(0.05, 0.42, uReverb);
    float damping = mix(0.66, 0.966, uReverb);

    float velH = (state.r - state.g) * damping;
    float nextH = (state.r + velH + (avg - state.r) * waveSpeed * 2.0) * damping;

    vec2 fragPx = vUv * uResolution;
    vec2 seg = uMousePx - uPrevMousePx;
    float segLenSq = dot(seg, seg);
    float tSeg = segLenSq > 0.001 ? clamp(dot(fragPx - uPrevMousePx, seg) / segLenSq, 0.0, 1.0) : 1.0;
    vec2 closestPx = uPrevMousePx + seg * tSeg;
    float distPx = length(fragPx - closestPx);

    float moveSpeed = sqrt(segLenSq);
    float speedFactor = clamp(moveSpeed / 24.0, 0.0, 1.35) * uPointerMoved;

    float rNorm = distPx / max(8.0, uRadiusPx);
    float brush = (rNorm < 1.0) ? pow(1.0 - rNorm * rNorm, 2.2) : 0.0;

    vec2 moveDir = moveSpeed > 0.01 ? (seg / moveSpeed) : vec2(0.0);
    float crestPhase = dot(fragPx - closestPx, moveDir) / max(10.0, uRadiusPx * 0.36);

    nextH += brush * speedFactor * (0.36 + 0.26 * sin(crestPhase * 3.14159265));
    nextH = clamp(nextH, -2.0, 2.0);
    if (abs(nextH) < 0.0004) nextH = 0.0;

    vec2 nextWake = state.ba * mix(0.62, 0.91, uReverb) + moveDir * (brush * speedFactor * 0.55);
    if (length(nextWake) < 0.0004) nextWake = vec2(0.0);

    gl_FragColor = vec4(nextH, state.r, clamp(nextWake, vec2(-2.0), vec2(2.0)));
  }
`;

const FRAG_OPTICAL_COMPOSITE = /* glsl */ `
  precision highp float;
  varying vec2 vUv;

  uniform sampler2D tFrom;
  uniform sampler2D tTo;
  uniform sampler2D tRipple;

  uniform vec2 uResolution;
  uniform vec2 uRippleTexel;
  uniform float uRippleStrength;

  uniform float uMix;
  uniform float uWarp;
  uniform float uCurvature;
  uniform float uZoomFrom;
  uniform float uZoomTo;
  uniform float uChroma;
  uniform float uDir;

  uniform int uFromToneMap;
  uniform float uFromExposure;
  uniform int uToToneMap;
  uniform float uToExposure;

  vec3 RRTAndODTFit(vec3 v) {
    vec3 a = v * (v + 0.0245786) - 0.000090537;
    vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
    return a / b;
  }

  vec3 applyACESToneMapping(vec3 color) {
    const mat3 ACESInputMat = mat3(
      0.59719, 0.07600, 0.02840,
      0.35458, 0.90834, 0.13383,
      0.04823, 0.01566, 0.83777
    );
    const mat3 ACESOutputMat = mat3(
       1.60475, -0.10208, -0.00327,
      -0.53108,  1.10813, -0.07276,
      -0.07367, -0.00605,  1.07602
    );
    color *= 1.0 / 0.6;
    color = ACESInputMat * color;
    color = RRTAndODTFit(color);
    color = ACESOutputMat * color;
    return clamp(color, 0.0, 1.0);
  }

  vec3 linearToSRGB(vec3 value) {
    return mix(
      pow(max(value, vec3(0.0)), vec3(0.41666)) * 1.055 - vec3(0.055),
      value * 12.92,
      vec3(lessThanEqual(value, vec3(0.0031308)))
    );
  }

  vec2 deformOpticalLens(vec2 uv, float warp, float curvature, float zoom, float dirSign) {
    vec2 c = uv - 0.5;
    float aspect = uResolution.x / max(1.0, uResolution.y);
    vec2 ca = c * vec2(aspect, 1.0);
    float maxR2 = 0.25 * aspect * aspect + 0.25;
    float r2 = dot(ca, ca) / maxR2;
    float r4 = r2 * r2;

    float persp = 1.0 + warp * 0.015 * dirSign * c.y * (1.0 - r2 * 0.5);
    float k1 = -warp * 0.28 * curvature;
    float k2 = -warp * 0.16 * curvature * curvature;
    float lensCurve = 1.0 + k1 * r2 + k2 * r4;

    float invZoom = 1.0 / (1.0 + max(-0.35, zoom));
    vec2 outUv = 0.5 + c * lensCurve * invZoom * persp;
    return clamp(outUv, vec2(0.001), vec2(0.999));
  }

  vec3 sampleScene(
    sampler2D tex,
    vec2 baseUv,
    float warp,
    float curvature,
    float zoom,
    float chroma,
    float dirSign,
    int toneMode,
    float exposure
  ) {
    vec2 lUv = deformOpticalLens(baseUv, warp, curvature, zoom, dirSign);
    vec2 c = lUv - 0.5;
    float aspect = uResolution.x / max(1.0, uResolution.y);
    float r2 = dot(c * vec2(aspect, 1.0), c * vec2(aspect, 1.0));

    float disp = chroma * (0.0035 + 0.026 * r2);
    vec2 shift = c * disp;

    float r = 0.65 * texture2D(tex, clamp(lUv - shift, 0.001, 0.999)).r
            + 0.35 * texture2D(tex, clamp(lUv - shift * 0.5, 0.001, 0.999)).r;
    float g = texture2D(tex, lUv).g;
    float b = 0.65 * texture2D(tex, clamp(lUv + shift, 0.001, 0.999)).b
            + 0.35 * texture2D(tex, clamp(lUv + shift * 0.5, 0.001, 0.999)).b;

    vec3 col = max(vec3(0.0), vec3(r, g, b)) * exposure;
    if (toneMode == 1) {
      col = applyACESToneMapping(col);
    } else {
      col = clamp(col, 0.0, 1.0);
    }
    return col;
  }

  void main() {
    vec2 uv = vUv;

    if (uRippleStrength > 0.001) {
      float hL = texture2D(tRipple, uv - vec2(uRippleTexel.x, 0.0)).r;
      float hR = texture2D(tRipple, uv + vec2(uRippleTexel.x, 0.0)).r;
      float hD = texture2D(tRipple, uv - vec2(0.0, uRippleTexel.y)).r;
      float hU = texture2D(tRipple, uv + vec2(0.0, uRippleTexel.y)).r;
      vec2 wake = texture2D(tRipple, uv).ba;

      vec2 grad = vec2(hR - hL, hU - hD);
      vec2 rippleOffset = (grad * 1.35 - wake * 0.018) * (uRippleStrength * 0.042);
      uv = clamp(uv + rippleOffset, vec2(0.001), vec2(0.999));
    }

    float rippleChroma = 0.0;
    if (uRippleStrength > 0.001) {
      float hCenter = abs(texture2D(tRipple, vUv).r);
      rippleChroma = hCenter * uRippleStrength * 0.14;
    }

    float totalChroma = uChroma + rippleChroma;

    vec3 colFrom = sampleScene(
      tFrom, uv, uWarp, uCurvature, uZoomFrom, totalChroma, uDir, uFromToneMap, uFromExposure
    );

    vec3 finalLinear = colFrom;
    if (uMix > 0.0005) {
      vec3 colTo = sampleScene(
        tTo, uv, uWarp, uCurvature, uZoomTo, totalChroma, -uDir, uToToneMap, uToExposure
      );
      finalLinear = mix(colFrom, colTo, uMix);
    }

    gl_FragColor = vec4(linearToSRGB(finalLinear), 1.0);
  }
`;

class OpticalPostFXEngine {
  constructor() {
    this.masterRenderer = null;
    this.rtFrom = null;
    this.rtTo = null;
    this.rippleA = null;
    this.rippleB = null;

    this.quadScene = new THREE.Scene();
    this.quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    this.stageSubmissions = new Map();
    this.activeStageId = 'hero';
    this.targetStageId = null;

    // Suporte a texturas DOM (Welcome Index / Páginas Institucionais) como origem ou destino
    this.customFromTex = null;
    this.customToTex = null;

    this.isTransitioning = false;
    this.isRunning = false;
    this.tl = null;

    this.anim = {
      warpNorm: 0,
      chromaNorm: 0,
      zoomFrom: 0,
      mix: 0,
      dir: 1,
    };

    this.mousePx = new THREE.Vector2(-9999, -9999);
    this.prevMousePx = new THREE.Vector2(-9999, -9999);
    this.pointerMovedFlag = 0;
    this.hasPointer = false;

    this.slowFrameStreak = 0;
    this.lastFrameTime = performance.now();
  }

  init(canvasEl, { startPaused = false } = {}) {
    if (this.masterRenderer) return;

    this.masterRenderer = new THREE.WebGLRenderer({
      canvas: canvasEl,
      antialias: false,
      powerPreference: 'high-performance',
      stencil: false,
      depth: false,
    });
    this.masterRenderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.masterRenderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.masterRenderer.toneMapping = THREE.NoToneMapping;
    this.masterRenderer.shadowMap.enabled = true;
    this.masterRenderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.masterRenderer.autoClear = true;

    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio, 2);

    const rtOpts = {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      colorSpace: THREE.LinearSRGBColorSpace,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: true,
      stencilBuffer: false,
      samples: OPTICAL_CONFIG.fallbackFadeOnly ? 0 : 4,
    };

    this.rtFrom = new THREE.WebGLRenderTarget(Math.floor(w * dpr), Math.floor(h * dpr), rtOpts);
    this.rtTo = new THREE.WebGLRenderTarget(Math.floor(w * dpr), Math.floor(h * dpr), rtOpts);

    const rippleSize = 256;
    const rippleOpts = {
      type: THREE.HalfFloatType,
      format: THREE.RGBAFormat,
      minFilter: THREE.LinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
      stencilBuffer: false,
    };
    this.rippleA = new THREE.WebGLRenderTarget(rippleSize, rippleSize, rippleOpts);
    this.rippleB = new THREE.WebGLRenderTarget(rippleSize, rippleSize, rippleOpts);

    this.rippleSimMat = new THREE.ShaderMaterial({
      vertexShader: VERT_QUAD,
      fragmentShader: FRAG_RIPPLE_SIM,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tPrev: { value: this.rippleA.texture },
        uTexel: { value: new THREE.Vector2(1 / rippleSize, 1 / rippleSize) },
        uResolution: { value: new THREE.Vector2(w, h) },
        uMousePx: { value: new THREE.Vector2(-9999, -9999) },
        uPrevMousePx: { value: new THREE.Vector2(-9999, -9999) },
        uRadiusPx: { value: OPTICAL_CONFIG.rippleRadiusPx },
        uReverb: { value: OPTICAL_CONFIG.rippleReverb },
        uPointerMoved: { value: 0 },
      },
    });

    this.compositeMat = new THREE.ShaderMaterial({
      vertexShader: VERT_QUAD,
      fragmentShader: FRAG_OPTICAL_COMPOSITE,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        tFrom: { value: this.rtFrom.texture },
        tTo: { value: this.rtTo.texture },
        tRipple: { value: this.rippleB.texture },
        uResolution: { value: new THREE.Vector2(w, h) },
        uRippleTexel: { value: new THREE.Vector2(1 / rippleSize, 1 / rippleSize) },
        uRippleStrength: { value: OPTICAL_CONFIG.rippleStrength },
        uMix: { value: 0 },
        uWarp: { value: 0 },
        uCurvature: { value: OPTICAL_CONFIG.curvature },
        uZoomFrom: { value: 0 },
        uZoomTo: { value: 0 },
        uChroma: { value: 0 },
        uDir: { value: 1 },
        uFromToneMap: { value: 0 },
        uFromExposure: { value: 1.0 },
        uToToneMap: { value: 0 },
        uToExposure: { value: 1.0 },
      },
    });

    this.quadMesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.compositeMat);
    this.quadMesh.frustumCulled = false;
    this.quadScene.add(this.quadMesh);

    this.onResize();
    window.addEventListener('resize', () => this.onResize());

    window.addEventListener(
      'pointermove',
      (e) => {
        if (!this.isRunning) return;
        const gx = e.clientX;
        const gy = window.innerHeight - e.clientY;
        if (!this.hasPointer) {
          this.prevMousePx.set(gx, gy);
          this.mousePx.set(gx, gy);
          this.hasPointer = true;
        } else {
          this.mousePx.set(gx, gy);
        }
        this.pointerMovedFlag = 1.0;
      },
      { passive: true }
    );

    if (!startPaused) {
      this.setActive(true);
    }
  }

  warmupStage(stageId) {
    if (!this.masterRenderer) return;
    this.quadMesh.material = this.rippleSimMat;
    this.masterRenderer.compile(this.quadScene, this.quadCam);
    this.quadMesh.material = this.compositeMat;
    this.masterRenderer.compile(this.quadScene, this.quadCam);
    this.renderStageToTarget(stageId, this.rtFrom);
    this.masterRenderer.setRenderTarget(null);
  }

  setActive(active) {
    const next = Boolean(active);
    if (next === this.isRunning) return;
    this.isRunning = next;
    if (this.isRunning) {
      this.lastFrameTime = performance.now();
      this.renderLoop();
    }
  }

  onResize() {
    if (!this.masterRenderer) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio, 2);

    this.masterRenderer.setPixelRatio(dpr);
    this.masterRenderer.setSize(w, h);

    const rtW = Math.max(2, Math.floor(w * dpr));
    const rtH = Math.max(2, Math.floor(h * dpr));
    this.rtFrom.setSize(rtW, rtH);
    this.rtTo.setSize(rtW, rtH);

    this.rippleSimMat.uniforms.uResolution.value.set(w, h);
    this.compositeMat.uniforms.uResolution.value.set(w, h);
  }

  submitStageFrame(stageId, scene, camera, virtualRenderer) {
    if (!stageId) return;
    this.stageSubmissions.set(stageId, { scene, camera, virtualRenderer });
  }

  renderStageToTarget(stageId, targetRT) {
    const sub = this.stageSubmissions.get(stageId);
    if (!sub || !this.masterRenderer) return { toneMode: 0, exposure: 1.0 };

    const { scene, camera, virtualRenderer } = sub;
    this.masterRenderer.shadowMap.enabled = Boolean(virtualRenderer.shadowMap?.enabled);
    this.masterRenderer.setRenderTarget(targetRT);

    if (scene.background instanceof THREE.Color) {
      this.masterRenderer.setClearColor(scene.background, 1.0);
    } else {
      this.masterRenderer.setClearColor(0x0d0f13, 1.0);
    }
    this.masterRenderer.clear(true, true, true);
    this.masterRenderer.render(scene, camera);

    const toneMode = virtualRenderer.toneMapping === THREE.ACESFilmicToneMapping ? 1 : 0;
    const exposure = virtualRenderer.toneMappingExposure ?? 1.0;
    return { toneMode, exposure };
  }

  /**
   * Executa a timeline cinematográfica Warp & Release entre quaisquer duas fontes visuais
   */
  _runOpticalTimeline({ fromTex, toTex, nextStageId, direction, onApexSwap, onComplete }) {
    if (this.isTransitioning) return false;

    this.isTransitioning = true;
    this.customFromTex = fromTex || null;
    this.customToTex = toTex || null;
    this.targetStageId = nextStageId || null;

    this.anim.dir = direction >= 0 ? 1 : -1;
    this.anim.warpNorm = 0;
    this.anim.chromaNorm = 0;
    this.anim.zoomFrom = 0;
    this.anim.mix = 0;

    this.tl?.kill();

    const finish = () => {
      if (nextStageId) this.activeStageId = nextStageId;
      this.targetStageId = null;
      this.customFromTex = null;
      this.customToTex = null;
      this.anim.warpNorm = 0;
      this.anim.chromaNorm = 0;
      this.anim.zoomFrom = 0;
      this.anim.mix = 0;
      this.isTransitioning = false;
      onComplete?.();
    };

    if (OPTICAL_CONFIG.fallbackFadeOnly) {
      let swapped = false;
      this.tl = gsap.timeline({
        onUpdate: () => {
          if (!swapped && this.anim.mix >= 0.5) {
            swapped = true;
            onApexSwap?.();
          }
        },
        onComplete: finish,
      });
      this.tl.to(this.anim, { mix: 1, duration: 0.36, ease: 'power1.inOut' }, 0);
      return true;
    }

    const dur = Math.max(0.28, OPTICAL_CONFIG.durationMs / 1000);
    const tApex = dur * 0.40;
    let apexTriggered = false;

    this.tl = gsap.timeline({ onComplete: finish });

    this.tl.to(this.anim, { warpNorm: 1.0, duration: tApex, ease: 'power3.in' }, 0);
    this.tl.to(this.anim, { zoomFrom: OPTICAL_CONFIG.zoomAmount, duration: dur * 0.54, ease: 'power2.in' }, 0);
    this.tl.to(this.anim, { chromaNorm: 1.0, duration: tApex, ease: 'power4.in' }, 0);
    this.tl.to(this.anim, { chromaNorm: 0.0, duration: dur * 0.26, ease: 'power3.out' }, tApex);

    this.tl.to(
      this.anim,
      {
        mix: 1.0,
        duration: dur * 0.22,
        ease: 'power2.inOut',
        onUpdate: () => {
          if (!apexTriggered && this.anim.mix >= 0.45) {
            apexTriggered = true;
            onApexSwap?.();
          }
        },
      },
      dur * 0.31
    );

    this.tl.to(this.anim, { warpNorm: 0.0, duration: dur - tApex, ease: 'expo.out' }, tApex);
    return true;
  }

  // Transição interna entre capítulos de HYPERBODY (Stage 3D -> Stage 3D)
  transitionTo(nextStageId, direction = 1, onApexSwap, onComplete) {
    if (nextStageId === this.activeStageId) return false;
    return this._runOpticalTimeline({ nextStageId, direction, onApexSwap, onComplete });
  }

  // Transição da Intro / Página Institucional para HYPERBODY (Texture -> Stage 3D)
  transitionTextureToStage(fromTex, nextStageId, direction = 1, onApexSwap, onComplete) {
    return this._runOpticalTimeline({ fromTex, nextStageId, direction, onApexSwap, onComplete });
  }

  // Transição de HYPERBODY para Página Institucional / Intro (Stage 3D -> Texture)
  transitionStageToTexture(fromStageId, toTex, direction = -1, onApexSwap, onComplete) {
    this.activeStageId = fromStageId;
    return this._runOpticalTimeline({ toTex, direction, onApexSwap, onComplete });
  }

  // Transição entre duas Páginas Institucionais / Intro (Texture -> Texture)
  transitionTextureToTexture(fromTex, toTex, direction = 1, onApexSwap, onComplete) {
    return this._runOpticalTimeline({ fromTex, toTex, direction, onApexSwap, onComplete });
  }

  setTargetTexture(toTex) {
    this.customToTex = toTex;
  }

  stepRipplePass() {
    if (OPTICAL_CONFIG.fallbackFadeOnly || OPTICAL_CONFIG.rippleStrength <= 0.001) {
      this.compositeMat.uniforms.uRippleStrength.value = 0;
      return;
    }

    const u = this.rippleSimMat.uniforms;
    u.tPrev.value = this.rippleA.texture;
    u.uMousePx.value.copy(this.mousePx);
    u.uPrevMousePx.value.copy(this.prevMousePx);
    u.uRadiusPx.value = OPTICAL_CONFIG.rippleRadiusPx;
    u.uReverb.value = OPTICAL_CONFIG.rippleReverb;
    u.uPointerMoved.value = this.pointerMovedFlag;

    this.quadMesh.material = this.rippleSimMat;
    this.masterRenderer.setRenderTarget(this.rippleB);
    this.masterRenderer.render(this.quadScene, this.quadCam);

    const temp = this.rippleA;
    this.rippleA = this.rippleB;
    this.rippleB = temp;

    this.prevMousePx.copy(this.mousePx);
    this.pointerMovedFlag = 0;

    this.compositeMat.uniforms.tRipple.value = this.rippleA.texture;
    this.compositeMat.uniforms.uRippleStrength.value = OPTICAL_CONFIG.rippleStrength;
  }

  renderLoop() {
    if (!this.isRunning || !this.masterRenderer) return;
    requestAnimationFrame(() => this.renderLoop());

    const now = performance.now();
    const dtMs = now - this.lastFrameTime;
    this.lastFrameTime = now;
    if (dtMs > 62 && dtMs < 400 && !this.isTransitioning) {
      this.slowFrameStreak++;
      if (this.slowFrameStreak > 55 && !OPTICAL_CONFIG.fallbackFadeOnly) {
        OPTICAL_CONFIG.fallbackFadeOnly = true;
      }
    } else {
      this.slowFrameStreak = Math.max(0, this.slowFrameStreak - 1);
    }

    this.stepRipplePass();

    // Origem: Textura DOM (se em transição de página) ou RenderTarget da cena 3D atual
    let fromTexObj = this.rtFrom.texture;
    let fromMeta = { toneMode: 0, exposure: 1.0 };

    if (this.isTransitioning && this.customFromTex) {
      fromTexObj = this.customFromTex;
    } else {
      fromMeta = this.renderStageToTarget(this.activeStageId, this.rtFrom);
    }

    // Destino: Textura DOM ou RenderTarget da cena 3D de destino
    let toTexObj = this.rtTo.texture;
    let toMeta = fromMeta;

    if (this.isTransitioning) {
      if (this.customToTex) {
        toTexObj = this.customToTex;
        toMeta = { toneMode: 0, exposure: 1.0 };
      } else if (this.targetStageId) {
        toMeta = this.renderStageToTarget(this.targetStageId, this.rtTo);
      }
    }

    const cu = this.compositeMat.uniforms;
    cu.tFrom.value = fromTexObj;
    cu.tTo.value = toTexObj;
    cu.uMix.value = this.isTransitioning ? this.anim.mix : 0.0;
    cu.uWarp.value = this.isTransitioning ? this.anim.warpNorm * OPTICAL_CONFIG.warpIntensity : 0.0;
    cu.uCurvature.value = OPTICAL_CONFIG.curvature;
    cu.uZoomFrom.value = this.isTransitioning ? this.anim.zoomFrom : 0.0;
    cu.uZoomTo.value = this.isTransitioning
      ? -OPTICAL_CONFIG.zoomAmount * 0.30 * this.anim.warpNorm
      : 0.0;
    cu.uChroma.value = this.isTransitioning
      ? this.anim.chromaNorm * OPTICAL_CONFIG.chromaAmount
      : 0.0;
    cu.uDir.value = this.anim.dir;

    cu.uFromToneMap.value = fromMeta.toneMode;
    cu.uFromExposure.value = fromMeta.exposure;
    cu.uToToneMap.value = toMeta.toneMode;
    cu.uToExposure.value = toMeta.exposure;

    this.quadMesh.material = this.compositeMat;
    this.masterRenderer.setRenderTarget(null);
    this.masterRenderer.render(this.quadScene, this.quadCam);
  }
}

export const opticalEngine = new OpticalPostFXEngine();

export class StageWebGLRenderer {
  constructor() {
    this.domElement = document.createElement('canvas');
    this.domElement.className = 'ojo-stage-hit-canvas';
    this.outputColorSpace = THREE.SRGBColorSpace;
    this.toneMapping = THREE.NoToneMapping;
    this.toneMappingExposure = 1.0;
    this.shadowMap = {
      enabled: false,
      type: THREE.PCFSoftShadowMap,
      autoUpdate: true,
      needsUpdate: false,
    };
    this._dpr = 1;
    this._stageId = null;
  }

  setPixelRatio(val) {
    this._dpr = val;
  }

  getPixelRatio() {
    return this._dpr;
  }

  setSize(w, h, updateStyle = true) {
    this.domElement.width = Math.max(1, Math.floor(w));
    this.domElement.height = Math.max(1, Math.floor(h));
    if (updateStyle) {
      this.domElement.style.width = `${w}px`;
      this.domElement.style.height = `${h}px`;
    }
  }

  getSize(target) {
    return target.set(this.domElement.width, this.domElement.height);
  }

  setClearColor() {}
  clear() {}
  dispose() {}

  render(scene, camera) {
    if (!this._stageId) {
      this._stageId = this.domElement.closest('[data-stage]')?.dataset.stage || null;
    }
    if (this._stageId) {
      opticalEngine.submitStageFrame(this._stageId, scene, camera, this);
    }
  }
}