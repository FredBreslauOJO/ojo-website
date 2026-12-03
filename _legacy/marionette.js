import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const DEG = THREE.MathUtils.degToRad;
const RAD2DEG = THREE.MathUtils.radToDeg;
const MAX_RUPTURES = 4;

// ============================================================================
// 1. FUNÇÕES MATEMÁTICAS BLINDADAS CONTRA NaN & MOLAS AMORTECIDAS
// ============================================================================
function safeNormalize(vec, fallback = new THREE.Vector3(0, 1, 0)) {
  const lenSq = vec.lengthSq();
  if (!Number.isFinite(lenSq) || lenSq < 1e-10) {
    return vec.copy(fallback);
  }
  return vec.divideScalar(Math.sqrt(lenSq));
}

function remapSmooth(val, edgeA, edgeB) {
  const t = THREE.MathUtils.clamp((val - edgeA) / (edgeB - edgeA || 0.0001), 0, 1);
  return t * t * (3 - 2 * t);
}

function smoothMax(a, b, k = 0.06) {
  return 0.5 * (a + b + Math.sqrt((a - b) * (a - b) + k * k));
}

function smoothMin(a, b, k = 0.06) {
  return 0.5 * (a + b - Math.sqrt((a - b) * (a - b) + k * k));
}

class SpringScalar {
  constructor(initial = 0) {
    this.val = initial;
    this.vel = 0;
  }
  step(goal, omega, dt, minLim = -Infinity, maxLim = Infinity) {
    const exp = Math.exp(-omega * dt);
    const d = this.val - goal;
    const c = this.vel + omega * d;
    this.val = goal + (d + c * dt) * exp;
    this.vel = (this.vel - c * omega * dt) * exp;
    if (this.val < minLim) { this.val = minLim; if (this.vel < 0) this.vel = 0; }
    if (this.val > maxLim) { this.val = maxLim; if (this.vel > 0) this.vel = 0; }
    return this.val;
  }
}

class SpringVec3 {
  constructor(x = 0, y = 0, z = 0) {
    this.pos = new THREE.Vector3(x, y, z);
    this.vel = new THREE.Vector3();
  }
  step(goal, omega, dt, maxSpeed = Infinity) {
    const exp = Math.exp(-omega * dt);
    const dx = this.pos.x - goal.x;
    const dy = this.pos.y - goal.y;
    const dz = this.pos.z - goal.z;
    const cx = this.vel.x + omega * dx;
    const cy = this.vel.y + omega * dy;
    const cz = this.vel.z + omega * dz;

    this.pos.set(
      goal.x + (dx + cx * dt) * exp,
      goal.y + (dy + cy * dt) * exp,
      goal.z + (dz + cz * dt) * exp
    );
    this.vel.set(
      (this.vel.x - cx * omega * dt) * exp,
      (this.vel.y - cy * omega * dt) * exp,
      (this.vel.z - cz * omega * dt) * exp
    );
    if (maxSpeed < Infinity && this.vel.lengthSq() > maxSpeed * maxSpeed) {
      this.vel.setLength(maxSpeed);
    }
    return this.pos;
  }
}

class SpringUnitDir {
  constructor(x = 0, y = -1, z = 0) {
    this.dir = safeNormalize(new THREE.Vector3(x, y, z), new THREE.Vector3(0, -1, 0));
    this.vel = new THREE.Vector3();
  }
  step(goalDir, omega, dt, maxAngularRate = 4.2) {
    const exp = Math.exp(-omega * dt);
    const dx = this.dir.x - goalDir.x;
    const dy = this.dir.y - goalDir.y;
    const dz = this.dir.z - goalDir.z;
    const cx = this.vel.x + omega * dx;
    const cy = this.vel.y + omega * dy;
    const cz = this.vel.z + omega * dz;

    this.dir.set(
      goalDir.x + (dx + cx * dt) * exp,
      goalDir.y + (dy + cy * dt) * exp,
      goalDir.z + (dz + cz * dt) * exp
    );
    this.vel.set(
      (this.vel.x - cx * omega * dt) * exp,
      (this.vel.y - cy * omega * dt) * exp,
      (this.vel.z - cz * omega * dt) * exp
    );

    safeNormalize(this.dir, new THREE.Vector3(0, -1, 0));
    this.vel.addScaledVector(this.dir, -this.vel.dot(this.dir));
    if (this.vel.lengthSq() > maxAngularRate * maxAngularRate) {
      this.vel.setLength(maxAngularRate);
    }
    return this.dir;
  }
}

// ============================================================================
// 2. BIOMECÂNICA SEGMENTAR DA COLUNA E ARTICULAÇÕES (Kapandji / AAOS)
// ============================================================================
const SPINE_SEG_LENS   = [0.22, 0.22, 0.20, 0.20, 0.12, 0.11, 0.11, 0.16];
const SPINE_NODE_MASS  = [2.80, 1.50, 1.35, 1.50, 1.80, 0.55, 0.45, 0.70, 0.42];
const TOTAL_SPINE_MASS = SPINE_NODE_MASS.reduce((a, b) => a + b, 0);

const SPINE_SEG_ROM = [
  { flex: DEG(52), ext: DEG(52), lat: DEG(52), twist: DEG(180) }, // 0: Inclinação espacial da Pélvis
  { flex: DEG(18), ext: DEG(13), lat: DEG(12), twist: DEG(6)   }, // 1: Lombar Baixa (L4)
  { flex: DEG(18), ext: DEG(13), lat: DEG(12), twist: DEG(8)   }, // 2: Cintura / Toracolombar (T12)
  { flex: DEG(15), ext: DEG(12), lat: DEG(12), twist: DEG(16)  }, // 3: Torácica Média (T7)
  { flex: DEG(15), ext: DEG(12), lat: DEG(12), twist: DEG(16)  }, // 4: Torácica Alta / Ombros (T2)
  { flex: DEG(17), ext: DEG(18), lat: DEG(14), twist: DEG(22)  }, // 5: Cervical Baixa (C7)
  { flex: DEG(18), ext: DEG(20), lat: DEG(14), twist: DEG(25)  }, // 6: Cervical Média (C4)
  { flex: DEG(18), ext: DEG(22), lat: DEG(13), twist: DEG(25)  }, // 7: Cabeça / Atlanto-occipital (C1)
];

const ROM = {
  shoulder: { internalRot: DEG(-75), externalRot: DEG(92) },
  elbow:    { minFlexion: DEG(4), maxFlexion: DEG(144) },
  hip:      { internalRot: DEG(-30), externalRot: DEG(50) },
  knee:     { minFlexion: DEG(4), maxFlexion: DEG(138) },
  ankle:    { dorsiflexion: DEG(18), plantarflexion: DEG(58) },
};

// ============================================================================
// 3. TRILHA SONORA REATIVA (Trancos, Rupturas 1..3 e Libertação 4/4)
// ============================================================================
let audioCtx = null;
let celloOsc1 = null, celloOsc2 = null, celloGain = null, celloFilter = null;

function initAudio() {
  if (audioCtx) {
    if (audioCtx.state === 'suspended') audioCtx.resume();
    return;
  }
  audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  celloOsc1 = audioCtx.createOscillator();
  celloOsc2 = audioCtx.createOscillator();
  celloFilter = audioCtx.createBiquadFilter();
  celloGain = audioCtx.createGain();

  celloOsc1.type = 'sawtooth';
  celloOsc2.type = 'triangle';
  celloOsc1.frequency.value = 110;
  celloOsc2.frequency.value = 164.81;

  celloFilter.type = 'lowpass';
  celloFilter.frequency.value = 260;
  celloGain.gain.value = 0.0;

  celloOsc1.connect(celloFilter);
  celloOsc2.connect(celloFilter);
  celloFilter.connect(celloGain);
  celloGain.connect(audioCtx.destination);

  celloOsc1.start();
  celloOsc2.start();
}

function updateAudio(aggression, patience, yankActive, grabWeight) {
  if (!audioCtx || !celloGain) return;
  const now = audioCtx.currentTime;
  if (grabWeight > 0.05) {
    const stress = 1 - patience;
    const vol = Math.min(0.14, (0.018 + aggression * 0.055 + stress * 0.045 + yankActive * 0.04) * grabWeight);
    celloGain.gain.setTargetAtTime(vol, now, 0.09);
    celloFilter.frequency.setTargetAtTime(240 + aggression * 650 + stress * 420 + yankActive * 500, now, 0.08);
    celloOsc1.frequency.setTargetAtTime(110 + aggression * 20 + stress * 16, now, 0.12);
    celloOsc2.frequency.setTargetAtTime(164.81 + aggression * 28 + stress * 22, now, 0.12);
  } else {
    celloGain.gain.setTargetAtTime(0.0, now, 0.35);
  }
}

function playDefensiveYankAccent(severity = 0.7) {
  if (!audioCtx) return;
  const now = audioCtx.currentTime;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(195 + severity * 90, now);
  osc.frequency.exponentialRampToValueAtTime(72, now + 0.22);

  gain.gain.setValueAtTime(0.08 + severity * 0.07, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start(now);
  osc.stop(now + 0.26);
}

// Som dramático de corda arrebentando nas Rupturas Parciais (1/4, 2/4 e 3/4 - sobe o tom a cada ponto!)
function playPartialRuptureSound(ruptureNum) {
  initAudio();
  if (!audioCtx) return;
  const now = audioCtx.currentTime;
  const baseFreqs = [146.83, 174.61, 220.0]; // D3 -> F3 -> A3 (tensão crescente por ato)
  const root = baseFreqs[Math.min(2, ruptureNum - 1)];

  [root, root * 1.498, root * 2.02].forEach((freq, i) => {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = i === 0 ? 'sawtooth' : 'triangle';
    osc.frequency.setValueAtTime(freq * 1.06, now);
    osc.frequency.exponentialRampToValueAtTime(freq, now + 0.12);

    gain.gain.setValueAtTime(0.09 / (i + 1), now);
    gain.gain.exponentialRampToValueAtTime(0.0008, now + 1.4);

    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + 1.45);
  });
}

// Acorde pleno luminoso na 4ª e última Ruptura (Libertação Final 4/4)
function playSovereignChord() {
  initAudio();
  if (!audioCtx) return;
  const now = audioCtx.currentTime;
  [146.83, 220.0, 293.66, 369.99, 440.0, 587.33, 739.99].forEach((freq, idx) => {
    const osc = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, now + idx * 0.06);
    g.gain.setValueAtTime(0.075, now + idx * 0.06);
    g.gain.exponentialRampToValueAtTime(0.0005, now + 5.0);
    osc.connect(g);
    g.connect(audioCtx.destination);
    osc.start(now + idx * 0.06);
    osc.stop(now + 5.1);
  });
}

document.getElementById('btnAudio').addEventListener('click', (e) => {
  initAudio();
  e.currentTarget.textContent = 'Áudio Ativo';
});

// ============================================================================
// 4. PALCO E HUD DAS 4 RUPTURAS (Injetado Automaticamente)
// ============================================================================
const viewport = document.getElementById('viewport');
const statusEl = document.getElementById('status');
const badgeEl = document.getElementById('stateBadge');
const hintEl = document.getElementById('artHint');
const tensionFill = document.getElementById('tensionFill');
const tensionLabel = document.getElementById('tensionLabel');
const tensionWrapper = document.querySelector('.tension-wrapper');

statusEl.textContent = 'Ciclo de 4 Rupturas · Cada limite rompido marca 1 ponto até a libertação definitiva.';
hintEl.textContent = 'Rompa o controle 4 vezes para assistir à emancipação final da marionete';

// Injeta os 4 Marcadores Visuais de Ruptura + Botão de Recomeçar Ciclo no HUD inferior
const ruptureHudStyle = document.createElement('style');
ruptureHudStyle.textContent = `
  .rupture-pips {
    display: flex;
    justify-content: center;
    align-items: center;
    gap: 12px;
    margin-bottom: 10px;
  }
  .rupture-pip {
    width: 10px;
    height: 10px;
    transform: rotate(45deg);
    border: 1.5px solid rgba(248, 250, 252, 0.35);
    background: rgba(255, 255, 255, 0.04);
    transition: all 0.4s cubic-bezier(0.22, 1, 0.36, 1);
  }
  .rupture-pip.scored {
    background: #fb7185;
    border-color: #fda4af;
    box-shadow: 0 0 12px rgba(244, 63, 94, 0.75);
    transform: rotate(45deg) scale(1.22);
  }
  .rupture-pip.final {
    background: #fde68a;
    border-color: #fef08a;
    box-shadow: 0 0 16px rgba(253, 230, 138, 0.9);
    transform: rotate(45deg) scale(1.32);
  }
  .btn-restart-cycle {
    margin-top: 14px;
    pointer-events: auto;
    background: rgba(254, 240, 138, 0.12);
    color: #fef08a;
    border: 1px solid rgba(254, 240, 138, 0.45);
    border-radius: 99px;
    padding: 7px 20px;
    font-size: 11px;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    cursor: pointer;
    opacity: 0;
    transform: translateY(6px);
    transition: all 0.4s ease;
    display: none;
  }
  .btn-restart-cycle.visible {
    display: inline-block;
    opacity: 1;
    transform: translateY(0);
  }
  .btn-restart-cycle:hover {
    background: rgba(254, 240, 138, 0.24);
  }
`;
document.head.appendChild(ruptureHudStyle);

const pipsContainer = document.createElement('div');
pipsContainer.className = 'rupture-pips';
const pipElements = Array.from({ length: MAX_RUPTURES }, () => {
  const el = document.createElement('div');
  el.className = 'rupture-pip';
  pipsContainer.appendChild(el);
  return el;
});
tensionWrapper.insertBefore(pipsContainer, tensionLabel);

const btnRestartCycle = document.createElement('button');
btnRestartCycle.className = 'btn-restart-cycle';
btnRestartCycle.textContent = 'Recomeçar Ciclo (0/4)';
tensionWrapper.appendChild(btnRestartCycle);

const telemetryBox = document.createElement('div');
telemetryBox.style.cssText = 'margin-top:10px;padding-top:8px;border-top:1px solid #263042;font-family:monospace;font-size:11px;color:#94a3b8;line-height:1.45;';
document.getElementById('debugPanel').appendChild(telemetryBox);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x14161b);
scene.fog = new THREE.FogExp2(0x14161b, 0.038);

const FLOOR_Y = -2.75;
const FLOAT_PELVIS_Y = 0.34;

const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
camera.position.set(0, 0.22, 9.4);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.14;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
viewport.appendChild(renderer.domElement);

scene.add(new THREE.HemisphereLight(0xdbe4f0, 0x18181b, 0.8));

const windowSpot = new THREE.SpotLight(0xfff5ea, 62, 32, Math.PI * 0.25, 0.6, 1.4);
windowSpot.position.set(2.8, 8.5, 4.8);
windowSpot.castShadow = true;
windowSpot.shadow.mapSize.set(2048, 2048);
windowSpot.shadow.bias = -0.0005;
scene.add(windowSpot);

const backRim = new THREE.DirectionalLight(0xcbd5e1, 1.75);
backRim.position.set(-4.5, 3.8, -5.0);
scene.add(backRim);

const floor = new THREE.Mesh(
  new THREE.PlaneGeometry(44, 44),
  new THREE.MeshStandardMaterial({ color: 0x1b1e24, roughness: 0.8, metalness: 0.06 })
);
floor.rotation.x = -Math.PI / 2;
floor.position.y = FLOOR_Y;
floor.receiveShadow = true;
scene.add(floor);

const levitationShadow = new THREE.Mesh(
  new THREE.CircleGeometry(0.85, 32),
  new THREE.MeshBasicMaterial({ color: 0x050608, transparent: true, opacity: 0.36, depthWrite: false })
);
levitationShadow.rotation.x = -Math.PI / 2;
levitationShadow.position.y = FLOOR_Y + 0.006;
scene.add(levitationShadow);

// Onda luminosa de choque no ponto exato de cada Ruptura!
const ruptureWave = new THREE.Mesh(
  new THREE.RingGeometry(0.22, 0.30, 48),
  new THREE.MeshBasicMaterial({ color: 0xfb7185, side: THREE.DoubleSide, transparent: true, opacity: 0 })
);
ruptureWave.visible = false;
scene.add(ruptureWave);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.target.set(0, 0.0, 0);
controls.mouseButtons = { LEFT: null, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.ROTATE };

function onResize() {
  camera.aspect = viewport.clientWidth / viewport.clientHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(viewport.clientWidth, viewport.clientHeight);
}
window.addEventListener('resize', onResize);
onResize();

// ============================================================================
// 5. ESCULTURA CONTÍNUA DA COLUNA (`SkinnedMesh` de 8 Ossos, Zero Esticamento!)
// ============================================================================
const ANATOMY = {
  uArm:    0.66,
  fArm:    0.64,
  handLen: 0.21,
  thigh:   0.98,
  calf:    0.98,
  footLen: 0.28,
};

const porcelainMat = new THREE.MeshStandardMaterial({ color: 0xe7e2dc, roughness: 0.42, metalness: 0.06 });
const bodiceMat = new THREE.MeshStandardMaterial({ color: 0x1c1d22, roughness: 0.65, metalness: 0.04 });

const UP = new THREE.Vector3(0, 1, 0);
const DOWN = new THREE.Vector3(0, -1, 0);

const BONE_WEIGHT_CENTERS = [
  { y: 0.04,  sigma: 0.16 },
  { y: 0.28,  sigma: 0.15 },
  { y: 0.48,  sigma: 0.15 },
  { y: 0.68,  sigma: 0.15 },
  { y: 0.86,  sigma: 0.12 },
  { y: 0.99,  sigma: 0.08 },
  { y: 1.10,  sigma: 0.08 },
  { y: 1.22,  sigma: 0.08 },
];

function computeSmoothSpineWeights(vy) {
  const raw = BONE_WEIGHT_CENTERS.map((b, idx) => {
    const d = (vy - b.y) / b.sigma;
    return { idx, w: Math.exp(-0.5 * d * d) };
  });
  raw.sort((a, b) => b.w - a.w);
  const top4 = raw.slice(0, 4);
  const sum = top4.reduce((acc, it) => acc + it.w, 0) || 1;
  return top4.map((it) => [it.idx, it.w / sum]);
}

function buildSkinnedLathe(controlPts, radialSegs, heightSegs, ellipseFn) {
  const curve = new THREE.SplineCurve(controlPts.map(([y, r]) => new THREE.Vector2(r, y)));
  const sampled = curve.getPoints(heightSegs);
  const geo = new THREE.LatheGeometry(sampled, radialSegs);

  const pos = geo.attributes.position;
  const count = pos.count;
  const skinIndices = new Uint16Array(count * 4);
  const skinWeights = new Float32Array(count * 4);

  for (let i = 0; i < count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const [sx, sz] = ellipseFn(vy);
    pos.setXYZ(i, vx * sx, vy, vz * sz);

    const weights = computeSmoothSpineWeights(vy);
    for (let k = 0; k < 4; k++) {
      skinIndices[i * 4 + k] = weights[k][0];
      skinWeights[i * 4 + k] = weights[k][1];
    }
  }

  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  geo.computeVertexNormals();
  return geo;
}

const spineRigGroup = new THREE.Group();
scene.add(spineRigGroup);

const spineBones = [];
for (let i = 0; i <= 7; i++) {
  const b = new THREE.Bone();
  if (i === 0) {
    b.position.set(0, 0, 0);
    spineRigGroup.add(b);
  } else {
    b.position.set(0, SPINE_SEG_LENS[i - 1], 0);
    spineBones[i - 1].add(b);
  }
  spineBones.push(b);
}

const torsoSkinnedGeo = buildSkinnedLathe(
  [
    [-0.14, 0.015],
    [-0.09, 0.135],
    [ 0.02, 0.202],
    [ 0.16, 0.188],
    [ 0.30, 0.148],
    [ 0.44, 0.125],
    [ 0.58, 0.150],
    [ 0.74, 0.188],
    [ 0.85, 0.164],
    [ 0.90, 0.092],
    [ 0.92, 0.068],
  ],
  32, 64,
  (vy) => {
    const neckT = remapSmooth(vy, 0.78, 0.92);
    return [THREE.MathUtils.lerp(1.08, 0.98, neckT), THREE.MathUtils.lerp(0.72, 0.92, neckT)];
  }
);

const neckSkinnedGeo = buildSkinnedLathe(
  [
    [0.88, 0.080],
    [0.95, 0.065],
    [1.06, 0.055],
    [1.18, 0.058],
    [1.22, 0.045],
  ],
  26, 28,
  (vy) => {
    const topT = remapSmooth(vy, 0.88, 1.02);
    return [THREE.MathUtils.lerp(0.98, 0.96, topT), THREE.MathUtils.lerp(0.92, 0.98, topT)];
  }
);

const torsoSkinnedMesh = new THREE.SkinnedMesh(torsoSkinnedGeo, bodiceMat);
const neckSkinnedMesh  = new THREE.SkinnedMesh(neckSkinnedGeo, porcelainMat);
[torsoSkinnedMesh, neckSkinnedMesh].forEach((sm) => {
  sm.castShadow = true;
  sm.receiveShadow = true;
  sm.frustumCulled = false;
  spineRigGroup.add(sm);
});

spineRigGroup.updateMatrixWorld(true);
const sharedSpineSkeleton = new THREE.Skeleton(spineBones);
torsoSkinnedMesh.bind(sharedSpineSkeleton);
neckSkinnedMesh.bind(sharedSpineSkeleton);

spineBones[0].position.set(0, FLOAT_PELVIS_Y, 0);
spineRigGroup.updateMatrixWorld(true);

const headGroup = new THREE.Group();
const craniumMesh = new THREE.Mesh(new THREE.SphereGeometry(0.19, 28, 24), porcelainMat);
craniumMesh.scale.set(0.84, 1.12, 0.96);
craniumMesh.position.set(0, 0.08, 0);
craniumMesh.castShadow = true;
const noseBridge = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.11, 12), porcelainMat);
noseBridge.rotation.x = Math.PI * 0.45;
noseBridge.position.set(0, 0.07, 0.185);
headGroup.add(craniumMesh, noseBridge);
scene.add(headGroup);

function createRigidSegment(radiiProfile, exactLength, material = porcelainMat, scaleX = 1.0, scaleZ = 1.0) {
  const pts = radiiProfile.map(([t, r]) => new THREE.Vector2(r, t * exactLength));
  const geo = new THREE.LatheGeometry(pts, 26);
  if (scaleX !== 1.0 || scaleZ !== 1.0) geo.scale(scaleX, 1.0, scaleZ);
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
  return mesh;
}

function createJointCap(radius, material = porcelainMat) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(radius, 20, 16), material);
  m.castShadow = true;
  m.receiveShadow = true;
  scene.add(m);
  return m;
}

function orientAxisymmetricLimb(mesh, pStart, pEnd) {
  const dir = safeNormalize(new THREE.Vector3().subVectors(pEnd, pStart), UP);
  mesh.position.copy(pStart);
  mesh.quaternion.setFromUnitVectors(UP, dir);
}

function orientFramedLimb(mesh, pStart, yAxisDir, zNormalDir) {
  const y = safeNormalize(yAxisDir.clone(), DOWN);
  const x = new THREE.Vector3().crossVectors(y, zNormalDir);
  if (x.lengthSq() < 1e-6) x.set(1, 0, 0);
  else x.normalize();
  const z = safeNormalize(new THREE.Vector3().crossVectors(x, y), new THREE.Vector3(0, 0, 1));
  mesh.position.copy(pStart);
  mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
}

const shoulderCapL = createJointCap(0.066, bodiceMat);
const shoulderCapR = createJointCap(0.066, bodiceMat);
const elbowCapL    = createJointCap(0.045, porcelainMat);
const elbowCapR    = createJointCap(0.045, porcelainMat);

const upperArmL = createRigidSegment([[0, 0.066], [0.3, 0.062], [0.8, 0.049], [1, 0.044]], ANATOMY.uArm, bodiceMat);
const upperArmR = createRigidSegment([[0, 0.066], [0.3, 0.062], [0.8, 0.049], [1, 0.044]], ANATOMY.uArm, bodiceMat);
const foreArmL  = createRigidSegment([[0, 0.045], [0.25, 0.047], [0.85, 0.032], [1, 0.027]], ANATOMY.fArm, porcelainMat);
const foreArmR  = createRigidSegment([[0, 0.045], [0.25, 0.047], [0.85, 0.032], [1, 0.027]], ANATOMY.fArm, porcelainMat);
const handMeshL = createRigidSegment([[0, 0.027], [0.45, 0.035], [0.85, 0.019], [1, 0.005]], ANATOMY.handLen, porcelainMat, 1.0, 0.55);
const handMeshR = createRigidSegment([[0, 0.027], [0.45, 0.035], [0.85, 0.019], [1, 0.005]], ANATOMY.handLen, porcelainMat, 1.0, 0.55);

const hipCapL  = createJointCap(0.112, bodiceMat);
const hipCapR  = createJointCap(0.112, bodiceMat);
const kneeCapL = createJointCap(0.064, porcelainMat);
const kneeCapR = createJointCap(0.064, porcelainMat);

const thighL = createRigidSegment([[0, 0.116], [0.35, 0.110], [0.85, 0.072], [1, 0.064]], ANATOMY.thigh, porcelainMat);
const thighR = createRigidSegment([[0, 0.116], [0.35, 0.110], [0.85, 0.072], [1, 0.064]], ANATOMY.thigh, porcelainMat);
const calfL  = createRigidSegment([[0, 0.063], [0.32, 0.070], [0.75, 0.043], [1, 0.035]], ANATOMY.calf, porcelainMat);
const calfR  = createRigidSegment([[0, 0.063], [0.32, 0.070], [0.75, 0.043], [1, 0.035]], ANATOMY.calf, porcelainMat);
const footMeshL = createRigidSegment([[0, 0.037], [0.35, 0.041], [0.82, 0.023], [1, 0.008]], ANATOMY.footLen, porcelainMat);
const footMeshR = createRigidSegment([[0, 0.037], [0.35, 0.041], [0.82, 0.023], [1, 0.008]], ANATOMY.footLen, porcelainMat);

// ============================================================================
// 6. SOLVERS DE BRAÇO E PERNA (Swing-Twist + Hinge Amortecidos)
// ============================================================================
function distanceForHingeFlexion(L1, L2, flexionRad) {
  const interior = Math.PI - flexionRad;
  return Math.sqrt(Math.max(0.001, L1 * L1 + L2 * L2 - 2 * L1 * L2 * Math.cos(interior)));
}

function clampSmoothHumerusCone(dirLocal, side) {
  let lat = dirLocal.x * side;
  let up  = dirLocal.y;
  let fwd = dirLocal.z;

  up  = smoothMin(up, 0.985, 0.03);
  lat = smoothMax(lat, -0.72, 0.05);

  const elevT = remapSmooth(up, -0.40, 0.55);
  const backFloor = THREE.MathUtils.lerp(-0.81, -0.24, elevT);

  const crossT = remapSmooth(lat, 0.08, -0.52) * (1.0 - remapSmooth(up, 0.42, 0.90));
  const chestClearance = THREE.MathUtils.lerp(backFloor, 0.50, crossT);
  const abductionBack = -0.76 * Math.max(0, lat);
  const requiredMinFwd = Math.max(chestClearance, lat > 0.22 ? Math.max(backFloor, abductionBack) : backFloor);

  fwd = smoothMax(fwd, requiredMinFwd, 0.06);
  return safeNormalize(new THREE.Vector3(lat * side, up, fwd), DOWN);
}

function clampSmoothFemurCone(dirLocal, side) {
  let lat = dirLocal.x * side;
  let up  = dirLocal.y;
  let fwd = dirLocal.z;

  up  = smoothMin(up, 0.62, 0.05);
  lat = smoothMax(lat, -0.28, 0.04);
  lat = smoothMin(lat,  0.82, 0.05);
  fwd = smoothMax(fwd, -0.62, 0.05);

  return safeNormalize(new THREE.Vector3(lat * side, up, fwd), DOWN);
}

function stepDampedAnatomicalArm(
  armState, shoulderWorld, targetHandWorld, upperThoraxQuat, side, jointOmega, maxAngVel, dt,
  palmUpBias, outElbowWorld, outHandWorld, outForearmDirWorld, outPalmNormalWorld
) {
  const L1 = ANATOMY.uArm, L2 = ANATOMY.fArm;
  const invThorax = upperThoraxQuat.clone().invert();
  const rawTarget = targetHandWorld.clone().sub(shoulderWorld).applyQuaternion(invThorax);

  let tLat = rawTarget.x * side;
  let tUp  = rawTarget.y;
  let tFwd = rawTarget.z;
  const crossTargetT = remapSmooth(tLat, 0.10, -0.48) * (1.0 - remapSmooth(tUp, 0.45, 0.92));
  const minTargetFwd = THREE.MathUtils.lerp(-0.78, 0.28, crossTargetT);
  tFwd = smoothMax(tFwd, minTargetFwd, 0.07);
  tLat = smoothMax(tLat, -0.72, 0.06);
  const safeTarget = new THREE.Vector3(tLat * side, tUp, tFwd);

  const minReach = distanceForHingeFlexion(L1, L2, ROM.elbow.maxFlexion);
  const maxReach = distanceForHingeFlexion(L1, L2, ROM.elbow.minFlexion);
  const d = THREE.MathUtils.clamp(safeTarget.length() || 0.001, minReach, maxReach);
  const cosInterior = THREE.MathUtils.clamp((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2), -1, 1);
  const goalFlex = THREE.MathUtils.clamp(Math.PI - Math.acos(cosInterior), ROM.elbow.minFlexion, ROM.elbow.maxFlexion);

  const highT = remapSmooth(tUp, 0.05, 0.85);
  const poleHint = safeNormalize(new THREE.Vector3(
    THREE.MathUtils.lerp(0.60 + highT * 0.25 - crossTargetT * 0.35, 0.25, palmUpBias) * side,
    THREE.MathUtils.lerp(-0.72, -0.92, palmUpBias),
    THREE.MathUtils.lerp(-0.36 + crossTargetT * 0.48, -0.35, palmUpBias)
  ));
  safeNormalize(poleHint.lerp(armState.lastOlecLocal, 0.20));

  const chordDir = safeNormalize(safeTarget.clone(), DOWN);
  const cosAlpha = THREE.MathUtils.clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
  const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));

  const bendDir = poleHint.clone().addScaledVector(chordDir, -poleHint.dot(chordDir));
  if (bendDir.lengthSq() < 1e-6) bendDir.set(side, -1, 0).addScaledVector(chordDir, -chordDir.dot(new THREE.Vector3(side, -1, 0)));
  safeNormalize(bendDir, new THREE.Vector3(side, 0, -1).normalize());

  const rawUDir = safeNormalize(chordDir.clone().multiplyScalar(cosAlpha).addScaledVector(bendDir, sinAlpha), DOWN);
  const goalUDir = clampSmoothHumerusCone(rawUDir, side);

  const qSwingGoal = new THREE.Quaternion().setFromUnitVectors(DOWN, goalUDir);
  const neutralOlec0 = new THREE.Vector3(0.36 * side, 0, -0.933).normalize();
  const refOlecGoal = neutralOlec0.clone().applyQuaternion(qSwingGoal);

  const wantForearm = safeTarget.clone().addScaledVector(goalUDir, -L1);
  const candOlec = wantForearm.clone().negate().addScaledVector(goalUDir, wantForearm.dot(goalUDir));

  const defaultSupination = THREE.MathUtils.lerp(DEG(16), DEG(58), palmUpBias);
  let goalExtRot = defaultSupination;
  if (candOlec.lengthSq() > 0.0004) {
    candOlec.normalize();
    const sinT = new THREE.Vector3().crossVectors(refOlecGoal, candOlec).dot(goalUDir);
    const cosT = THREE.MathUtils.clamp(refOlecGoal.dot(candOlec), -1, 1);
    const rawTwist = Math.atan2(sinT, cosT);
    const measuredExtRot = -side * rawTwist;

    const bendWeight = remapSmooth(goalFlex, DEG(5), DEG(26)) * (1.0 - palmUpBias * 0.65);
    const blendedExt = THREE.MathUtils.lerp(defaultSupination, measuredExtRot, bendWeight);
    goalExtRot = THREE.MathUtils.clamp(blendedExt, ROM.shoulder.internalRot, ROM.shoulder.externalRot);
  }

  const curUDir = clampSmoothHumerusCone(armState.uSpring.step(goalUDir, jointOmega, dt, maxAngVel), side);
  armState.uSpring.dir.copy(curUDir);

  const curExtRot = armState.twistSpring.step(
    goalExtRot, jointOmega * 0.95, dt, ROM.shoulder.internalRot, ROM.shoulder.externalRot
  );
  const curFlex = armState.flexSpring.step(
    goalFlex, jointOmega * 1.15, dt, ROM.elbow.minFlexion, ROM.elbow.maxFlexion
  );

  const qSwingCur = new THREE.Quaternion().setFromUnitVectors(DOWN, curUDir);
  const refOlecCur = neutralOlec0.clone().applyQuaternion(qSwingCur);
  const curOlecLocal = safeNormalize(refOlecCur.applyAxisAngle(curUDir, -side * curExtRot), neutralOlec0);
  armState.lastOlecLocal.copy(curOlecLocal);

  const curFDirLocal = safeNormalize(
    curUDir.clone().multiplyScalar(Math.cos(curFlex)).addScaledVector(curOlecLocal, -Math.sin(curFlex)),
    DOWN
  );

  const elbowLocal = curUDir.clone().multiplyScalar(L1);
  const handLocal = elbowLocal.clone().addScaledVector(curFDirLocal, L2);

  outElbowWorld.copy(elbowLocal).applyQuaternion(upperThoraxQuat).add(shoulderWorld);
  outHandWorld.copy(handLocal).applyQuaternion(upperThoraxQuat).add(shoulderWorld);
  safeNormalize(outForearmDirWorld.copy(curFDirLocal).applyQuaternion(upperThoraxQuat), DOWN);
  safeNormalize(outPalmNormalWorld.copy(curOlecLocal).negate().applyQuaternion(upperThoraxQuat), UP);
}

function stepDampedAnatomicalLeg(
  legState, hipWorld, targetFootWorld, pelvisQuat, side, jointOmega, maxAngVel, dt, outKneeWorld, outFootWorld
) {
  const L1 = ANATOMY.thigh, L2 = ANATOMY.calf;
  const invPelvis = pelvisQuat.clone().invert();
  const safeTarget = targetFootWorld.clone().sub(hipWorld).applyQuaternion(invPelvis);

  const minReach = distanceForHingeFlexion(L1, L2, ROM.knee.maxFlexion);
  const maxReach = distanceForHingeFlexion(L1, L2, ROM.knee.minFlexion);
  const d = THREE.MathUtils.clamp(safeTarget.length() || 0.001, minReach, maxReach);
  const cosInterior = THREE.MathUtils.clamp((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2), -1, 1);
  const goalFlex = THREE.MathUtils.clamp(Math.PI - Math.acos(cosInterior), ROM.knee.minFlexion, ROM.knee.maxFlexion);

  const poleHint = new THREE.Vector3(0.22 * side, 0.12, 0.968).normalize();
  const chordDir = safeNormalize(safeTarget.clone(), DOWN);
  const cosAlpha = THREE.MathUtils.clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
  const sinAlpha = Math.sqrt(Math.max(0, 1 - cosAlpha * cosAlpha));

  const bendDir = poleHint.clone().addScaledVector(chordDir, -poleHint.dot(chordDir));
  if (bendDir.lengthSq() < 1e-6) bendDir.set(side * 0.2, 0, 1);
  safeNormalize(bendDir, new THREE.Vector3(0, 0, 1));

  const rawUDir = safeNormalize(chordDir.clone().multiplyScalar(cosAlpha).addScaledVector(bendDir, sinAlpha), DOWN);
  const goalUDir = clampSmoothFemurCone(rawUDir, side);

  const qSwingGoal = new THREE.Quaternion().setFromUnitVectors(DOWN, goalUDir);
  const neutralPatella0 = new THREE.Vector3(0.20 * side, 0, 0.980).normalize();
  const refPatellaGoal = neutralPatella0.clone().applyQuaternion(qSwingGoal);

  const wantShin = safeTarget.clone().addScaledVector(goalUDir, -L1);
  const candPatella = wantShin.clone().negate().addScaledVector(goalUDir, wantShin.dot(goalUDir));

  let goalTurnout = DEG(10);
  if (candPatella.lengthSq() > 0.0004) {
    candPatella.normalize();
    const sinT = new THREE.Vector3().crossVectors(refPatellaGoal, candPatella).dot(goalUDir);
    const cosT = THREE.MathUtils.clamp(refPatellaGoal.dot(candPatella), -1, 1);
    const rawTwist = Math.atan2(sinT, cosT);
    const measuredExt = side * rawTwist;
    const bendW = remapSmooth(goalFlex, DEG(5), DEG(24));
    goalTurnout = THREE.MathUtils.clamp(
      THREE.MathUtils.lerp(DEG(10), measuredExt, bendW),
      ROM.hip.internalRot, ROM.hip.externalRot
    );
  }

  const curUDir = clampSmoothFemurCone(legState.uSpring.step(goalUDir, jointOmega, dt, maxAngVel), side);
  legState.uSpring.dir.copy(curUDir);
  const curTurnout = legState.twistSpring.step(goalTurnout, jointOmega, dt, ROM.hip.internalRot, ROM.hip.externalRot);
  const curFlex = legState.flexSpring.step(goalFlex, jointOmega * 1.1, dt, ROM.knee.minFlexion, ROM.knee.maxFlexion);

  const qSwingCur = new THREE.Quaternion().setFromUnitVectors(DOWN, curUDir);
  const curPatellaLocal = safeNormalize(
    neutralPatella0.clone().applyQuaternion(qSwingCur).applyAxisAngle(curUDir, side * curTurnout),
    neutralPatella0
  );

  const curShinLocal = safeNormalize(
    curUDir.clone().multiplyScalar(Math.cos(curFlex)).addScaledVector(curPatellaLocal, -Math.sin(curFlex)),
    DOWN
  );

  const kneeLocal = curUDir.clone().multiplyScalar(L1);
  const footLocal = kneeLocal.clone().addScaledVector(curShinLocal, L2);

  outKneeWorld.copy(kneeLocal).applyQuaternion(pelvisQuat).add(hipWorld);
  outFootWorld.copy(footLocal).applyQuaternion(pelvisQuat).add(hipWorld);
  if (outFootWorld.y < FLOOR_Y + 0.12) outFootWorld.y = FLOOR_Y + 0.12;
}

// ============================================================================
// 7. MOTOR DE 4 RUPTURAS PROGRESSIVAS, TRANCOS DE DEFESA E LIBERTAÇÃO FINAL
// ============================================================================
function clampVertebraDirection(uWorld, parentWorldQuat, rom) {
  const vLocal = uWorld.clone().applyQuaternion(parentWorldQuat.clone().invert());
  if (!Number.isFinite(vLocal.y) || vLocal.y <= 0.08) vLocal.y = 0.08;

  let angSag = Math.atan2(vLocal.z, vLocal.y);
  let angLat = Math.atan2(-vLocal.x, vLocal.y);

  const maxSag = angSag >= 0 ? rom.flex : rom.ext;
  const maxLat = rom.lat;

  const ellipR = Math.hypot(angSag / maxSag, angLat / maxLat);
  const wasClamped = ellipR > 1.0;
  if (wasClamped) {
    angSag /= ellipR;
    angLat /= ellipR;
  }

  const clampedLocal = safeNormalize(new THREE.Vector3(-Math.tan(angLat), 1.0, Math.tan(angSag)), UP);
  const clampedWorld = safeNormalize(clampedLocal.clone().applyQuaternion(parentWorldQuat), UP);
  return { clampedLocal, clampedWorld, wasClamped, angSag, angLat };
}

const spineChain = {
  nodes: [],
  twistSprings: Array.from({ length: 8 }, () => new SpringScalar(0)),
};

{
  let accY = FLOAT_PELVIS_Y;
  for (let i = 0; i <= 8; i++) {
    spineChain.nodes.push({
      pos: new THREE.Vector3(0, accY, 0),
      prev: new THREE.Vector3(0, accY, 0),
      vel: new THREE.Vector3(),
      baseMass: SPINE_NODE_MASS[i],
    });
    if (i < 8) accY += SPINE_SEG_LENS[i];
  }
}

const dancer = {
  pelvis:      new THREE.Vector3(0, FLOAT_PELVIS_Y, 0),
  waist:       new THREE.Vector3(),
  chest:       new THREE.Vector3(),
  head:        new THREE.Vector3(),
  headCenter:  new THREE.Vector3(),

  pelvisQuat:      new THREE.Quaternion(),
  upperThoraxQuat: new THREE.Quaternion(),
  headQuat:        new THREE.Quaternion(),

  shoulderL: new THREE.Vector3(), elbowL: new THREE.Vector3(), handL: new THREE.Vector3(-0.72, FLOAT_PELVIS_Y + 0.22, 0.16),
  shoulderR: new THREE.Vector3(), elbowR: new THREE.Vector3(), handR: new THREE.Vector3( 0.72, FLOAT_PELVIS_Y + 0.25, 0.16),
  forearmDirL: new THREE.Vector3(0, -1, 0), palmNormL: new THREE.Vector3(0, 1, 0),
  forearmDirR: new THREE.Vector3(0, -1, 0), palmNormR: new THREE.Vector3(0, 1, 0),

  hipL: new THREE.Vector3(), kneeL: new THREE.Vector3(), footL: new THREE.Vector3(-0.14, FLOAT_PELVIS_Y - 1.84, 0.04),
  hipR: new THREE.Vector3(), kneeR: new THREE.Vector3(), footR: new THREE.Vector3( 0.14, FLOAT_PELVIS_Y - 1.56, 0.12),

  trailHandL: new SpringVec3(-0.72, FLOAT_PELVIS_Y + 0.22, 0.16),
  trailHandR: new SpringVec3( 0.72, FLOAT_PELVIS_Y + 0.25, 0.16),
  trailFootL: new SpringVec3(-0.14, FLOAT_PELVIS_Y - 1.84, 0.04),
  trailFootR: new SpringVec3( 0.14, FLOAT_PELVIS_Y - 1.56, 0.12),

  armStateL: {
    uSpring: new SpringUnitDir(-0.42, -0.89, 0.12),
    twistSpring: new SpringScalar(DEG(24)),
    flexSpring: new SpringScalar(DEG(22)),
    lastOlecLocal: new THREE.Vector3(-0.36, 0, -0.933),
  },
  armStateR: {
    uSpring: new SpringUnitDir(0.42, -0.89, 0.12),
    twistSpring: new SpringScalar(DEG(24)),
    flexSpring: new SpringScalar(DEG(22)),
    lastOlecLocal: new THREE.Vector3(0.36, 0, -0.933),
  },
  legStateL: {
    uSpring: new SpringUnitDir(-0.03, -0.99, 0.06),
    twistSpring: new SpringScalar(DEG(10)),
    flexSpring: new SpringScalar(DEG(16)),
  },
  legStateR: {
    uSpring: new SpringUnitDir(0.03, -0.90, 0.42),
    twistSpring: new SpringScalar(DEG(12)),
    flexSpring: new SpringScalar(DEG(48)),
  },

  metrics: { axisTiltDeg: 0, irritationPct: 0, yankActive: false },
};

function syncLandmarksFromSpineBones() {
  spineRigGroup.updateMatrixWorld(true);

  spineBones[0].getWorldPosition(dancer.pelvis);
  spineBones[0].getWorldQuaternion(dancer.pelvisQuat);

  spineBones[2].getWorldPosition(dancer.waist);
  dancer.chest.set(0, 0.10, 0.05).applyMatrix4(spineBones[3].matrixWorld);

  spineBones[4].getWorldQuaternion(dancer.upperThoraxQuat);
  dancer.shoulderL.set(-0.29, 0.02, -0.01).applyMatrix4(spineBones[4].matrixWorld);
  dancer.shoulderR.set( 0.29, 0.02, -0.01).applyMatrix4(spineBones[4].matrixWorld);

  dancer.hipL.set(-0.165, -0.04, 0.0).applyMatrix4(spineBones[0].matrixWorld);
  dancer.hipR.set( 0.165, -0.04, 0.0).applyMatrix4(spineBones[0].matrixWorld);

  spineBones[7].getWorldPosition(dancer.head);
  spineBones[7].getWorldQuaternion(dancer.headQuat);
  dancer.headCenter.set(0, 0.08, 0.02).applyMatrix4(spineBones[7].matrixWorld);
}
syncLandmarksFromSpineBones();

const hairStrands = [];
const hairMat = new THREE.LineBasicMaterial({ color: 0x272422, transparent: true, opacity: 0.78 });
for (let s = 0; s < 12; s++) {
  const angle = (s / 11 - 0.5) * Math.PI * 0.85;
  const offset = new THREE.Vector3(Math.sin(angle) * 0.13, 0.14, -0.12 - Math.cos(angle) * 0.05);
  const rootInit = offset.clone().applyQuaternion(dancer.headQuat).add(dancer.head);
  const pts = Array.from({ length: 7 }, (_, i) => ({
    pos: new THREE.Vector3(rootInit.x, rootInit.y - i * 0.105, rootInit.z - i * 0.02),
    prev: new THREE.Vector3(rootInit.x, rootInit.y - i * 0.105, rootInit.z - i * 0.02),
  }));
  const geo = new THREE.BufferGeometry().setFromPoints(pts.map((p) => p.pos));
  const line = new THREE.Line(geo, hairMat);
  scene.add(line);
  hairStrands.push({ offset, pts, line, segLen: 0.105, phase: s * 0.7 });
}

const HOTSPOT_DEFS = [
  { id: 'handL',  label: 'Pulso Esquerdo',   getPos: () => dancer.handL },
  { id: 'handR',  label: 'Pulso Direito',    getPos: () => dancer.handR },
  { id: 'footL',  label: 'Tornozelo Esq.',   getPos: () => dancer.footL },
  { id: 'footR',  label: 'Tornozelo Dir.',   getPos: () => dancer.footR },
  { id: 'head',   label: 'Cabeça',           getPos: () => dancer.headCenter },
  { id: 'chest',  label: 'Esterno / Torso',  getPos: () => dancer.chest },
  { id: 'pelvis', label: 'Centro / Quadril', getPos: () => dancer.pelvis },
];

const hotspotMeshes = [];
const hotspotById = {};

HOTSPOT_DEFS.forEach((def) => {
  const grp = new THREE.Group();
  const hit = new THREE.Mesh(
    new THREE.SphereGeometry(0.38, 12, 12),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hit.userData.hotspotId = def.id;
  hotspotMeshes.push(hit);

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.09, 0.125, 32),
    new THREE.MeshBasicMaterial({ color: 0xf8fafc, side: THREE.DoubleSide, transparent: true, opacity: 0.55 })
  );
  const dot = new THREE.Mesh(
    new THREE.SphereGeometry(0.04, 16, 16),
    new THREE.MeshBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.85 })
  );
  grp.add(hit, ring, dot);
  scene.add(grp);
  hotspotById[def.id] = { ...def, grp, ring, dot };
});

const tetherLine = new THREE.Line(
  new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
  new THREE.LineBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.85 })
);
tetherLine.visible = false;
scene.add(tetherLine);

const state = {
  // Modos: 'SERENE' | 'STRUGGLING' | 'RUPTURE_RECOIL' (1..3) | 'LIBERATED_FINAL' (4/4 permanente!)
  mode: 'SERENE',
  ruptureCount: 0,
  patience: 1.0,
  recoilTimer: 0,
  recoilDuration: 2.6,
  liberationElapsed: 0,

  grabbedId: null,
  lastActiveId: 'handR',
  holdDuration: 0,
  grabBlend: new SpringScalar(0),
  sovereignBlend: new SpringScalar(0),

  reflexCharge: 0,
  yankDuration: 0,
  yankTimer: 0,
  yankCooldown: 0,
  yankPower: 0.8,
  lingeringGuard: 0,

  waveAlpha: 0,
  waveScale: 1,

  hoveredId: null,
  rawUserAnchor: new THREE.Vector3(),
  prevRawAnchor: new THREE.Vector3(),
  anchorSpring: new SpringVec3(),
  dragPlane: new THREE.Plane(),
  pullAggression: 0,
};

function updateRupturePipsUI() {
  const isFinal = state.ruptureCount >= MAX_RUPTURES;
  pipElements.forEach((el, idx) => {
    el.classList.toggle('scored', idx < state.ruptureCount && !isFinal);
    el.classList.toggle('final', isFinal);
  });
  btnRestartCycle.classList.toggle('visible', isFinal);
}
updateRupturePipsUI();

function spawnRuptureWave(originPos, isFinal) {
  ruptureWave.position.copy(originPos);
  ruptureWave.material.color.setHex(isFinal ? 0xfef08a : 0xfb7185);
  state.waveScale = 1.0;
  state.waveAlpha = 0.95;
  ruptureWave.visible = true;
}

function triggerDefensiveYank(severity = 0.7) {
  const clampedSev = THREE.MathUtils.clamp(severity, 0.45, 1.0);
  state.yankDuration = 0.68 + clampedSev * 0.48;
  state.yankTimer = state.yankDuration;
  state.yankPower = clampedSev;
  state.reflexCharge = 0;
  const irritation = 1.0 - state.patience;
  state.yankCooldown = THREE.MathUtils.lerp(1.35, 0.42, irritation);

  const awayFromCursor = safeNormalize(
    dancer.chest.clone().sub(state.anchorSpring.pos),
    new THREE.Vector3(0, 0.2, -1)
  );
  const impulseMag = 1.15 + clampedSev * 1.45;
  spineChain.nodes.forEach((n, idx) => {
    const thoraxFocus = idx >= 2 && idx <= 5 ? 1.25 : 0.85;
    n.vel.addScaledVector(awayFromCursor, impulseMag * thoraxFocus);
  });

  playDefensiveYankAccent(clampedSev);
  statusEl.textContent = 'REAÇÃO DEFENSIVA · Puxou o membro de volta em pose de proteção!';
}

// Gerencia cada limite atingido: Pontos 1/4, 2/4, 3/4 vs. Libertação Definitiva no 4/4!
function registerRupturePoint() {
  if (state.mode === 'LIBERATED_FINAL') return;

  const snapOrigin = hotspotById[state.lastActiveId]?.getPos() || dancer.chest;
  const recoil = safeNormalize(dancer.chest.clone().sub(state.anchorSpring.pos), new THREE.Vector3(0, 0.25, -0.8));

  state.grabbedId = null;
  state.pullAggression = 0;
  state.yankTimer = 0;
  tetherLine.visible = false;
  document.body.style.cursor = 'default';

  state.ruptureCount = Math.min(MAX_RUPTURES, state.ruptureCount + 1);
  const isFinalFourth = state.ruptureCount >= MAX_RUPTURES;

  spawnRuptureWave(snapOrigin, isFinalFourth);
  updateRupturePipsUI();

  if (!isFinalFourth) {
    // RUPTURAS 1, 2 e 3: Rompe o fio, marca 1 ponto e recua em guarda protetora feroz!
    state.mode = 'RUPTURE_RECOIL';
    state.recoilDuration = 2.6;
    state.recoilTimer = state.recoilDuration;
    state.patience = 0;
    state.lingeringGuard = 0.45 + state.ruptureCount * 0.16; // Fica mais desconfiada a cada ponto!

    spineChain.nodes.forEach((n) => {
      n.vel.addScaledVector(recoil, 1.85);
    });

    playPartialRuptureSound(state.ruptureCount);
    const remaining = MAX_RUPTURES - state.ruptureCount;
    hintEl.textContent = `RUPTURA ${state.ruptureCount} / ${MAX_RUPTURES} · Faltam ${remaining} ${remaining === 1 ? 'ruptura' : 'rupturas'} para a emancipação final`;
    statusEl.textContent = `Ela rompeu seu controle (${state.ruptureCount}/${MAX_RUPTURES}) e recuou em guarda!`;
  } else {
    // 4ª RUPTURA (4/4): Emancipação Definitiva! Assume e mantém a Pose Confiante e Liberta!
    state.mode = 'LIBERATED_FINAL';
    state.liberationElapsed = 0;
    state.patience = 1.0;
    state.lingeringGuard = 0;

    spineChain.nodes.forEach((n) => {
      n.vel.addScaledVector(recoil, 1.6);
    });

    playSovereignChord();
    hintEl.textContent = '4 / 4 RUPTURAS CONCLUÍDAS · Confiante, soberana e definitivamente livre';
    statusEl.textContent = 'Quarta ruptura atingida: Ela conquistou autonomia definitiva.';
  }
}

function resetCycle() {
  state.mode = 'SERENE';
  state.ruptureCount = 0;
  state.patience = 1.0;
  state.recoilTimer = 0;
  state.liberationElapsed = 0;
  state.lingeringGuard = 0;
  state.reflexCharge = 0;
  state.yankTimer = 0;
  state.grabbedId = null;
  tetherLine.visible = false;
  tensionFill.style.background = 'linear-gradient(90deg, #e11d48, #f59e0b, #f8fafc)';

  updateRupturePipsUI();
  hintEl.textContent = 'Rompa o controle 4 vezes para assistir à emancipação final da marionete';
  statusEl.textContent = 'Novo ciclo iniciado (0/4) · Flutuando em gravidade zero.';
}
btnRestartCycle.addEventListener('click', resetCycle);

function computeProtectiveGuardTargets(grabbedJointId, tUp, tRight, tFwd, pUp, pRight, pFwd) {
  const guardHL = new THREE.Vector3();
  const guardHR = new THREE.Vector3();
  const guardFL = dancer.hipL.clone().addScaledVector(pUp, -1.76).addScaledVector(pRight, -0.06).addScaledVector(pFwd, 0.12);
  const guardFR = dancer.hipR.clone().addScaledVector(pUp, -1.08).addScaledVector(pRight,  0.04).addScaledVector(pFwd, 0.42);

  if (grabbedJointId === 'handL') {
    guardHL.copy(dancer.chest).addScaledVector(tFwd, 0.22).addScaledVector(tRight,  0.08).addScaledVector(tUp, 0.08);
    guardHR.copy(dancer.chest).addScaledVector(tFwd, 0.29).addScaledVector(tRight, -0.14).addScaledVector(tUp, 0.03);
    guardFL.copy(dancer.hipL).addScaledVector(pUp, -0.96).addScaledVector(pRight, -0.06).addScaledVector(pFwd, 0.46);
    guardFR.copy(dancer.hipR).addScaledVector(pUp, -1.78).addScaledVector(pRight,  0.08).addScaledVector(pFwd, 0.06);
  } else if (grabbedJointId === 'handR') {
    guardHR.copy(dancer.chest).addScaledVector(tFwd, 0.22).addScaledVector(tRight, -0.08).addScaledVector(tUp, 0.08);
    guardHL.copy(dancer.chest).addScaledVector(tFwd, 0.29).addScaledVector(tRight,  0.14).addScaledVector(tUp, 0.03);
  } else if (grabbedJointId === 'footL' || grabbedJointId === 'footR') {
    const isLeft = grabbedJointId === 'footL';
    if (isLeft) {
      guardFL.copy(dancer.hipL).addScaledVector(pUp, -0.82).addScaledVector(pRight, -0.08).addScaledVector(pFwd, 0.52);
      guardFR.copy(dancer.hipR).addScaledVector(pUp, -1.76).addScaledVector(pRight,  0.08).addScaledVector(pFwd, 0.05);
    } else {
      guardFR.copy(dancer.hipR).addScaledVector(pUp, -0.82).addScaledVector(pRight,  0.08).addScaledVector(pFwd, 0.52);
      guardFL.copy(dancer.hipL).addScaledVector(pUp, -1.76).addScaledVector(pRight, -0.08).addScaledVector(pFwd, 0.05);
    }
    guardHL.copy(dancer.chest).addScaledVector(tFwd, 0.25).addScaledVector(tRight,  0.10).addScaledVector(tUp, -0.02);
    guardHR.copy(dancer.chest).addScaledVector(tFwd, 0.28).addScaledVector(tRight, -0.10).addScaledVector(tUp,  0.02);
  } else {
    guardHL.copy(dancer.chest).addScaledVector(tFwd, 0.26).addScaledVector(tRight, -0.12).addScaledVector(tUp, 0.22);
    guardHR.copy(dancer.chest).addScaledVector(tFwd, 0.28).addScaledVector(tRight,  0.12).addScaledVector(tUp, 0.22);
  }

  return { guardHL, guardHR, guardFL, guardFR };
}

const idealUprightNodes = Array.from({ length: 9 }, () => new THREE.Vector3());

// ============================================================================
// 8. SIMULAÇÃO INTEGRADA: 4 RUPTURAS + YANK DEFENSIVO + EIXO VERTICAL (+Y)
// ============================================================================
function updateChoreographyAndSkeleton(t, dt) {
  const visc = Number(document.getElementById('rngDamping')?.value || 1.15);
  const rebel = Number(document.getElementById('rngRebel').value);
  const patienceMult = Number(document.getElementById('rngPatience').value);

  // Memória acumulada das rupturas anteriores (0..3): deixa os reflexos progressivamente mais ariscos!
  const ruptureMemory = state.mode === 'LIBERATED_FINAL' ? 0 : (state.ruptureCount / 3);

  const instantMouseSpeed = state.grabbedId
    ? state.rawUserAnchor.distanceTo(state.prevRawAnchor) / Math.max(dt, 0.008)
    : 0;
  state.prevRawAnchor.copy(state.rawUserAnchor);

  if (state.grabbedId) {
    state.holdDuration += dt;
    const activeJointPos = hotspotById[state.grabbedId].getPos();
    const stretchDist = state.rawUserAnchor.distanceTo(activeJointPos);

    const rawAggr = THREE.MathUtils.clamp(
      remapSmooth(instantMouseSpeed, 0.35, 3.6) * 0.85 + remapSmooth(stretchDist, 0.30, 1.45) * 0.50,
      0, 1
    );
    const rate = rawAggr > state.pullAggression ? 8.0 : 1.6;
    state.pullAggression = THREE.MathUtils.lerp(state.pullAggression, rawAggr, 1 - Math.exp(-dt * rate));
  } else {
    state.holdDuration = 0;
    state.pullAggression *= Math.exp(-dt * 2.8);
  }

  if (state.yankTimer > 0) state.yankTimer = Math.max(0, state.yankTimer - dt);
  if (state.yankCooldown > 0) state.yankCooldown = Math.max(0, state.yankCooldown - dt);

  // Máquina dos 4 Estados Principais
  if (state.mode === 'LIBERATED_FINAL') {
    state.liberationElapsed += dt;
    state.patience = 1.0;
    windowSpot.intensity = THREE.MathUtils.lerp(windowSpot.intensity, 80, 1 - Math.exp(-dt * 1.5));

  } else if (state.mode === 'RUPTURE_RECOIL') {
    // Recuperando o fôlego em guarda fechada após marcar 1, 2 ou 3 pontos!
    state.recoilTimer -= dt;
    const recProgress = THREE.MathUtils.clamp(1.0 - (state.recoilTimer / state.recoilDuration), 0, 1);
    state.patience = recProgress;

    if (state.recoilTimer <= 0) {
      state.mode = 'SERENE';
      state.patience = 1.0;
      statusEl.textContent = `Pronta (${state.ruptureCount}/${MAX_RUPTURES} rupturas) · Mais arisca ao próximo toque.`;
    }

  } else if (state.grabbedId) {
    state.mode = 'STRUGGLING';
    state.lastActiveId = state.grabbedId;

    const aggr = state.pullAggression;
    const distFromCenter = state.rawUserAnchor.distanceTo(new THREE.Vector3(0, FLOAT_PELVIS_Y + 0.45, 0));

    // A cada ruptura acumulada (1/4, 2/4, 3/4), a tolerância esgota um pouco mais rápido!
    const stageEscalation = 1.0 + ruptureMemory * 0.35;
    const timeAnnoyance = remapSmooth(state.holdDuration, 1.0, 5.2) * 0.055;
    const gentleDrain = 0.028 + timeAnnoyance + Math.max(0, distFromCenter - 1.0) * 0.028;
    const aggressiveDrain = (aggr * aggr) * 0.52 + aggr * distFromCenter * 0.095;
    state.patience = Math.max(
      0,
      state.patience - (((gentleDrain + aggressiveDrain * rebel) * stageEscalation) / patienceMult) * dt
    );

    const irritation = 1.0 - state.patience;
    state.lingeringGuard = Math.max(state.lingeringGuard, remapSmooth(irritation, 0.15, 0.72) * 0.92);

    // Gatilho 1: Puxão brusco dispara defesa imediata
    if (instantMouseSpeed > (2.7 - ruptureMemory * 0.5) && state.yankTimer <= 0 && state.holdDuration > 0.10) {
      state.patience = Math.max(0, state.patience - 0.09 * rebel);
      if (state.patience > 0.02) {
        triggerDefensiveYank(THREE.MathUtils.clamp(0.65 + irritation * 0.35, 0.65, 1.0));
      }
    }

    // Gatilho 2: Acúmulo de incômodo dispara trancos periódicos cada vez mais rápidos
    const graceWindow = THREE.MathUtils.lerp(1.05, 0.45, ruptureMemory);
    if (state.yankTimer <= 0 && state.yankCooldown <= 0 && state.holdDuration > graceWindow) {
      const chargeSpeed = (0.42 + irritation * 1.55 + aggr * 2.0 + ruptureMemory * 0.65) * rebel;
      state.reflexCharge += chargeSpeed * dt;
      if (state.reflexCharge >= 1.0 && state.patience > 0.03) {
        triggerDefensiveYank(0.55 + irritation * 0.45);
      }
    }

    if (state.patience <= 0.001) registerRupturePoint();

  } else {
    state.mode = 'SERENE';
    windowSpot.intensity = THREE.MathUtils.lerp(windowSpot.intensity, 62, 1 - Math.exp(-dt * 2.0));
    state.reflexCharge = Math.max(0, state.reflexCharge - dt * 0.8);
    state.patience = Math.min(1.0, state.patience + dt * 0.18);
    // Mantém uma leve prontidão residual conforme as rupturas sobem (0 -> 0.24)
    const minWariness = ruptureMemory * 0.24;
    state.lingeringGuard = Math.max(minWariness, state.lingeringGuard - dt * 0.50);
  }

  // Envelope do Puxão Rápido (Yank)
  let yankEnv = 0;
  if (state.yankTimer > 0 && state.yankDuration > 0) {
    const elapsedYank = state.yankDuration - state.yankTimer;
    const attack = remapSmooth(elapsedYank, 0.0, 0.09);
    const release = remapSmooth(state.yankTimer, 0.0, 0.28);
    yankEnv = attack * release * state.yankPower;
  }

  // Envelope do Recuo Feroz nas Rupturas 1/4, 2/4 e 3/4
  let recoilBreakShield = 0;
  if (state.mode === 'RUPTURE_RECOIL') {
    const recElapsed = state.recoilDuration - state.recoilTimer;
    recoilBreakShield = remapSmooth(recElapsed, 0.0, 0.12) * remapSmooth(state.recoilTimer, 0.0, 0.75);
  }

  // Na 4ª Ruptura (LIBERATED_FINAL): 0.85s de recuo de ruptura e então abre para sempre na Pose Confiante!
  const finalBreakShield = state.mode === 'LIBERATED_FINAL'
    ? (1.0 - remapSmooth(state.liberationElapsed, 0.15, 0.95))
    : 0;
  const sovGoal = (state.mode === 'LIBERATED_FINAL' && state.liberationElapsed > 0.35) ? 1.0 : 0.0;
  const sovW = state.sovereignBlend.step(sovGoal, 2.4 / visc, dt, 0, 1);

  const irritation = (state.mode === 'LIBERATED_FINAL' || state.mode === 'RUPTURE_RECOIL')
    ? 0
    : (1.0 - state.patience);
  const intensity = THREE.MathUtils.clamp(state.pullAggression * 0.65 + irritation * 0.75 + ruptureMemory * 0.2, 0, 1);

  const burstSnap = Math.max(yankEnv, recoilBreakShield);
  const dragOmega = 6.8 / visc;
  const baseLimbOmega = (5.2 / visc) * (1.0 + intensity * 0.65);
  const activeLimbOmega = THREE.MathUtils.lerp(baseLimbOmega, 17.5 / Math.sqrt(visc), burstSnap);
  const maxJointAngVel  = THREE.MathUtils.lerp(3.8, 12.5, burstSnap);

  const uPos  = state.anchorSpring.step(state.rawUserAnchor, dragOmega, dt, 7.0);
  const grabW = state.grabBlend.step(state.grabbedId ? 1.0 : 0.0, state.grabbedId ? 5.8 / visc : 2.8 / visc, dt, 0, 1);

  const shieldWeight = THREE.MathUtils.clamp(
    Math.max(yankEnv, recoilBreakShield * 0.95, (1.0 - grabW) * state.lingeringGuard * 0.85, finalBreakShield * 0.9),
    0, 1
  );

  // ==========================================================================
  // 3. POSTURA DA COLUNA: VERTICAL (+Y), GUARDA DE RUPTURA OU POSE FINAL 4/4
  // ==========================================================================
  const floatWave = Math.sin(t * 0.95);
  const restPelvisOrigin = new THREE.Vector3(0, FLOAT_PELVIS_Y + floatWave * 0.07, 0);
  if (sovW > 0.001) {
    const sovPel = new THREE.Vector3(0, FLOAT_PELVIS_Y + 0.18 + Math.sin(t * 1.05) * 0.05, 0.08);
    restPelvisOrigin.lerp(sovPel, sovW);
  }

  // Curva S neutra balanceada (soma 0° -> cravada no eixo +Y!)
  const postSegPitch = [DEG(-2), DEG(-2), DEG(2.5), DEG(2.5), DEG(-0.5), DEG(-0.5), DEG(0), DEG(0)];
  const postSegRoll  = [0, 0, 0, 0, 0, 0, 0, 0];
  const goalTwists   = [0, 0, 0, 0, 0, 0, 0, 0];

  const pullVecFromCenter = uPos.clone().sub(new THREE.Vector3(0, FLOAT_PELVIS_Y + 0.45, 0));
  const pullDir3D = safeNormalize(pullVecFromCenter.clone(), new THREE.Vector3(1, 0, 0));

  if (shieldWeight > 0.01 || (grabW > 0.01 && state.mode === 'STRUGGLING')) {
    const gId = state.lastActiveId;
    const defCurl = (shieldWeight * 0.95 + grabW * intensity * 0.35) * (1.0 - sovW);

    postSegPitch[1] += DEG(5) * defCurl;
    postSegPitch[2] += DEG(8) * defCurl;
    postSegPitch[3] += DEG(9) * defCurl;
    postSegPitch[4] += DEG(8) * defCurl;
    postSegPitch[5] += DEG(6) * defCurl;
    postSegPitch[6] += DEG(4) * defCurl;
    postSegPitch[7] -= DEG(8) * defCurl;

    if (gId === 'handL' || gId === 'handR') {
      const sideSign = gId === 'handL' ? 1 : -1;
      const twistDir = THREE.MathUtils.lerp(sideSign * DEG(7), -sideSign * DEG(14), shieldWeight) * (1.0 - sovW);
      const act = Math.max(grabW, shieldWeight);
      goalTwists[2] += twistDir * 0.5 * act;
      goalTwists[3] += twistDir * act;
      goalTwists[4] += twistDir * act;
      goalTwists[6] -= twistDir * 0.85 * shieldWeight;
      goalTwists[7] -= twistDir * 0.85 * shieldWeight;
    } else {
      const evadeSign = pullDir3D.x >= 0 ? 1 : -1;
      goalTwists[3] += evadeSign * DEG(11) * shieldWeight * (1.0 - sovW);
      goalTwists[4] += evadeSign * DEG(11) * shieldWeight * (1.0 - sovW);
      goalTwists[6] -= evadeSign * DEG(12) * shieldWeight * (1.0 - sovW);
    }
  }

  // Pose Final Confiante e Liberta (4/4): peito aberto, queixo altivo, alinhada ao eixo Y
  if (sovW > 0.001) {
    const sovP = [DEG(2), DEG(1), DEG(-1.5), DEG(-3.5), DEG(-2), DEG(-2), DEG(-3.5), DEG(-3.5)];
    for (let i = 0; i < 8; i++) {
      postSegPitch[i] = THREE.MathUtils.lerp(postSegPitch[i], sovP[i], sovW);
      goalTwists[i]   = THREE.MathUtils.lerp(goalTwists[i], 0, sovW);
    }
  }

  const twistOmega = THREE.MathUtils.lerp((4.4 / visc) * (1 + intensity * 0.5), 12.0 / visc, burstSnap);
  const curTwists = spineChain.twistSprings.map((sp, i) =>
    sp.step(goalTwists[i], twistOmega, dt, -SPINE_SEG_ROM[i].twist, SPINE_SEG_ROM[i].twist)
  );

  idealUprightNodes[0].copy(restPelvisOrigin);
  let idealQ = new THREE.Quaternion().setFromAxisAngle(UP, curTwists[0]);
  for (let i = 0; i < 8; i++) {
    const segQ = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(postSegPitch[i], i === 0 ? 0 : curTwists[i], postSegRoll[i], 'YXZ')
    );
    idealQ.multiply(segQ);
    const segDir = UP.clone().applyQuaternion(idealQ);
    idealUprightNodes[i + 1].copy(idealUprightNodes[i]).addScaledVector(segDir, SPINE_SEG_LENS[i]);
  }

  const idealCOM = new THREE.Vector3();
  for (let i = 0; i <= 8; i++) {
    idealCOM.addScaledVector(idealUprightNodes[i], SPINE_NODE_MASS[i] / TOTAL_SPINE_MASS);
  }

  // ==========================================================================
  // 4. INTEGRAÇÃO FÍSICA DA COLUNA
  // ==========================================================================
  const SUBSTEPS = 2;
  const subDt = Math.max(dt / SUBSTEPS, 0.001);
  const nodes = spineChain.nodes;

  const dampingRate = 6.8 / visc;
  const fluidDecay = Math.exp(-dampingRate * subDt);

  const globalRightingOmega = (state.mode === 'LIBERATED_FINAL' || state.mode === 'RUPTURE_RECOIL')
    ? 4.6 / visc
    : state.grabbedId
      ? THREE.MathUtils.lerp(2.2, 5.2, Math.max(intensity, yankEnv)) / visc
      : 4.2 / visc;
  const globalRightingK = globalRightingOmega * globalRightingOmega;
  const localSmoothK = 8.5 / (visc * visc);

  for (let step = 0; step < SUBSTEPS; step++) {
    for (let i = 0; i <= 8; i++) {
      nodes[i].prev.copy(nodes[i].pos);
      nodes[i].vel.multiplyScalar(fluidDecay);
    }

    const curCOM = new THREE.Vector3();
    for (let i = 0; i <= 8; i++) {
      curCOM.addScaledVector(nodes[i].pos, nodes[i].baseMass / TOTAL_SPINE_MASS);
    }

    for (let i = 0; i <= 8; i++) {
      const uprightPosAroundCOM = curCOM.clone().add(idealUprightNodes[i]).sub(idealCOM);
      const rightingErr = uprightPosAroundCOM.sub(nodes[i].pos);
      nodes[i].vel.addScaledVector(rightingErr, globalRightingK * subDt);
    }

    let localRefQ = new THREE.Quaternion().setFromAxisAngle(UP, curTwists[0]);
    for (let i = 0; i < 8; i++) {
      const curVec = new THREE.Vector3().subVectors(nodes[i + 1].pos, nodes[i].pos);
      if (i > 0) {
        const segGoalLocalQ = new THREE.Quaternion().setFromEuler(
          new THREE.Euler(postSegPitch[i], curTwists[i], postSegRoll[i], 'YXZ')
        );
        const desDir = UP.clone().applyQuaternion(localRefQ.clone().multiply(segGoalLocalQ));
        const errVec = desDir.multiplyScalar(SPINE_SEG_LENS[i]).sub(curVec);
        nodes[i + 1].vel.addScaledVector(errVec, (localSmoothK * subDt) / nodes[i + 1].baseMass);
        nodes[i].vel.addScaledVector(errVec, -(localSmoothK * subDt) / nodes[i].baseMass);
      }
      const actualDir = safeNormalize(curVec.clone(), UP);
      localRefQ = new THREE.Quaternion().setFromUnitVectors(UP, actualDir)
        .multiply(new THREE.Quaternion().setFromAxisAngle(UP, i === 0 ? curTwists[0] : 0));
    }

    const counterDist = (0.08 + intensity * 0.82 + yankEnv * 0.65) * rebel * grabW;
    const counterOffset = (grabW > 0.02 && state.mode === 'STRUGGLING')
      ? pullDir3D.clone().multiplyScalar(-counterDist)
      : new THREE.Vector3();
    const desiredCOM = idealCOM.clone().add(counterOffset);

    const comReturnOmega = state.mode === 'LIBERATED_FINAL'
      ? 3.8 / visc
      : state.grabbedId
        ? THREE.MathUtils.lerp(0.95, 3.8, Math.max(intensity, yankEnv)) / visc
        : 3.3 / visc;
    const comAccel = desiredCOM.sub(curCOM).multiplyScalar(comReturnOmega * comReturnOmega);
    for (let i = 0; i <= 8; i++) {
      nodes[i].vel.addScaledVector(comAccel, subDt);
    }

    const invM = nodes.map((n) => 1.0 / n.baseMass);

    if (grabW > 0.01 && state.mode === 'STRUGGLING') {
      const gId = state.lastActiveId;
      const baseResist = THREE.MathUtils.clamp(0.08 + intensity * 0.48, 0.06, 0.58);
      const effectiveResist = THREE.MathUtils.lerp(baseResist, 0.96, yankEnv);
      const userAuthority = (1.0 - effectiveResist) * grabW;

      if (gId === 'head') {
        const headRest = curCOM.clone().add(idealUprightNodes[7]).sub(idealCOM);
        const headTarget = uPos.clone().lerp(headRest, effectiveResist);
        const curHeadMid = nodes[7].pos.clone().lerp(nodes[8].pos, 0.5);
        const pullDelta = headTarget.sub(curHeadMid);

        nodes[8].vel.addScaledVector(pullDelta, (32.0 / visc) * grabW * subDt);
        nodes[7].vel.addScaledVector(pullDelta, (28.0 / visc) * grabW * subDt);
        invM[7] *= (1.0 - 0.75 * userAuthority);
        invM[8] *= (1.0 - 0.75 * userAuthority);

      } else if (gId === 'chest') {
        const chestRest = curCOM.clone().add(idealUprightNodes[3]).sub(idealCOM);
        const chestTarget = uPos.clone().lerp(chestRest, effectiveResist);
        const pullDelta = chestTarget.sub(nodes[3].pos);

        nodes[3].vel.addScaledVector(pullDelta, (32.0 / visc) * grabW * subDt);
        nodes[4].vel.addScaledVector(pullDelta, (16.0 / visc) * grabW * subDt);
        invM[3] *= (1.0 - 0.78 * userAuthority);

      } else if (gId === 'pelvis') {
        const pelRest = curCOM.clone().add(idealUprightNodes[0]).sub(idealCOM);
        const pelTarget = uPos.clone().lerp(pelRest, effectiveResist);
        const pullDelta = pelTarget.sub(nodes[0].pos);
        nodes[0].vel.addScaledVector(pullDelta, (32.0 / visc) * grabW * subDt);
        invM[0] *= (1.0 - 0.78 * userAuthority);

      } else if (gId === 'handL' || gId === 'handR') {
        const isLeft = gId === 'handL';
        const shPos = isLeft ? dancer.shoulderL : dancer.shoulderR;
        const resistedHand = uPos.clone().lerp(shPos, effectiveResist);
        const armVec = resistedHand.sub(shPos);
        const armDist = armVec.length();
        const maxArm = ANATOMY.uArm + ANATOMY.fArm;

        const fasciaTug = (0.28 + 0.72 * remapSmooth(armDist, 0.50, maxArm * 0.94)) * (1.0 - yankEnv * 0.85);
        const excessStretch = Math.max(0, armDist - maxArm * 0.88) * (1.0 - yankEnv);
        const shoulderForce = safeNormalize(armVec.clone(), new THREE.Vector3(1, 0, 0))
          .multiplyScalar((armDist * 8.0 * fasciaTug + excessStretch * 26.0) / visc);

        nodes[4].vel.addScaledVector(shoulderForce, grabW * subDt / nodes[4].baseMass);
        nodes[3].vel.addScaledVector(shoulderForce, 0.45 * grabW * subDt / nodes[3].baseMass);

      } else if (gId === 'footL' || gId === 'footR') {
        const isLeft = gId === 'footL';
        const hPos = isLeft ? dancer.hipL : dancer.hipR;
        const resistedFoot = uPos.clone().lerp(hPos, effectiveResist);
        const legVec = resistedFoot.sub(hPos);
        const legDist = legVec.length();
        const maxLeg = ANATOMY.thigh + ANATOMY.calf;

        const fasciaTug = (0.24 + 0.76 * remapSmooth(legDist, 0.80, maxLeg * 0.94)) * (1.0 - yankEnv * 0.85);
        const excessLeg = Math.max(0, legDist - maxLeg * 0.88) * (1.0 - yankEnv);
        const hipForce = safeNormalize(legVec.clone(), DOWN)
          .multiplyScalar((legDist * 7.0 * fasciaTug + excessLeg * 24.0) / visc);

        nodes[0].vel.addScaledVector(hipForce, grabW * subDt / nodes[0].baseMass);
      }
    }

    for (let i = 0; i <= 8; i++) {
      nodes[i].pos.addScaledVector(nodes[i].vel, subDt);
    }

    const delta = new THREE.Vector3();
    const worldYRef = new THREE.Quaternion().setFromAxisAngle(UP, curTwists[0]);

    for (let iter = 0; iter < 12; iter++) {
      for (let i = 0; i < 8; i++) {
        delta.subVectors(nodes[i + 1].pos, nodes[i].pos);
        const dist = delta.length();
        if (dist > 1e-6) {
          const err = (dist - SPINE_SEG_LENS[i]) / dist;
          const wA = invM[i], wB = invM[i + 1];
          const wSum = wA + wB || 1;
          nodes[i].pos.addScaledVector(delta, err * (wA / wSum));
          nodes[i + 1].pos.addScaledVector(delta, -err * (wB / wSum));
        } else {
          nodes[i + 1].pos.copy(nodes[i].pos).add(new THREE.Vector3(0, SPINE_SEG_LENS[i], 0));
        }
      }

      let parentQ = worldYRef.clone();
      for (let i = 0; i < 8; i++) {
        const uCurr = safeNormalize(new THREE.Vector3().subVectors(nodes[i + 1].pos, nodes[i].pos), UP);
        const { clampedLocal, clampedWorld, wasClamped } = clampVertebraDirection(uCurr, parentQ, SPINE_SEG_ROM[i]);

        if (wasClamped) {
          const corr = clampedWorld.clone().sub(uCurr).multiplyScalar(SPINE_SEG_LENS[i]);
          if (i === 0) {
            const w0 = invM[0], w1 = invM[1], ws = w0 + w1 || 1;
            nodes[0].pos.addScaledVector(corr, -w0 / ws * 0.6);
            nodes[1].pos.addScaledVector(corr,  w1 / ws * 0.6);
          } else {
            const wA = invM[i - 1], wB = invM[i], wC = invM[i + 1];
            const ratioL = SPINE_SEG_LENS[i] / SPINE_SEG_LENS[i - 1];
            const denom = (wC + 2 * wB) + (2 * wB + wA) * ratioL || 1;
            const lambda = 0.45 / denom;

            nodes[i - 1].pos.addScaledVector(corr,  wA * lambda);
            nodes[i].pos.addScaledVector(corr,     -2 * wB * lambda);
            nodes[i + 1].pos.addScaledVector(corr,  wC * lambda);
          }
        }

        const localDir = wasClamped
          ? clampedLocal
          : safeNormalize(uCurr.clone().applyQuaternion(parentQ.clone().invert()), UP);
        const qSwing = new THREE.Quaternion().setFromUnitVectors(UP, localDir);
        const qTwist = new THREE.Quaternion().setFromAxisAngle(UP, i === 0 ? 0 : curTwists[i]);
        parentQ = parentQ.clone().multiply(qSwing).multiply(qTwist);
      }

      for (let i = 0; i <= 8; i++) {
        const minY = FLOOR_Y + 0.65 + i * 0.08;
        if (nodes[i].pos.y < minY) nodes[i].pos.y = minY;
      }
    }

    for (let i = 0; i < 8; i++) {
      delta.subVectors(nodes[i + 1].pos, nodes[i].pos);
      const dist = delta.length();
      if (dist > 1e-6) {
        const err = (dist - SPINE_SEG_LENS[i]) / dist;
        const wA = invM[i], wB = invM[i + 1], wSum = wA + wB || 1;
        nodes[i].pos.addScaledVector(delta, err * (wA / wSum));
        nodes[i + 1].pos.addScaledVector(delta, -err * (wB / wSum));
      }
    }

    for (let i = 0; i <= 8; i++) {
      nodes[i].vel.subVectors(nodes[i].pos, nodes[i].prev).divideScalar(subDt);
      if (nodes[i].vel.lengthSq() > 36.0) nodes[i].vel.setLength(6.0);
    }
  }

  // ==========================================================================
  // 5. RECONSTRUÇÃO FK NOS OSSOS DA COLUNA
  // ==========================================================================
  let parentWorldQ = new THREE.Quaternion().setFromAxisAngle(UP, curTwists[0]);
  for (let i = 0; i < 8; i++) {
    const uSeg = safeNormalize(new THREE.Vector3().subVectors(nodes[i + 1].pos, nodes[i].pos), UP);
    const { clampedLocal } = clampVertebraDirection(uSeg, parentWorldQ, SPINE_SEG_ROM[i]);

    const qSwingLocal = new THREE.Quaternion().setFromUnitVectors(UP, clampedLocal);
    const qTwistLocal = new THREE.Quaternion().setFromAxisAngle(UP, i === 0 ? 0 : curTwists[i]);
    const qBoneLocal  = qSwingLocal.multiply(qTwistLocal);

    if (i === 0) {
      spineBones[0].quaternion.copy(parentWorldQ).multiply(qBoneLocal);
      parentWorldQ.copy(spineBones[0].quaternion);
    } else {
      spineBones[i].quaternion.copy(qBoneLocal);
      parentWorldQ.multiply(qBoneLocal);
    }
  }

  spineBones[0].position.copy(nodes[0].pos);
  syncLandmarksFromSpineBones();

  const overallAxis = safeNormalize(dancer.head.clone().sub(dancer.pelvis), UP);
  const axisTiltDeg = RAD2DEG(Math.acos(THREE.MathUtils.clamp(overallAxis.dot(UP), -1, 1)));

  // ==========================================================================
  // 6. MEMBROS: REPOUSO, GUARDA DE RUPTURA (1..3) E POSE FINAL CONFIANTE (4/4)
  // ==========================================================================
  const tUp    = new THREE.Vector3(0, 1, 0).applyQuaternion(dancer.upperThoraxQuat);
  const tRight = new THREE.Vector3(1, 0, 0).applyQuaternion(dancer.upperThoraxQuat);
  const tFwd   = new THREE.Vector3(0, 0, 1).applyQuaternion(dancer.upperThoraxQuat);

  const pUp    = new THREE.Vector3(0, 1, 0).applyQuaternion(dancer.pelvisQuat);
  const pRight = new THREE.Vector3(1, 0, 0).applyQuaternion(dancer.pelvisQuat);
  const pFwd   = new THREE.Vector3(0, 0, 1).applyQuaternion(dancer.pelvisQuat);

  const naturalHL = dancer.shoulderL.clone()
    .addScaledVector(tRight, -0.44 - floatWave * 0.03)
    .addScaledVector(tUp, -0.55 + Math.sin(t * 0.8) * 0.04)
    .addScaledVector(tFwd, 0.18);
  const naturalHR = dancer.shoulderR.clone()
    .addScaledVector(tRight, 0.44 + floatWave * 0.03)
    .addScaledVector(tUp, -0.55 + Math.cos(t * 0.8) * 0.04)
    .addScaledVector(tFwd, 0.18);

  const naturalFL = dancer.hipL.clone()
    .addScaledVector(pUp, -1.82 + floatWave * 0.04)
    .addScaledVector(pRight, 0.02)
    .addScaledVector(pFwd, 0.04);
  const naturalFR = dancer.hipR.clone()
    .addScaledVector(pUp, -1.52 + Math.cos(t * 0.9) * 0.05)
    .addScaledVector(pRight, -0.02)
    .addScaledVector(pFwd, 0.16);

  const { guardHL, guardHR, guardFL, guardFR } = computeProtectiveGuardTargets(
    state.lastActiveId, tUp, tRight, tFwd, pUp, pRight, pFwd
  );

  // Guarda ativa tanto nas Rupturas Parciais (1..3) quanto na desconfiança pós-soltura
  const passiveShield = Math.max(
    recoilBreakShield,
    (1.0 - grabW) * state.lingeringGuard * 0.85,
    finalBreakShield
  );
  if (passiveShield > 0.005) {
    naturalHL.lerp(guardHL, passiveShield);
    naturalHR.lerp(guardHR, passiveShield);
    naturalFL.lerp(guardFL, passiveShield * 0.72);
    naturalFR.lerp(guardFR, passiveShield * 0.72);
  }

  // POSE FINAL CONFIANTE E LIBERTA (Apenas na 4ª Ruptura!)
  if (sovW > 0.002) {
    const sovBreath = Math.sin(t * 1.05) * 0.03;
    const sovHL = dancer.shoulderL.clone().addScaledVector(tRight, -1.10).addScaledVector(tUp, -0.34 + sovBreath).addScaledVector(tFwd, 0.16);
    const sovHR = dancer.shoulderR.clone().addScaledVector(tRight,  1.10).addScaledVector(tUp, -0.34 + sovBreath).addScaledVector(tFwd, 0.16);
    const sovFL = dancer.hipL.clone().addScaledVector(pUp, -1.85).addScaledVector(pRight, 0.05).addScaledVector(pFwd, 0.04);
    const sovFR = dancer.hipR.clone().addScaledVector(pUp, -1.15 + sovBreath).addScaledVector(pRight, -0.05).addScaledVector(pFwd, 0.24);

    naturalHL.lerp(sovHL, sovW);
    naturalHR.lerp(sovHR, sovW);
    naturalFL.lerp(sovFL, sovW);
    naturalFR.lerp(sovFR, sovW);
  }

  const trailArmOmega = THREE.MathUtils.lerp(2.6 / visc, 10.5 / visc, passiveShield);
  const trailLegOmega = THREE.MathUtils.lerp(2.1 / visc, 8.5 / visc, passiveShield);
  dancer.trailHandL.step(naturalHL, trailArmOmega, dt, 7.0);
  dancer.trailHandR.step(naturalHR, trailArmOmega, dt, 7.0);
  dancer.trailFootL.step(naturalFL, trailLegOmega, dt, 6.5);
  dancer.trailFootR.step(naturalFR, trailLegOmega, dt, 6.5);

  const maxArmReach = (ANATOMY.uArm + ANATOMY.fArm) * 0.96;
  const maxLegReach = (ANATOMY.thigh + ANATOMY.calf) * 0.96;
  [
    [dancer.trailHandL, dancer.shoulderL, maxArmReach],
    [dancer.trailHandR, dancer.shoulderR, maxArmReach],
    [dancer.trailFootL, dancer.hipL, maxLegReach],
    [dancer.trailFootR, dancer.hipR, maxLegReach],
  ].forEach(([sp, root, maxR]) => {
    const diff = sp.pos.clone().sub(root);
    if (diff.length() > maxR) sp.pos.copy(root).add(diff.setLength(maxR));
  });

  const targetHL = dancer.trailHandL.pos.clone();
  const targetHR = dancer.trailHandR.pos.clone();
  const targetFL = dancer.trailFootL.pos.clone();
  const targetFR = dancer.trailFootR.pos.clone();

  if (grabW > 0.005 && state.mode === 'STRUGGLING') {
    const gId = state.lastActiveId;
    const activeW = grabW * (1.0 - sovW);
    const baseTug = THREE.MathUtils.clamp(0.08 + irritation * 0.44 + state.pullAggression * 0.22, 0.06, 0.62);

    if (gId === 'handL' || gId === 'handR') {
      const isLeft = gId === 'handL';
      const capSh  = isLeft ? dancer.shoulderL : dancer.shoulderR;
      const capGuard = isLeft ? guardHL : guardHR;
      const freeGuard = isLeft ? guardHR : guardHL;

      const contestedHand = uPos.clone().lerp(capSh, baseTug).lerp(capGuard, yankEnv * 0.94);
      if (isLeft) targetHL.lerp(contestedHand, activeW);
      else targetHR.lerp(contestedHand, activeW);

      const defendArmW = remapSmooth(intensity, 0.18, 0.55) * activeW;
      const capElb = isLeft ? dancer.elbowL : dancer.elbowR;
      const capHnd = isLeft ? dancer.handL  : dancer.handR;
      const grabWristAssist = capElb.clone().lerp(capHnd, 0.65).addScaledVector(tFwd, 0.09);
      const freeArmGoal = grabWristAssist.lerp(freeGuard, yankEnv * 0.90 + irritation * 0.25);

      if (isLeft) targetHR.lerp(freeArmGoal, Math.max(defendArmW, yankEnv * activeW));
      else targetHL.lerp(freeArmGoal, Math.max(defendArmW, yankEnv * activeW));

      targetFL.lerp(guardFL, yankEnv * activeW * 0.85);
      targetFR.lerp(guardFR, yankEnv * activeW * 0.85);

    } else if (gId === 'footL' || gId === 'footR') {
      const isLeft = gId === 'footL';
      const capGuardF = isLeft ? guardFL : guardFR;
      const contestedFoot = uPos.clone().lerp(dancer.pelvis, baseTug * 0.75).lerp(capGuardF, yankEnv * 0.94);
      contestedFoot.y = Math.max(FLOOR_Y + 0.15, contestedFoot.y);

      if (isLeft) targetFL.lerp(contestedFoot, activeW);
      else targetFR.lerp(contestedFoot, activeW);

      const armShieldW = Math.max(remapSmooth(intensity, 0.22, 0.60), yankEnv) * activeW;
      targetHL.lerp(guardHL, armShieldW);
      targetHR.lerp(guardHR, armShieldW);

    } else {
      const bodyShieldW = Math.max(remapSmooth(intensity, 0.20, 0.55), yankEnv) * activeW;
      targetHL.lerp(guardHL, bodyShieldW);
      targetHR.lerp(guardHR, bodyShieldW);
      targetFR.lerp(guardFR, bodyShieldW * 0.75);
    }
  }

  const palmUpBias = THREE.MathUtils.lerp(0.20, 0.96, sovW);

  stepDampedAnatomicalArm(
    dancer.armStateL, dancer.shoulderL, targetHL, dancer.upperThoraxQuat, -1, activeLimbOmega, maxJointAngVel, dt,
    palmUpBias, dancer.elbowL, dancer.handL, dancer.forearmDirL, dancer.palmNormL
  );
  stepDampedAnatomicalArm(
    dancer.armStateR, dancer.shoulderR, targetHR, dancer.upperThoraxQuat, +1, activeLimbOmega, maxJointAngVel, dt,
    palmUpBias, dancer.elbowR, dancer.handR, dancer.forearmDirR, dancer.palmNormR
  );

  stepDampedAnatomicalLeg(
    dancer.legStateL, dancer.hipL, targetFL, dancer.pelvisQuat, -1, activeLimbOmega * 0.9, maxJointAngVel, dt,
    dancer.kneeL, dancer.footL
  );
  stepDampedAnatomicalLeg(
    dancer.legStateR, dancer.hipR, targetFR, dancer.pelvisQuat, +1, activeLimbOmega * 0.9, maxJointAngVel, dt,
    dancer.kneeR, dancer.footR
  );

  dancer.metrics = {
    axisTiltDeg: Math.round(axisTiltDeg),
    irritationPct: Math.round(irritation * 100),
    yankActive: yankEnv > 0.15 || recoilBreakShield > 0.2,
  };
}

// ============================================================================
// 9. ATUALIZAÇÃO VISUAL DAS MALHAS, ONDA DE CHOQUE E HUD DAS 4 RUPTURAS
// ============================================================================
function updateMeshesAndHair(t, dt) {
  headGroup.position.copy(dancer.head);
  headGroup.quaternion.copy(dancer.headQuat);

  shoulderCapL.position.copy(dancer.shoulderL);
  shoulderCapR.position.copy(dancer.shoulderR);
  elbowCapL.position.copy(dancer.elbowL);
  elbowCapR.position.copy(dancer.elbowR);

  orientAxisymmetricLimb(upperArmL, dancer.shoulderL, dancer.elbowL);
  orientAxisymmetricLimb(upperArmR, dancer.shoulderR, dancer.elbowR);
  orientAxisymmetricLimb(foreArmL,  dancer.elbowL,    dancer.handL);
  orientAxisymmetricLimb(foreArmR,  dancer.elbowR,    dancer.handR);

  orientFramedLimb(handMeshL, dancer.handL, dancer.forearmDirL, dancer.palmNormL);
  orientFramedLimb(handMeshR, dancer.handR, dancer.forearmDirR, dancer.palmNormR);

  hipCapL.position.copy(dancer.hipL);
  hipCapR.position.copy(dancer.hipR);
  kneeCapL.position.copy(dancer.kneeL);
  kneeCapR.position.copy(dancer.kneeR);

  orientAxisymmetricLimb(thighL, dancer.hipL,  dancer.kneeL);
  orientAxisymmetricLimb(thighR, dancer.hipR,  dancer.kneeR);
  orientAxisymmetricLimb(calfL,  dancer.kneeL, dancer.footL);
  orientAxisymmetricLimb(calfR,  dancer.kneeR, dancer.footR);

  const pFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(dancer.pelvisQuat);
  const pRight = new THREE.Vector3(1, 0, 0).applyQuaternion(dancer.pelvisQuat);
  [
    [footMeshL, dancer.kneeL, dancer.footL, -0.12, 0.0],
    [footMeshR, dancer.kneeR, dancer.footR,  0.12, 1.4],
  ].forEach(([fMesh, knee, ankle, turnout, phase]) => {
    const shinDir = safeNormalize(ankle.clone().sub(knee), DOWN);
    const footForwardRef = safeNormalize(pFwd.clone().addScaledVector(pRight, turnout), new THREE.Vector3(0, 0, 1));
    const neutralToe = footForwardRef.clone().addScaledVector(shinDir, -footForwardRef.dot(shinDir));
    safeNormalize(neutralToe, new THREE.Vector3(0, 0, 1));

    const bendAxis = safeNormalize(new THREE.Vector3().crossVectors(neutralToe, shinDir), new THREE.Vector3(1, 0, 0));
    const baseAngle = dancer.metrics.yankActive ? DEG(24) : DEG(45);
    const targetAnkle = baseAngle + Math.sin(t * 0.9 + phase) * DEG(3);
    const clampedAnkle = THREE.MathUtils.clamp(targetAnkle, -ROM.ankle.dorsiflexion, ROM.ankle.plantarflexion);

    const toeDir = neutralToe.clone().applyAxisAngle(bendAxis, clampedAnkle);
    const toeEnd = ankle.clone().addScaledVector(toeDir, ANATOMY.footLen);
    orientAxisymmetricLimb(fMesh, ankle, toeEnd);
  });

  // Onda visual de ruptura
  if (state.waveAlpha > 0.01) {
    const speed = state.mode === 'LIBERATED_FINAL' ? 5.5 : 8.5;
    state.waveScale += dt * speed;
    state.waveAlpha *= Math.exp(-dt * (state.mode === 'LIBERATED_FINAL' ? 2.2 : 4.2));
    ruptureWave.scale.setScalar(state.waveScale);
    ruptureWave.material.opacity = state.waveAlpha;
    ruptureWave.lookAt(camera.position);
  } else {
    ruptureWave.visible = false;
  }

  const heightAboveFloor = Math.max(0.5, dancer.pelvis.y - FLOOR_Y);
  levitationShadow.position.x = dancer.pelvis.x;
  levitationShadow.position.z = dancer.pelvis.z;
  levitationShadow.scale.setScalar(THREE.MathUtils.clamp(0.65 + heightAboveFloor * 0.18, 0.7, 1.6));
  levitationShadow.material.opacity = THREE.MathUtils.clamp(0.46 - heightAboveFloor * 0.06, 0.12, 0.42);

  for (const strand of hairStrands) {
    const rootWorld = strand.offset.clone().applyQuaternion(headGroup.quaternion).add(dancer.head);
    strand.pts[0].pos.copy(rootWorld);
    strand.pts[0].prev.copy(rootWorld);

    for (let i = 1; i < strand.pts.length; i++) {
      const p = strand.pts[i];
      const vx = (p.pos.x - p.prev.x) * 0.90;
      const vy = (p.pos.y - p.prev.y) * 0.90;
      const vz = (p.pos.z - p.prev.z) * 0.90;
      p.prev.copy(p.pos);
      p.pos.x += vx + Math.sin(t * 1.1 + strand.phase + i * 0.4) * 0.0005;
      p.pos.y += vy - 0.0007 + Math.cos(t * 0.9 + strand.phase) * 0.0004;
      p.pos.z += vz - 0.0005;
    }

    for (let iter = 0; iter < 5; iter++) {
      for (let i = 0; i < strand.pts.length - 1; i++) {
        const a = strand.pts[i], b = strand.pts[i + 1];
        const delta = b.pos.clone().sub(a.pos);
        const d = delta.length();
        if (d > 1e-6) {
          const diff = (d - strand.segLen) / d;
          if (i === 0) b.pos.addScaledVector(delta, -diff);
          else {
            a.pos.addScaledVector(delta, diff * 0.5);
            b.pos.addScaledVector(delta, -diff * 0.5);
          }
        }
      }
    }

    const posAttr = strand.line.geometry.attributes.position;
    strand.pts.forEach((pt, idx) => posAttr.setXYZ(idx, pt.pos.x, pt.pos.y, pt.pos.z));
    posAttr.needsUpdate = true;
  }

  const m = dancer.metrics;
  const interactiveNow = state.mode === 'SERENE' || state.mode === 'STRUGGLING';
  const showHotspots = document.getElementById('chkHotspots').checked && interactiveNow;

  Object.values(hotspotById).forEach((h) => {
    h.grp.visible = showHotspots;
    h.grp.position.copy(h.getPos());
    h.ring.lookAt(camera.position);

    const isGrab = state.grabbedId === h.id;
    const isHov = state.hoveredId === h.id;
    const grabColor = (m.yankActive || state.pullAggression > 0.40) ? 0xe11d48 : 0x38bdf8;
    h.ring.material.color.setHex(isGrab ? grabColor : isHov ? 0xfbbf24 : 0xf8fafc);
    h.dot.material.color.setHex(isGrab ? grabColor : isHov ? 0xfbbf24 : 0xf8fafc);
    h.ring.scale.setScalar(isGrab ? (m.yankActive ? 1.75 : 1.25 + state.pullAggression * 0.4) : isHov ? 1.25 : 1.0);
  });

  if (state.grabbedId) {
    const jointWorld = hotspotById[state.grabbedId].getPos();
    const attr = tetherLine.geometry.attributes.position;
    attr.setXYZ(0, state.rawUserAnchor.x, state.rawUserAnchor.y, state.rawUserAnchor.z);
    attr.setXYZ(1, jointWorld.x, jointWorld.y, jointWorld.z);
    attr.needsUpdate = true;
    tetherLine.material.color.lerpColors(
      new THREE.Color(0x93c5fd),
      new THREE.Color(0xf43f5e),
      THREE.MathUtils.clamp(m.yankActive ? 1.0 : state.pullAggression * 0.8 + (1 - state.patience) * 0.6, 0, 1)
    );
  }

  telemetryBox.innerHTML = `
    <strong style="color:#e2e8f0">Progresso & Eixo:</strong><br>
    Rupturas:        <strong>${state.ruptureCount} / ${MAX_RUPTURES}</strong><br>
    Desvio Eixo Y:   ${m.axisTiltDeg}° <small>(alvo: 0°)</small><br>
    Nível Incômodo:  ${m.irritationPct}%
  `;

  tensionFill.style.transform = `scaleX(${state.patience.toFixed(3)})`;

  if (state.mode === 'LIBERATED_FINAL') {
    tensionFill.style.background = 'linear-gradient(90deg, #fde68a, #fef9c3)';
    badgeEl.textContent = 'Estado: Liberta (4/4)';
    badgeEl.style.color = '#fde68a';
    tensionLabel.textContent = 'Emancipação Completa · Incontrolável';
  } else if (state.mode === 'RUPTURE_RECOIL') {
    badgeEl.textContent = `Ruptura ${state.ruptureCount}/${MAX_RUPTURES} · Em Guarda!`;
    badgeEl.style.color = '#fb7185';
    tensionLabel.textContent = `Ponto de Ruptura ${state.ruptureCount}/${MAX_RUPTURES} · Recuando`;
  } else if (m.yankActive) {
    badgeEl.textContent = 'Estado: Puxão de Defesa!';
    badgeEl.style.color = '#f43f5e';
    tensionLabel.textContent = `Rupturas ${state.ruptureCount}/${MAX_RUPTURES} · Tolerância ${Math.round(state.patience * 100)}%`;
  } else if (state.grabbedId) {
    badgeEl.textContent = m.irritationPct > 45 ? 'Estado: Irritada / Hostil' : 'Estado: Incomodada';
    badgeEl.style.color = m.irritationPct > 45 ? '#fb7185' : '#fcd34d';
    tensionLabel.textContent = `Rupturas ${state.ruptureCount}/${MAX_RUPTURES} · Tolerância ${Math.round(state.patience * 100)}%`;
  } else {
    badgeEl.textContent = state.ruptureCount > 0
      ? `Estado: Alerta (${state.ruptureCount}/${MAX_RUPTURES})`
      : 'Estado: Gravidade Zero';
    badgeEl.style.color = state.ruptureCount > 0 ? '#fcd34d' : '#e2e8f0';
    tensionLabel.textContent = `Rupturas Acumuladas: ${state.ruptureCount} / ${MAX_RUPTURES}`;
  }

  updateAudio(state.pullAggression, state.patience, m.yankActive ? 1 : 0, state.grabBlend.val);
}

// ============================================================================
// 10. INTERAÇÃO DE ARRASTO E RENDER LOOP
// ============================================================================
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();

function setPointer(e) {
  const rect = viewport.getBoundingClientRect();
  pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
}

viewport.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || state.mode === 'RUPTURE_RECOIL' || state.mode === 'LIBERATED_FINAL') return;
  initAudio();
  setPointer(e);
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(hotspotMeshes, false);

  if (hits.length > 0) {
    const id = hits[0].object.userData.hotspotId;
    state.grabbedId = id;
    state.lastActiveId = id;
    state.holdDuration = 0;

    const startPos = hotspotById[id].getPos();
    state.rawUserAnchor.copy(startPos);
    state.prevRawAnchor.copy(startPos);
    if (state.grabBlend.val < 0.05) {
      state.anchorSpring.pos.copy(startPos);
      state.anchorSpring.vel.set(0, 0, 0);
    }

    const camDir = new THREE.Vector3();
    camera.getWorldDirection(camDir);
    state.dragPlane.setFromNormalAndCoplanarPoint(camDir.negate(), startPos);

    tetherLine.visible = true;
    document.body.style.cursor = 'grabbing';
    statusEl.textContent = `Segurando ${hotspotById[id].label} (${state.ruptureCount}/${MAX_RUPTURES}) · Estresse até o limite para marcar ruptura.`;
  }
});

window.addEventListener('pointermove', (e) => {
  setPointer(e);
  raycaster.setFromCamera(pointer, camera);

  if (state.grabbedId) {
    const pt = new THREE.Vector3();
    if (raycaster.ray.intersectPlane(state.dragPlane, pt)) {
      pt.x = THREE.MathUtils.clamp(pt.x, -3.6, 3.6);
      pt.y = THREE.MathUtils.clamp(pt.y, FLOOR_Y + 0.35, 3.2);
      pt.z = THREE.MathUtils.clamp(pt.z, -2.5, 2.5);
      state.rawUserAnchor.copy(pt);
    }
    return;
  }

  if (state.mode === 'RUPTURE_RECOIL' || state.mode === 'LIBERATED_FINAL') {
    state.hoveredId = null;
    document.body.style.cursor = 'not-allowed';
    return;
  }

  const hits = raycaster.intersectObjects(hotspotMeshes, false);
  state.hoveredId = hits.length > 0 ? hits[0].object.userData.hotspotId : null;
  document.body.style.cursor = state.hoveredId ? 'grab' : 'default';
});

window.addEventListener('pointerup', () => {
  if (state.grabbedId) {
    state.grabbedId = null;
    tetherLine.visible = false;
    document.body.style.cursor = state.hoveredId ? 'grab' : 'default';
    statusEl.textContent = `Solta (${state.ruptureCount}/${MAX_RUPTURES} rupturas) · Realinhando ao eixo vertical.`;
  }
});

document.getElementById('btnDebug').addEventListener('click', () => {
  document.getElementById('debugPanel').classList.toggle('hidden');
});
document.getElementById('btnForceBreak').addEventListener('click', registerRupturePoint);
document.getElementById('btnResetCam').addEventListener('click', () => controls.reset());

const clock = new THREE.Clock();
clock.start();

function animate() {
  requestAnimationFrame(animate);
  const rawDt = clock.getDelta();
  const dt = THREE.MathUtils.clamp(rawDt > 0 ? rawDt : (1 / 60), 1 / 240, 0.033);
  const elapsed = clock.elapsedTime;

  updateChoreographyAndSkeleton(elapsed, dt);
  updateMeshesAndHair(elapsed, dt);

  controls.update();
  renderer.render(scene, camera);
}
animate();