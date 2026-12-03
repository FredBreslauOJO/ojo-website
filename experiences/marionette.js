import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const DEG = THREE.MathUtils.degToRad;
const MAX_RUPTURES = 4;

function safeNormalize(vec, fallback = new THREE.Vector3(0, 1, 0)) {
  const lenSq = vec.lengthSq();
  if (!Number.isFinite(lenSq) || lenSq < 1e-10) return vec.copy(fallback);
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
  constructor(initial = 0) { this.val = initial; this.vel = 0; }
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
    const dx = this.pos.x - goal.x, dy = this.pos.y - goal.y, dz = this.pos.z - goal.z;
    const cx = this.vel.x + omega * dx, cy = this.vel.y + omega * dy, cz = this.vel.z + omega * dz;
    this.pos.set(goal.x + (dx + cx * dt) * exp, goal.y + (dy + cy * dt) * exp, goal.z + (dz + cz * dt) * exp);
    this.vel.set((this.vel.x - cx * omega * dt) * exp, (this.vel.y - cy * omega * dt) * exp, (this.vel.z - cz * omega * dt) * exp);
    if (maxSpeed < Infinity && this.vel.lengthSq() > maxSpeed * maxSpeed) this.vel.setLength(maxSpeed);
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
    const dx = this.dir.x - goalDir.x, dy = this.dir.y - goalDir.y, dz = this.dir.z - goalDir.z;
    const cx = this.vel.x + omega * dx, cy = this.vel.y + omega * dy, cz = this.vel.z + omega * dz;
    this.dir.set(goalDir.x + (dx + cx * dt) * exp, goalDir.y + (dy + cy * dt) * exp, goalDir.z + (dz + cz * dt) * exp);
    this.vel.set((this.vel.x - cx * omega * dt) * exp, (this.vel.y - cy * omega * dt) * exp, (this.vel.z - cz * omega * dt) * exp);
    safeNormalize(this.dir, new THREE.Vector3(0, -1, 0));
    this.vel.addScaledVector(this.dir, -this.vel.dot(this.dir));
    if (this.vel.lengthSq() > maxAngularRate * maxAngularRate) this.vel.setLength(maxAngularRate);
    return this.dir;
  }
}

const SPINE_SEG_LENS   = [0.22, 0.22, 0.20, 0.20, 0.12, 0.11, 0.11, 0.16];
const SPINE_NODE_MASS  = [2.80, 1.50, 1.35, 1.50, 1.80, 0.55, 0.45, 0.70, 0.42];
const TOTAL_SPINE_MASS = SPINE_NODE_MASS.reduce((a, b) => a + b, 0);

const SPINE_SEG_ROM = [
  { flex: DEG(52), ext: DEG(52), lat: DEG(52), twist: DEG(180) },
  { flex: DEG(18), ext: DEG(13), lat: DEG(12), twist: DEG(6)   },
  { flex: DEG(18), ext: DEG(13), lat: DEG(12), twist: DEG(8)   },
  { flex: DEG(15), ext: DEG(12), lat: DEG(12), twist: DEG(16)  },
  { flex: DEG(15), ext: DEG(12), lat: DEG(12), twist: DEG(16)  },
  { flex: DEG(17), ext: DEG(18), lat: DEG(14), twist: DEG(22)  },
  { flex: DEG(18), ext: DEG(20), lat: DEG(14), twist: DEG(25)  },
  { flex: DEG(18), ext: DEG(22), lat: DEG(13), twist: DEG(25)  },
];

const ROM = {
  shoulder: { internalRot: DEG(-75), externalRot: DEG(92) },
  elbow:    { minFlexion: DEG(4), maxFlexion: DEG(144) },
  hip:      { internalRot: DEG(-30), externalRot: DEG(50) },
  knee:     { minFlexion: DEG(4), maxFlexion: DEG(138) },
  ankle:    { dorsiflexion: DEG(18), plantarflexion: DEG(58) },
};

const ANATOMY = { uArm: 0.66, fArm: 0.64, handLen: 0.21, thigh: 0.98, calf: 0.98, footLen: 0.28 };
const UP = new THREE.Vector3(0, 1, 0);
const DOWN = new THREE.Vector3(0, -1, 0);

export function createMarionetteExperience({ container, telemetry, onComplete }) {
  container.innerHTML = `
    <div class="exp-hud">
      <span class="exp-step">Ato III · Cabo de Guerra & Autonomia</span>
      <h2>As 4 Rupturas (<span id="marRuptureNum">0</span>/4)</h2>
      <p id="marStatusText">Arraste os pontos luminosos nas articulações. Conforme o incômodo cresce, ela arrancará o membro em proteção até conquistar a emancipação final.</p>
      <div id="marPips" style="display:flex;gap:10px;margin:10px 0 12px;">
        <span class="m-pip"></span><span class="m-pip"></span><span class="m-pip"></span><span class="m-pip"></span>
      </div>
      <div style="width:100%;height:4px;background:rgba(255,255,255,0.1);border-radius:99px;overflow:hidden;margin-bottom:14px;">
        <div id="marPatienceBar" style="width:100%;height:100%;background:linear-gradient(90deg,#e11d48,#f59e0b,#f8fafc);transform-origin:left;"></div>
      </div>
      <div class="exp-actions">
        <button id="btnMarAudio">Ativar Som Acústico</button>
        <button id="btnMarReset" style="display:none">Recomeçar 0/4</button>
        <button class="ghost-btn" id="btnMarForce">Forçar Ruptura ↓</button>
      </div>
    </div>
  `;

  // Estilo escopado dos marcadores de ruptura
  const localStyle = document.createElement('style');
  localStyle.textContent = `
    #sec-marionette .m-pip {
      width:10px; height:10px; transform:rotate(45deg);
      border:1.5px solid rgba(248,250,252,0.35); background:rgba(255,255,255,0.05);
      transition:all 0.35s ease;
    }
    #sec-marionette .m-pip.scored {
      background:#fb7185; border-color:#fda4af; box-shadow:0 0 10px rgba(244,63,94,0.8); transform:rotate(45deg) scale(1.2);
    }
    #sec-marionette .m-pip.final {
      background:#fde68a; border-color:#fef08a; box-shadow:0 0 14px rgba(253,230,138,0.9); transform:rotate(45deg) scale(1.3);
    }
  `;
  container.appendChild(localStyle);

  const statusText = container.querySelector('#marStatusText');
  const ruptureNumEl = container.querySelector('#marRuptureNum');
  const patienceBarEl = container.querySelector('#marPatienceBar');
  const pipEls = Array.from(container.querySelectorAll('.m-pip'));
  const btnReset = container.querySelector('#btnMarReset');

  // Áudio Acústico Isolado
  let audioCtx = null, celloOsc1 = null, celloOsc2 = null, celloGain = null, celloFilter = null;
  function initAudio() {
    if (audioCtx) { if (audioCtx.state === 'suspended') audioCtx.resume(); return; }
    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    celloOsc1 = audioCtx.createOscillator(); celloOsc2 = audioCtx.createOscillator();
    celloFilter = audioCtx.createBiquadFilter(); celloGain = audioCtx.createGain();
    celloOsc1.type = 'sawtooth'; celloOsc2.type = 'triangle';
    celloOsc1.frequency.value = 110; celloOsc2.frequency.value = 164.81;
    celloFilter.type = 'lowpass'; celloFilter.frequency.value = 260;
    celloGain.gain.value = 0;
    celloOsc1.connect(celloFilter); celloOsc2.connect(celloFilter);
    celloFilter.connect(celloGain); celloGain.connect(audioCtx.destination);
    celloOsc1.start(); celloOsc2.start();
  }

  function updateAudio(aggression, patience, yankActive, grabWeight) {
    if (!audioCtx || !celloGain) return;
    const now = audioCtx.currentTime;
    if (grabWeight > 0.05 && running) {
      const stress = 1 - patience;
      const vol = Math.min(0.13, (0.016 + aggression * 0.05 + stress * 0.045 + yankActive * 0.04) * grabWeight);
      celloGain.gain.setTargetAtTime(vol, now, 0.09);
      celloFilter.frequency.setTargetAtTime(240 + aggression * 620 + stress * 400 + yankActive * 480, now, 0.08);
    } else {
      celloGain.gain.setTargetAtTime(0, now, 0.25);
    }
  }

  function playYankSound(sev = 0.7) {
    if (!audioCtx) return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator(), g = audioCtx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(195 + sev * 90, now);
    osc.frequency.exponentialRampToValueAtTime(72, now + 0.22);
    g.gain.setValueAtTime(0.08 + sev * 0.06, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    osc.connect(g); g.connect(audioCtx.destination);
    osc.start(now); osc.stop(now + 0.26);
  }

  function playRuptureSound(num, isFinal) {
    initAudio();
    if (!audioCtx) return;
    const now = audioCtx.currentTime;
    const freqs = isFinal
      ? [146.83, 220.0, 293.66, 369.99, 440.0, 587.33]
      : [146.83 * (1 + num * 0.12), 220.0 * (1 + num * 0.12)];
    freqs.forEach((f, idx) => {
      const osc = audioCtx.createOscillator(), g = audioCtx.createGain();
      osc.type = isFinal ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(f, now + idx * 0.05);
      g.gain.setValueAtTime(0.075, now + idx * 0.05);
      g.gain.exponentialRampToValueAtTime(0.0006, now + (isFinal ? 4.2 : 1.3));
      osc.connect(g); g.connect(audioCtx.destination);
      osc.start(now + idx * 0.05); osc.stop(now + (isFinal ? 4.3 : 1.35));
    });
  }

  container.querySelector('#btnMarAudio').addEventListener('click', (e) => {
    initAudio();
    e.currentTarget.textContent = 'Som Ativo';
  });

  // Cena Three.js
  const FLOOR_Y = -2.75, FLOAT_PELVIS_Y = 0.34;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x14161b);
  scene.fog = new THREE.FogExp2(0x14161b, 0.038);

  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
  camera.position.set(0, 0.22, 9.4);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.14;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;z-index:1;';
  container.appendChild(renderer.domElement);

  scene.add(new THREE.HemisphereLight(0xdbe4f0, 0x18181b, 0.8));
  const windowSpot = new THREE.SpotLight(0xfff5ea, 62, 32, Math.PI * 0.25, 0.6, 1.4);
  windowSpot.position.set(2.8, 8.5, 4.8);
  windowSpot.castShadow = true;
  windowSpot.shadow.mapSize.set(1024, 1024);
  scene.add(windowSpot);

  const backRim = new THREE.DirectionalLight(0xcbd5e1, 1.75);
  backRim.position.set(-4.5, 3.8, -5.0);
  scene.add(backRim);

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(44, 44),
    new THREE.MeshStandardMaterial({ color: 0x1b1e24, roughness: 0.8, metalness: 0.06 })
  );
  floor.rotation.x = -Math.PI / 2; floor.position.y = FLOOR_Y; floor.receiveShadow = true;
  scene.add(floor);

  const levitationShadow = new THREE.Mesh(
    new THREE.CircleGeometry(0.85, 32),
    new THREE.MeshBasicMaterial({ color: 0x050608, transparent: true, opacity: 0.36, depthWrite: false })
  );
  levitationShadow.rotation.x = -Math.PI / 2; levitationShadow.position.y = FLOOR_Y + 0.006;
  scene.add(levitationShadow);

  const ruptureWave = new THREE.Mesh(
    new THREE.RingGeometry(0.22, 0.30, 48),
    new THREE.MeshBasicMaterial({ color: 0xfb7185, side: THREE.DoubleSide, transparent: true, opacity: 0 })
  );
  ruptureWave.visible = false;
  scene.add(ruptureWave);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.enableZoom = false;
  controls.target.set(0, 0, 0);
  controls.mouseButtons = { LEFT: null, MIDDLE: null, RIGHT: THREE.MOUSE.ROTATE };

  // Construção da Coluna SkinnedMesh de 8 Vértebras + Membros Rígidos
  const porcelainMat = new THREE.MeshStandardMaterial({ color: 0xe7e2dc, roughness: 0.42, metalness: 0.06 });
  const bodiceMat = new THREE.MeshStandardMaterial({ color: 0x1c1d22, roughness: 0.65, metalness: 0.04 });

  const BONE_CENTERS = [
    { y: 0.04, sigma: 0.16 }, { y: 0.28, sigma: 0.15 }, { y: 0.48, sigma: 0.15 }, { y: 0.68, sigma: 0.15 },
    { y: 0.86, sigma: 0.12 }, { y: 0.99, sigma: 0.08 }, { y: 1.10, sigma: 0.08 }, { y: 1.22, sigma: 0.08 },
  ];

  function buildSkinnedLathe(ctrlPts, radSegs, hSegs, ellipseFn) {
    const curve = new THREE.SplineCurve(ctrlPts.map(([y, r]) => new THREE.Vector2(r, y)));
    const geo = new THREE.LatheGeometry(curve.getPoints(hSegs), radSegs);
    const pos = geo.attributes.position;
    const count = pos.count;
    const sIdx = new Uint16Array(count * 4), sWgt = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      const vx = pos.getX(i), vy = pos.getY(i), vz = pos.getZ(i);
      const [sx, sz] = ellipseFn(vy);
      pos.setXYZ(i, vx * sx, vy, vz * sz);
      const raw = BONE_CENTERS.map((b, idx) => ({ idx, w: Math.exp(-0.5 * Math.pow((vy - b.y) / b.sigma, 2)) }));
      raw.sort((a, b) => b.w - a.w);
      const top4 = raw.slice(0, 4);
      const sum = top4.reduce((acc, it) => acc + it.w, 0) || 1;
      for (let k = 0; k < 4; k++) { sIdx[i * 4 + k] = top4[k].idx; sWgt[i * 4 + k] = top4[k].w / sum; }
    }
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(sIdx, 4));
    geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sWgt, 4));
    geo.computeVertexNormals();
    return geo;
  }

  const spineRigGroup = new THREE.Group();
  scene.add(spineRigGroup);
  const spineBones = [];
  for (let i = 0; i <= 7; i++) {
    const b = new THREE.Bone();
    if (i === 0) { b.position.set(0, 0, 0); spineRigGroup.add(b); }
    else { b.position.set(0, SPINE_SEG_LENS[i - 1], 0); spineBones[i - 1].add(b); }
    spineBones.push(b);
  }

  const torsoMesh = new THREE.SkinnedMesh(
    buildSkinnedLathe(
      [[-0.14,0.015],[-0.09,0.135],[0.02,0.202],[0.16,0.188],[0.30,0.148],[0.44,0.125],[0.58,0.150],[0.74,0.188],[0.85,0.164],[0.90,0.092],[0.92,0.068]],
      30, 56, (vy) => [THREE.MathUtils.lerp(1.08, 0.98, remapSmooth(vy, 0.78, 0.92)), THREE.MathUtils.lerp(0.72, 0.92, remapSmooth(vy, 0.78, 0.92))]
    ),
    bodiceMat
  );
  const neckMesh = new THREE.SkinnedMesh(
    buildSkinnedLathe(
      [[0.88,0.080],[0.95,0.065],[1.06,0.055],[1.18,0.058],[1.22,0.045]],
      24, 24, (vy) => [THREE.MathUtils.lerp(0.98, 0.96, remapSmooth(vy, 0.88, 1.02)), THREE.MathUtils.lerp(0.92, 0.98, remapSmooth(vy, 0.88, 1.02))]
    ),
    porcelainMat
  );
  [torsoMesh, neckMesh].forEach((sm) => { sm.castShadow = true; sm.receiveShadow = true; sm.frustumCulled = false; spineRigGroup.add(sm); });
  spineRigGroup.updateMatrixWorld(true);
  const sharedSkel = new THREE.Skeleton(spineBones);
  torsoMesh.bind(sharedSkel); neckMesh.bind(sharedSkel);
  spineBones[0].position.set(0, FLOAT_PELVIS_Y, 0);
  spineRigGroup.updateMatrixWorld(true);

  const headGroup = new THREE.Group();
  const cranium = new THREE.Mesh(new THREE.SphereGeometry(0.19, 26, 22), porcelainMat);
  cranium.scale.set(0.84, 1.12, 0.96); cranium.position.set(0, 0.08, 0); cranium.castShadow = true;
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.028, 0.11, 12), porcelainMat);
  nose.rotation.x = Math.PI * 0.45; nose.position.set(0, 0.07, 0.185);
  headGroup.add(cranium, nose);
  scene.add(headGroup);

  function createSeg(profile, len, mat = porcelainMat, sx = 1, sz = 1) {
    const geo = new THREE.LatheGeometry(profile.map(([t, r]) => new THREE.Vector2(r, t * len)), 24);
    if (sx !== 1 || sz !== 1) geo.scale(sx, 1, sz);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true; scene.add(m); return m;
  }
  function createCap(r, mat = porcelainMat) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 14), mat); m.castShadow = true; scene.add(m); return m;
  }

  const shoulderCapL = createCap(0.066, bodiceMat), shoulderCapR = createCap(0.066, bodiceMat);
  const elbowCapL = createCap(0.045), elbowCapR = createCap(0.045);
  const upperArmL = createSeg([[0,0.066],[0.3,0.062],[0.8,0.049],[1,0.044]], ANATOMY.uArm, bodiceMat);
  const upperArmR = createSeg([[0,0.066],[0.3,0.062],[0.8,0.049],[1,0.044]], ANATOMY.uArm, bodiceMat);
  const foreArmL  = createSeg([[0,0.045],[0.25,0.047],[0.85,0.032],[1,0.027]], ANATOMY.fArm);
  const foreArmR  = createSeg([[0,0.045],[0.25,0.047],[0.85,0.032],[1,0.027]], ANATOMY.fArm);
  const handMeshL = createSeg([[0,0.027],[0.45,0.035],[0.85,0.019],[1,0.005]], ANATOMY.handLen, porcelainMat, 1, 0.55);
  const handMeshR = createSeg([[0,0.027],[0.45,0.035],[0.85,0.019],[1,0.005]], ANATOMY.handLen, porcelainMat, 1, 0.55);

  const hipCapL = createCap(0.112, bodiceMat), hipCapR = createCap(0.112, bodiceMat);
  const kneeCapL = createCap(0.064), kneeCapR = createCap(0.064);
  const thighL = createSeg([[0,0.116],[0.35,0.110],[0.85,0.072],[1,0.064]], ANATOMY.thigh);
  const thighR = createSeg([[0,0.116],[0.35,0.110],[0.85,0.072],[1,0.064]], ANATOMY.thigh);
  const calfL  = createSeg([[0,0.063],[0.32,0.070],[0.75,0.043],[1,0.035]], ANATOMY.calf);
  const calfR  = createSeg([[0,0.063],[0.32,0.070],[0.75,0.043],[1,0.035]], ANATOMY.calf);
  const footMeshL = createSeg([[0,0.037],[0.35,0.041],[0.82,0.023],[1,0.008]], ANATOMY.footLen);
  const footMeshR = createSeg([[0,0.037],[0.35,0.041],[0.82,0.023],[1,0.008]], ANATOMY.footLen);

  function orientLimb(mesh, pA, pB) {
    mesh.position.copy(pA);
    mesh.quaternion.setFromUnitVectors(UP, safeNormalize(new THREE.Vector3().subVectors(pB, pA), UP));
  }
  function orientFramed(mesh, pStart, yDir, zNorm) {
    const y = safeNormalize(yDir.clone(), DOWN);
    const x = new THREE.Vector3().crossVectors(y, zNorm);
    if (x.lengthSq() < 1e-6) x.set(1, 0, 0); else x.normalize();
    const z = safeNormalize(new THREE.Vector3().crossVectors(x, y), new THREE.Vector3(0, 0, 1));
    mesh.position.copy(pStart);
    mesh.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
  }

  // Solvers Biomecânicos
  const distForFlex = (L1, L2, fl) => Math.sqrt(Math.max(0.001, L1 * L1 + L2 * L2 - 2 * L1 * L2 * Math.cos(Math.PI - fl)));

  function clampHumerus(dL, side) {
    let lat = smoothMax(dL.x * side, -0.72, 0.05);
    let up = smoothMin(dL.y, 0.985, 0.03);
    const backFloor = THREE.MathUtils.lerp(-0.81, -0.24, remapSmooth(up, -0.40, 0.55));
    const crossT = remapSmooth(lat, 0.08, -0.52) * (1 - remapSmooth(up, 0.42, 0.90));
    const reqFwd = Math.max(THREE.MathUtils.lerp(backFloor, 0.50, crossT), lat > 0.22 ? Math.max(backFloor, -0.76 * lat) : backFloor);
    return safeNormalize(new THREE.Vector3(lat * side, up, smoothMax(dL.z, reqFwd, 0.06)), DOWN);
  }

  function stepArm(st, shW, tgtW, thoQ, side, omega, maxW, dt, palmUp, outElb, outHnd, outFDir, outPNorm) {
    const L1 = ANATOMY.uArm, L2 = ANATOMY.fArm;
    const raw = tgtW.clone().sub(shW).applyQuaternion(thoQ.clone().invert());
    const tLat = smoothMax(raw.x * side, -0.72, 0.06);
    const crossT = remapSmooth(tLat, 0.10, -0.48) * (1 - remapSmooth(raw.y, 0.45, 0.92));
    const safeTgt = new THREE.Vector3(tLat * side, raw.y, smoothMax(raw.z, THREE.MathUtils.lerp(-0.78, 0.28, crossT), 0.07));

    const d = THREE.MathUtils.clamp(safeTgt.length() || 0.001, distForFlex(L1, L2, ROM.elbow.maxFlexion), distForFlex(L1, L2, ROM.elbow.minFlexion));
    const goalFlex = THREE.MathUtils.clamp(Math.PI - Math.acos(THREE.MathUtils.clamp((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2), -1, 1)), ROM.elbow.minFlexion, ROM.elbow.maxFlexion);

    const highT = remapSmooth(safeTgt.y, 0.05, 0.85);
    const pole = safeNormalize(new THREE.Vector3(
      THREE.MathUtils.lerp(0.60 + highT * 0.25 - crossT * 0.35, 0.25, palmUp) * side,
      THREE.MathUtils.lerp(-0.72, -0.92, palmUp),
      THREE.MathUtils.lerp(-0.36 + crossT * 0.48, -0.35, palmUp)
    )).lerp(st.lastOlec, 0.20);
    safeNormalize(pole);

    const chord = safeNormalize(safeTgt.clone(), DOWN);
    const cosA = THREE.MathUtils.clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
    const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
    const bend = pole.clone().addScaledVector(chord, -pole.dot(chord));
    if (bend.lengthSq() < 1e-6) bend.set(side, -1, 0);
    safeNormalize(bend);

    const goalU = clampHumerus(safeNormalize(chord.clone().multiplyScalar(cosA).addScaledVector(bend, sinA), DOWN), side);
    const neutralOlec = new THREE.Vector3(0.36 * side, 0, -0.933).normalize();
    const refOlec = neutralOlec.clone().applyQuaternion(new THREE.Quaternion().setFromUnitVectors(DOWN, goalU));
    const wantF = safeTgt.clone().addScaledVector(goalU, -L1);
    const candOlec = wantF.clone().negate().addScaledVector(goalU, wantF.dot(goalU));

    const defSup = THREE.MathUtils.lerp(DEG(16), DEG(58), palmUp);
    let goalRot = defSup;
    if (candOlec.lengthSq() > 0.0004) {
      candOlec.normalize();
      const rawTw = Math.atan2(new THREE.Vector3().crossVectors(refOlec, candOlec).dot(goalU), THREE.MathUtils.clamp(refOlec.dot(candOlec), -1, 1));
      const bw = remapSmooth(goalFlex, DEG(5), DEG(26)) * (1 - palmUp * 0.65);
      goalRot = THREE.MathUtils.clamp(THREE.MathUtils.lerp(defSup, -side * rawTw, bw), ROM.shoulder.internalRot, ROM.shoulder.externalRot);
    }

    const curU = clampHumerus(st.uSpring.step(goalU, omega, dt, maxW), side);
    st.uSpring.dir.copy(curU);
    const curRot = st.twistSpring.step(goalRot, omega * 0.95, dt, ROM.shoulder.internalRot, ROM.shoulder.externalRot);
    const curFl = st.flexSpring.step(goalFlex, omega * 1.15, dt, ROM.elbow.minFlexion, ROM.elbow.maxFlexion);

    const curOlec = safeNormalize(neutralOlec.clone().applyQuaternion(new THREE.Quaternion().setFromUnitVectors(DOWN, curU)).applyAxisAngle(curU, -side * curRot), neutralOlec);
    st.lastOlec.copy(curOlec);
    const curF = safeNormalize(curU.clone().multiplyScalar(Math.cos(curFl)).addScaledVector(curOlec, -Math.sin(curFl)), DOWN);

    const elbL = curU.clone().multiplyScalar(L1);
    const hndL = elbL.clone().addScaledVector(curF, L2);
    outElb.copy(elbL).applyQuaternion(thoQ).add(shW);
    outHnd.copy(hndL).applyQuaternion(thoQ).add(shW);
    safeNormalize(outFDir.copy(curF).applyQuaternion(thoQ), DOWN);
    safeNormalize(outPNorm.copy(curOlec).negate().applyQuaternion(thoQ), UP);
  }

  function stepLeg(st, hipW, tgtW, pelQ, side, omega, maxW, dt, outKnee, outFoot) {
    const L1 = ANATOMY.thigh, L2 = ANATOMY.calf;
    const safeTgt = tgtW.clone().sub(hipW).applyQuaternion(pelQ.clone().invert());
    const d = THREE.MathUtils.clamp(safeTgt.length() || 0.001, distForFlex(L1, L2, ROM.knee.maxFlexion), distForFlex(L1, L2, ROM.knee.minFlexion));
    const goalFl = THREE.MathUtils.clamp(Math.PI - Math.acos(THREE.MathUtils.clamp((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2), -1, 1)), ROM.knee.minFlexion, ROM.knee.maxFlexion);

    const pole = new THREE.Vector3(0.22 * side, 0.12, 0.968).normalize();
    const chord = safeNormalize(safeTgt.clone(), DOWN);
    const cosA = THREE.MathUtils.clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1);
    const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
    const bend = safeNormalize(pole.clone().addScaledVector(chord, -pole.dot(chord)), new THREE.Vector3(0, 0, 1));

    const rawU = safeNormalize(chord.clone().multiplyScalar(cosA).addScaledVector(bend, sinA), DOWN);
    const clampFemur = (v) => safeNormalize(new THREE.Vector3(smoothMin(smoothMax(v.x * side, -0.28, 0.04), 0.82, 0.05) * side, smoothMin(v.y, 0.62, 0.05), smoothMax(v.z, -0.62, 0.05)), DOWN);
    const goalU = clampFemur(rawU);

    const curU = clampFemur(st.uSpring.step(goalU, omega, dt, maxW));
    st.uSpring.dir.copy(curU);
    const curFl = st.flexSpring.step(goalFl, omega * 1.1, dt, ROM.knee.minFlexion, ROM.knee.maxFlexion);

    const patella = safeNormalize(new THREE.Vector3(0.20 * side, 0, 0.980).normalize().applyQuaternion(new THREE.Quaternion().setFromUnitVectors(DOWN, curU)).applyAxisAngle(curU, side * DEG(12)));
    const shin = safeNormalize(curU.clone().multiplyScalar(Math.cos(curFl)).addScaledVector(patella, -Math.sin(curFl)), DOWN);

    const kL = curU.clone().multiplyScalar(L1);
    const fL = kL.clone().addScaledVector(shin, L2);
    outKnee.copy(kL).applyQuaternion(pelQ).add(hipW);
    outFoot.copy(fL).applyQuaternion(pelQ).add(hipW);
    if (outFoot.y < FLOOR_Y + 0.12) outFoot.y = FLOOR_Y + 0.12;
  }

  function clampVertebra(uW, parentQ, rom) {
    const vL = uW.clone().applyQuaternion(parentQ.clone().invert());
    if (!Number.isFinite(vL.y) || vL.y <= 0.08) vL.y = 0.08;
    let aSag = Math.atan2(vL.z, vL.y), aLat = Math.atan2(-vL.x, vL.y);
    const r = Math.hypot(aSag / (aSag >= 0 ? rom.flex : rom.ext), aLat / rom.lat);
    if (r > 1) { aSag /= r; aLat /= r; }
    const cL = safeNormalize(new THREE.Vector3(-Math.tan(aLat), 1, Math.tan(aSag)), UP);
    return { clampedLocal: cL, clampedWorld: safeNormalize(cL.clone().applyQuaternion(parentQ), UP), wasClamped: r > 1 };
  }

  // Estado da Coluna e Bailarina
  const spineNodes = [];
  let accY = FLOAT_PELVIS_Y;
  for (let i = 0; i <= 8; i++) {
    spineNodes.push({ pos: new THREE.Vector3(0, accY, 0), prev: new THREE.Vector3(0, accY, 0), vel: new THREE.Vector3(), baseMass: SPINE_NODE_MASS[i] });
    if (i < 8) accY += SPINE_SEG_LENS[i];
  }
  const twistSprings = Array.from({ length: 8 }, () => new SpringScalar(0));

  const dancer = {
    pelvis: new THREE.Vector3(0, FLOAT_PELVIS_Y, 0), chest: new THREE.Vector3(), head: new THREE.Vector3(), headCenter: new THREE.Vector3(),
    pelvisQuat: new THREE.Quaternion(), upperThoraxQuat: new THREE.Quaternion(), headQuat: new THREE.Quaternion(),
    shoulderL: new THREE.Vector3(), elbowL: new THREE.Vector3(), handL: new THREE.Vector3(-0.72, FLOAT_PELVIS_Y + 0.22, 0.16),
    shoulderR: new THREE.Vector3(), elbowR: new THREE.Vector3(), handR: new THREE.Vector3( 0.72, FLOAT_PELVIS_Y + 0.25, 0.16),
    forearmDirL: new THREE.Vector3(0, -1, 0), palmNormL: new THREE.Vector3(0, 1, 0),
    forearmDirR: new THREE.Vector3(0, -1, 0), palmNormR: new THREE.Vector3(0, 1, 0),
    hipL: new THREE.Vector3(), kneeL: new THREE.Vector3(), footL: new THREE.Vector3(-0.14, FLOAT_PELVIS_Y - 1.84, 0.04),
    hipR: new THREE.Vector3(), kneeR: new THREE.Vector3(), footR: new THREE.Vector3( 0.14, FLOAT_PELVIS_Y - 1.56, 0.12),
    trailHL: new SpringVec3(-0.72, FLOAT_PELVIS_Y + 0.22, 0.16), trailHR: new SpringVec3(0.72, FLOAT_PELVIS_Y + 0.25, 0.16),
    trailFL: new SpringVec3(-0.14, FLOAT_PELVIS_Y - 1.84, 0.04), trailFR: new SpringVec3(0.14, FLOAT_PELVIS_Y - 1.56, 0.12),
    armL: { uSpring: new SpringUnitDir(-0.42, -0.89, 0.12), twistSpring: new SpringScalar(DEG(24)), flexSpring: new SpringScalar(DEG(22)), lastOlec: new THREE.Vector3(-0.36, 0, -0.933) },
    armR: { uSpring: new SpringUnitDir( 0.42, -0.89, 0.12), twistSpring: new SpringScalar(DEG(24)), flexSpring: new SpringScalar(DEG(22)), lastOlec: new THREE.Vector3( 0.36, 0, -0.933) },
    legL: { uSpring: new SpringUnitDir(-0.03, -0.99, 0.06), flexSpring: new SpringScalar(DEG(16)) },
    legR: { uSpring: new SpringUnitDir( 0.03, -0.90, 0.42), flexSpring: new SpringScalar(DEG(48)) },
  };

  function syncBones() {
    spineRigGroup.updateMatrixWorld(true);
    spineBones[0].getWorldPosition(dancer.pelvis);
    spineBones[0].getWorldQuaternion(dancer.pelvisQuat);
    dancer.chest.set(0, 0.10, 0.05).applyMatrix4(spineBones[3].matrixWorld);
    spineBones[4].getWorldQuaternion(dancer.upperThoraxQuat);
    dancer.shoulderL.set(-0.29, 0.02, -0.01).applyMatrix4(spineBones[4].matrixWorld);
    dancer.shoulderR.set( 0.29, 0.02, -0.01).applyMatrix4(spineBones[4].matrixWorld);
    dancer.hipL.set(-0.165, -0.04, 0).applyMatrix4(spineBones[0].matrixWorld);
    dancer.hipR.set( 0.165, -0.04, 0).applyMatrix4(spineBones[0].matrixWorld);
    spineBones[7].getWorldPosition(dancer.head);
    spineBones[7].getWorldQuaternion(dancer.headQuat);
    dancer.headCenter.set(0, 0.08, 0.02).applyMatrix4(spineBones[7].matrixWorld);
  }
  syncBones();

  // Cabelos em Microgravidade
  const hairStrands = [];
  const hairMat = new THREE.LineBasicMaterial({ color: 0x272422, transparent: true, opacity: 0.78 });
  for (let s = 0; s < 12; s++) {
    const ang = (s / 11 - 0.5) * Math.PI * 0.85;
    const offset = new THREE.Vector3(Math.sin(ang) * 0.13, 0.14, -0.12 - Math.cos(ang) * 0.05);
    const rootInit = offset.clone().applyQuaternion(dancer.headQuat).add(dancer.head);
    const pts = Array.from({ length: 7 }, (_, i) => ({
      pos: new THREE.Vector3(rootInit.x, rootInit.y - i * 0.105, rootInit.z - i * 0.02),
      prev: new THREE.Vector3(rootInit.x, rootInit.y - i * 0.105, rootInit.z - i * 0.02),
    }));
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts.map((p) => p.pos)), hairMat);
    scene.add(line);
    hairStrands.push({ offset, pts, line, segLen: 0.105, phase: s * 0.7 });
  }

  // Hotspots
  const HOTSPOTS = [
    { id: 'handL',  label: 'Pulso Esquerdo',   getPos: () => dancer.handL },
    { id: 'handR',  label: 'Pulso Direito',    getPos: () => dancer.handR },
    { id: 'footL',  label: 'Tornozelo Esq.',   getPos: () => dancer.footL },
    { id: 'footR',  label: 'Tornozelo Dir.',   getPos: () => dancer.footR },
    { id: 'head',   label: 'Cabeça',           getPos: () => dancer.headCenter },
    { id: 'chest',  label: 'Esterno / Torso',  getPos: () => dancer.chest },
    { id: 'pelvis', label: 'Centro / Quadril', getPos: () => dancer.pelvis },
  ];
  const hotspotMeshes = [], hotspotById = {};
  HOTSPOTS.forEach((def) => {
    const grp = new THREE.Group();
    const hit = new THREE.Mesh(new THREE.SphereGeometry(0.38, 12, 12), new THREE.MeshBasicMaterial({ visible: false }));
    hit.userData.hotspotId = def.id; hotspotMeshes.push(hit);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.09, 0.125, 32), new THREE.MeshBasicMaterial({ color: 0xf8fafc, side: THREE.DoubleSide, transparent: true, opacity: 0.55 }));
    const dot = new THREE.Mesh(new THREE.SphereGeometry(0.04, 16, 16), new THREE.MeshBasicMaterial({ color: 0xf8fafc, transparent: true, opacity: 0.85 }));
    grp.add(hit, ring, dot); scene.add(grp);
    hotspotById[def.id] = { ...def, grp, ring, dot };
  });

  const tetherLine = new THREE.Line(
    new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
    new THREE.LineBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.85 })
  );
  tetherLine.visible = false;
  scene.add(tetherLine);

  const state = {
    mode: 'SERENE',
    ruptureCount: 0,
    patience: 1.0,
    recoilTimer: 0,
    recoilDuration: 2.4,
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
    peakAggression: 0.35,
    totalYanks: 0,
    completedSent: false,
  };

  function syncPips() {
    const isFinal = state.ruptureCount >= MAX_RUPTURES;
    ruptureNumEl.textContent = String(state.ruptureCount);
    pipEls.forEach((el, idx) => {
      el.classList.toggle('scored', idx < state.ruptureCount && !isFinal);
      el.classList.toggle('final', isFinal);
    });
    btnReset.style.display = isFinal ? 'inline-block' : 'none';
  }

  function triggerYank(sev = 0.75) {
    state.yankDuration = 0.68 + sev * 0.45;
    state.yankTimer = state.yankDuration;
    state.yankPower = sev;
    state.reflexCharge = 0;
    state.totalYanks++;
    state.yankCooldown = THREE.MathUtils.lerp(1.3, 0.42, 1 - state.patience);

    const away = safeNormalize(dancer.chest.clone().sub(state.anchorSpring.pos), new THREE.Vector3(0, 0.2, -1));
    spineNodes.forEach((n, idx) => n.vel.addScaledVector(away, (1.15 + sev * 1.4) * (idx >= 2 && idx <= 5 ? 1.25 : 0.85)));
    playYankSound(sev);
    statusText.textContent = 'REAÇÃO DEFENSIVA · Puxou o membro de volta em pose de escudo!';
  }

  function registerRupture() {
    if (state.mode === 'LIBERATED_FINAL') return;
    const origin = hotspotById[state.lastActiveId]?.getPos() || dancer.chest;
    const recoil = safeNormalize(dancer.chest.clone().sub(state.anchorSpring.pos), new THREE.Vector3(0, 0.25, -0.8));

    state.grabbedId = null;
    state.pullAggression = 0;
    state.yankTimer = 0;
    tetherLine.visible = false;
    container.style.cursor = 'default';

    state.ruptureCount = Math.min(MAX_RUPTURES, state.ruptureCount + 1);
    const isFinal = state.ruptureCount >= MAX_RUPTURES;

    ruptureWave.position.copy(origin);
    ruptureWave.material.color.setHex(isFinal ? 0xfef08a : 0xfb7185);
    state.waveScale = 1; state.waveAlpha = 0.95; ruptureWave.visible = true;
    syncPips();

    telemetry.updateMetrics({
      ruptureCount: state.ruptureCount,
      peakAggression: state.peakAggression,
      defensiveYanks: state.totalYanks,
      marionetteCompleted: isFinal,
    });

    if (!isFinal) {
      state.mode = 'RUPTURE_RECOIL';
      state.recoilTimer = state.recoilDuration;
      state.patience = 0;
      state.lingeringGuard = 0.45 + state.ruptureCount * 0.16;
      spineNodes.forEach((n) => n.vel.addScaledVector(recoil, 1.8));
      playRuptureSound(state.ruptureCount, false);
      statusText.textContent = `Ruptura ${state.ruptureCount}/4 marcada! Ela recuou em guarda protetora.`;
    } else {
      state.mode = 'LIBERATED_FINAL';
      state.liberationElapsed = 0;
      state.patience = 1;
      state.lingeringGuard = 0;
      spineNodes.forEach((n) => n.vel.addScaledVector(recoil, 1.6));
      playRuptureSound(4, true);
      patienceBarEl.style.background = 'linear-gradient(90deg, #fde68a, #fef9c3)';
      statusText.textContent = '4/4 Rupturas: Livre e confiante! Esculpindo seu Cristal no rodapé...';

      if (!state.completedSent) {
        state.completedSent = true;
        setTimeout(() => onComplete(), 2800);
      }
    }
  }

  btnReset.addEventListener('click', () => {
    state.mode = 'SERENE'; state.ruptureCount = 0; state.patience = 1;
    state.lingeringGuard = 0; state.completedSent = false;
    patienceBarEl.style.background = 'linear-gradient(90deg,#e11d48,#f59e0b,#f8fafc)';
    syncPips();
    statusText.textContent = 'Ciclo reiniciado (0/4).';
  });
  container.querySelector('#btnMarForce').addEventListener('click', registerRupture);

  const idealNodes = Array.from({ length: 9 }, () => new THREE.Vector3());

  function stepSimulation(t, dt) {
    const visc = 1.15, rebel = 1.25;
    const ruptureMem = state.mode === 'LIBERATED_FINAL' ? 0 : (state.ruptureCount / 3);

    const mouseSpeed = state.grabbedId ? state.rawUserAnchor.distanceTo(state.prevRawAnchor) / Math.max(dt, 0.008) : 0;
    state.prevRawAnchor.copy(state.rawUserAnchor);

    if (state.grabbedId) {
      state.holdDuration += dt;
      const stretch = state.rawUserAnchor.distanceTo(hotspotById[state.grabbedId].getPos());
      const rawAggr = THREE.MathUtils.clamp(remapSmooth(mouseSpeed, 0.35, 3.6) * 0.85 + remapSmooth(stretch, 0.30, 1.45) * 0.5, 0, 1);
      state.pullAggression = THREE.MathUtils.lerp(state.pullAggression, rawAggr, 1 - Math.exp(-dt * (rawAggr > state.pullAggression ? 8 : 1.6)));
      state.peakAggression = Math.max(state.peakAggression, state.pullAggression);
    } else {
      state.holdDuration = 0;
      state.pullAggression *= Math.exp(-dt * 2.8);
    }

    if (state.yankTimer > 0) state.yankTimer = Math.max(0, state.yankTimer - dt);
    if (state.yankCooldown > 0) state.yankCooldown = Math.max(0, state.yankCooldown - dt);

    if (state.mode === 'LIBERATED_FINAL') {
      state.liberationElapsed += dt;
      state.patience = 1;
      windowSpot.intensity = THREE.MathUtils.lerp(windowSpot.intensity, 80, 1 - Math.exp(-dt * 1.5));
    } else if (state.mode === 'RUPTURE_RECOIL') {
      state.recoilTimer -= dt;
      state.patience = THREE.MathUtils.clamp(1 - state.recoilTimer / state.recoilDuration, 0, 1);
      if (state.recoilTimer <= 0) {
        state.mode = 'SERENE'; state.patience = 1;
        statusText.textContent = `Alerta (${state.ruptureCount}/4 rupturas) · Mais reativa ao próximo toque.`;
      }
    } else if (state.grabbedId) {
      state.mode = 'STRUGGLING';
      state.lastActiveId = state.grabbedId;
      const distC = state.rawUserAnchor.distanceTo(new THREE.Vector3(0, FLOAT_PELVIS_Y + 0.45, 0));
      const drain = ((0.032 + remapSmooth(state.holdDuration, 1.0, 5.0) * 0.055 + Math.max(0, distC - 1.0) * 0.03)
        + ((state.pullAggression * state.pullAggression) * 0.55 + state.pullAggression * distC * 0.095) * rebel) * (1 + ruptureMem * 0.35);
      state.patience = Math.max(0, state.patience - drain * dt);

      const irrit = 1 - state.patience;
      state.lingeringGuard = Math.max(state.lingeringGuard, remapSmooth(irrit, 0.15, 0.72) * 0.92);

      if (mouseSpeed > (2.7 - ruptureMem * 0.5) && state.yankTimer <= 0 && state.holdDuration > 0.10) {
        state.patience = Math.max(0, state.patience - 0.09);
        if (state.patience > 0.02) triggerYank(THREE.MathUtils.clamp(0.65 + irrit * 0.35, 0.65, 1));
      }
      if (state.yankTimer <= 0 && state.yankCooldown <= 0 && state.holdDuration > THREE.MathUtils.lerp(1.0, 0.45, ruptureMem)) {
        state.reflexCharge += (0.45 + irrit * 1.55 + state.pullAggression * 2.0 + ruptureMem * 0.65) * rebel * dt;
        if (state.reflexCharge >= 1 && state.patience > 0.03) triggerYank(0.55 + irrit * 0.45);
      }
      if (state.patience <= 0.001) registerRupture();
    } else {
      state.mode = 'SERENE';
      state.reflexCharge = Math.max(0, state.reflexCharge - dt * 0.8);
      state.patience = Math.min(1, state.patience + dt * 0.18);
      state.lingeringGuard = Math.max(ruptureMem * 0.24, state.lingeringGuard - dt * 0.5);
    }

    const yankEnv = (state.yankTimer > 0 && state.yankDuration > 0)
      ? remapSmooth(state.yankDuration - state.yankTimer, 0, 0.09) * remapSmooth(state.yankTimer, 0, 0.28) * state.yankPower
      : 0;
    const recoilShield = state.mode === 'RUPTURE_RECOIL'
      ? remapSmooth(state.recoilDuration - state.recoilTimer, 0, 0.12) * remapSmooth(state.recoilTimer, 0, 0.75)
      : 0;
    const finalBreakShield = state.mode === 'LIBERATED_FINAL' ? (1 - remapSmooth(state.liberationElapsed, 0.15, 0.95)) : 0;
    const sovW = state.sovereignBlend.step((state.mode === 'LIBERATED_FINAL' && state.liberationElapsed > 0.35) ? 1 : 0, 2.4 / visc, dt, 0, 1);

    const irritation = (state.mode === 'LIBERATED_FINAL' || state.mode === 'RUPTURE_RECOIL') ? 0 : (1 - state.patience);
    const intensity = THREE.MathUtils.clamp(state.pullAggression * 0.65 + irritation * 0.75 + ruptureMem * 0.2, 0, 1);
    const burst = Math.max(yankEnv, recoilShield);

    const uPos = state.anchorSpring.step(state.rawUserAnchor, 6.8 / visc, dt, 7.0);
    const grabW = state.grabBlend.step(state.grabbedId ? 1 : 0, state.grabbedId ? 5.8 / visc : 2.8 / visc, dt, 0, 1);
    const shieldW = THREE.MathUtils.clamp(Math.max(yankEnv, recoilShield * 0.95, (1 - grabW) * state.lingeringGuard * 0.85, finalBreakShield * 0.9), 0, 1);

    const floatWave = Math.sin(t * 0.95);
    const restPelvis = new THREE.Vector3(0, FLOAT_PELVIS_Y + floatWave * 0.07, 0);
    if (sovW > 0.001) restPelvis.lerp(new THREE.Vector3(0, FLOAT_PELVIS_Y + 0.18 + Math.sin(t * 1.05) * 0.05, 0.08), sovW);

    const postP = [DEG(-2), DEG(-2), DEG(2.5), DEG(2.5), DEG(-0.5), DEG(-0.5), 0, 0];
    const goalTw = [0, 0, 0, 0, 0, 0, 0, 0];
    const pullDir = safeNormalize(uPos.clone().sub(new THREE.Vector3(0, FLOAT_PELVIS_Y + 0.45, 0)), new THREE.Vector3(1, 0, 0));

    if (shieldW > 0.01 || (grabW > 0.01 && state.mode === 'STRUGGLING')) {
      const defC = (shieldW * 0.95 + grabW * intensity * 0.35) * (1 - sovW);
      postP[1] += DEG(5) * defC; postP[2] += DEG(8) * defC; postP[3] += DEG(9) * defC;
      postP[4] += DEG(8) * defC; postP[5] += DEG(6) * defC; postP[6] += DEG(4) * defC; postP[7] -= DEG(8) * defC;
      if (state.lastActiveId === 'handL' || state.lastActiveId === 'handR') {
        const sgn = state.lastActiveId === 'handL' ? 1 : -1;
        const tw = THREE.MathUtils.lerp(sgn * DEG(7), -sgn * DEG(14), shieldW) * (1 - sovW);
        const act = Math.max(grabW, shieldW);
        goalTw[2] += tw * 0.5 * act; goalTw[3] += tw * act; goalTw[4] += tw * act;
        goalTw[6] -= tw * 0.85 * shieldW; goalTw[7] -= tw * 0.85 * shieldW;
      }
    }

    if (sovW > 0.001) {
      const sovP = [DEG(2), DEG(1), DEG(-1.5), DEG(-3.5), DEG(-2), DEG(-2), DEG(-3.5), DEG(-3.5)];
      for (let i = 0; i < 8; i++) { postP[i] = THREE.MathUtils.lerp(postP[i], sovP[i], sovW); goalTw[i] *= (1 - sovW); }
    }

    const twOmega = THREE.MathUtils.lerp((4.4 / visc) * (1 + intensity * 0.5), 12.0 / visc, burst);
    const curTw = twistSprings.map((sp, i) => sp.step(goalTw[i], twOmega, dt, -SPINE_SEG_ROM[i].twist, SPINE_SEG_ROM[i].twist));

    idealNodes[0].copy(restPelvis);
    let idQ = new THREE.Quaternion().setFromAxisAngle(UP, curTw[0]);
    for (let i = 0; i < 8; i++) {
      idQ.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(postP[i], i === 0 ? 0 : curTw[i], 0, 'YXZ')));
      idealNodes[i + 1].copy(idealNodes[i]).addScaledVector(UP.clone().applyQuaternion(idQ), SPINE_SEG_LENS[i]);
    }
    const idealCOM = new THREE.Vector3();
    for (let i = 0; i <= 8; i++) idealCOM.addScaledVector(idealNodes[i], SPINE_NODE_MASS[i] / TOTAL_SPINE_MASS);

    // Substeps XPBD da Coluna
    const subDt = Math.max(dt / 2, 0.001);
    const decay = Math.exp(-(6.8 / visc) * subDt);
    const rightOmega = (state.mode === 'LIBERATED_FINAL' || state.mode === 'RUPTURE_RECOIL' ? 4.6 : state.grabbedId ? THREE.MathUtils.lerp(2.2, 5.2, Math.max(intensity, yankEnv)) : 4.2) / visc;
    const rightK = rightOmega * rightOmega;

    for (let step = 0; step < 2; step++) {
      for (let i = 0; i <= 8; i++) { spineNodes[i].prev.copy(spineNodes[i].pos); spineNodes[i].vel.multiplyScalar(decay); }
      const curCOM = new THREE.Vector3();
      for (let i = 0; i <= 8; i++) curCOM.addScaledVector(spineNodes[i].pos, spineNodes[i].baseMass / TOTAL_SPINE_MASS);
      for (let i = 0; i <= 8; i++) {
        const upPos = curCOM.clone().add(idealNodes[i]).sub(idealCOM);
        spineNodes[i].vel.addScaledVector(upPos.sub(spineNodes[i].pos), rightK * subDt);
      }

      const counterOff = (grabW > 0.02 && state.mode === 'STRUGGLING') ? pullDir.clone().multiplyScalar(-(0.08 + intensity * 0.82 + yankEnv * 0.65) * rebel * grabW) : new THREE.Vector3();
      const comOmega = (state.mode === 'LIBERATED_FINAL' ? 3.8 : state.grabbedId ? THREE.MathUtils.lerp(0.95, 3.8, Math.max(intensity, yankEnv)) : 3.3) / visc;
      const comAcc = idealCOM.clone().add(counterOff).sub(curCOM).multiplyScalar(comOmega * comOmega);
      for (let i = 0; i <= 8; i++) spineNodes[i].vel.addScaledVector(comAcc, subDt);

      const invM = spineNodes.map((n) => 1 / n.baseMass);
      if (grabW > 0.01 && state.mode === 'STRUGGLING') {
        const gId = state.lastActiveId;
        const effRes = THREE.MathUtils.lerp(THREE.MathUtils.clamp(0.08 + intensity * 0.48, 0.06, 0.58), 0.96, yankEnv);
        const auth = (1 - effRes) * grabW;
        if (gId === 'head') {
          const hTgt = uPos.clone().lerp(curCOM.clone().add(idealNodes[7]).sub(idealCOM), effRes);
          const pD = hTgt.sub(spineNodes[7].pos.clone().lerp(spineNodes[8].pos, 0.5));
          spineNodes[8].vel.addScaledVector(pD, (32 / visc) * grabW * subDt);
          spineNodes[7].vel.addScaledVector(pD, (28 / visc) * grabW * subDt);
          invM[7] *= (1 - 0.75 * auth); invM[8] *= (1 - 0.75 * auth);
        } else if (gId === 'chest') {
          const pD = uPos.clone().lerp(curCOM.clone().add(idealNodes[3]).sub(idealCOM), effRes).sub(spineNodes[3].pos);
          spineNodes[3].vel.addScaledVector(pD, (32 / visc) * grabW * subDt);
          invM[3] *= (1 - 0.78 * auth);
        } else if (gId === 'pelvis') {
          const pD = uPos.clone().lerp(curCOM.clone().add(idealNodes[0]).sub(idealCOM), effRes).sub(spineNodes[0].pos);
          spineNodes[0].vel.addScaledVector(pD, (32 / visc) * grabW * subDt);
          invM[0] *= (1 - 0.78 * auth);
        } else if (gId === 'handL' || gId === 'handR') {
          const sh = gId === 'handL' ? dancer.shoulderL : dancer.shoulderR;
          const armV = uPos.clone().lerp(sh, effRes).sub(sh);
          const dist = armV.length(), maxA = ANATOMY.uArm + ANATOMY.fArm;
          const fTug = (0.28 + 0.72 * remapSmooth(dist, 0.5, maxA * 0.94)) * (1 - yankEnv * 0.85);
          const force = safeNormalize(armV.clone(), new THREE.Vector3(1, 0, 0)).multiplyScalar((dist * 8 * fTug + Math.max(0, dist - maxA * 0.88) * (1 - yankEnv) * 26) / visc);
          spineNodes[4].vel.addScaledVector(force, grabW * subDt / spineNodes[4].baseMass);
          spineNodes[3].vel.addScaledVector(force, 0.45 * grabW * subDt / spineNodes[3].baseMass);
        } else if (gId === 'footL' || gId === 'footR') {
          const hp = gId === 'footL' ? dancer.hipL : dancer.hipR;
          const legV = uPos.clone().lerp(hp, effRes).sub(hp);
          const dist = legV.length(), maxL = ANATOMY.thigh + ANATOMY.calf;
          const force = safeNormalize(legV.clone(), DOWN).multiplyScalar((dist * 7 * (1 - yankEnv * 0.85) + Math.max(0, dist - maxL * 0.88) * (1 - yankEnv) * 24) / visc);
          spineNodes[0].vel.addScaledVector(force, grabW * subDt / spineNodes[0].baseMass);
        }
      }

      for (let i = 0; i <= 8; i++) spineNodes[i].pos.addScaledVector(spineNodes[i].vel, subDt);

      const delta = new THREE.Vector3();
      const wYRef = new THREE.Quaternion().setFromAxisAngle(UP, curTw[0]);
      for (let it = 0; it < 10; it++) {
        for (let i = 0; i < 8; i++) {
          delta.subVectors(spineNodes[i + 1].pos, spineNodes[i].pos);
          const d = delta.length();
          if (d > 1e-6) {
            const err = (d - SPINE_SEG_LENS[i]) / d, wA = invM[i], wB = invM[i + 1], ws = wA + wB || 1;
            spineNodes[i].pos.addScaledVector(delta, err * (wA / ws));
            spineNodes[i + 1].pos.addScaledVector(delta, -err * (wB / ws));
          }
        }
        let pQ = wYRef.clone();
        for (let i = 0; i < 8; i++) {
          const uC = safeNormalize(new THREE.Vector3().subVectors(spineNodes[i + 1].pos, spineNodes[i].pos), UP);
          const { clampedLocal, clampedWorld, wasClamped } = clampVertebra(uC, pQ, SPINE_SEG_ROM[i]);
          if (wasClamped) {
            const corr = clampedWorld.clone().sub(uC).multiplyScalar(SPINE_SEG_LENS[i]);
            if (i === 0) {
              const w0 = invM[0], w1 = invM[1], ws = w0 + w1 || 1;
              spineNodes[0].pos.addScaledVector(corr, -w0 / ws * 0.6);
              spineNodes[1].pos.addScaledVector(corr,  w1 / ws * 0.6);
            } else {
              const wA = invM[i - 1], wB = invM[i], wC = invM[i + 1];
              const lam = 0.45 / ((wC + 2 * wB) + (2 * wB + wA) * (SPINE_SEG_LENS[i] / SPINE_SEG_LENS[i - 1]) || 1);
              spineNodes[i - 1].pos.addScaledVector(corr, wA * lam);
              spineNodes[i].pos.addScaledVector(corr, -2 * wB * lam);
              spineNodes[i + 1].pos.addScaledVector(corr, wC * lam);
            }
          }
          const locD = wasClamped ? clampedLocal : safeNormalize(uC.clone().applyQuaternion(pQ.clone().invert()), UP);
          pQ = pQ.clone().multiply(new THREE.Quaternion().setFromUnitVectors(UP, locD)).multiply(new THREE.Quaternion().setFromAxisAngle(UP, i === 0 ? 0 : curTw[i]));
        }
      }
      for (let i = 0; i <= 8; i++) {
        spineNodes[i].vel.subVectors(spineNodes[i].pos, spineNodes[i].prev).divideScalar(subDt);
        if (spineNodes[i].vel.lengthSq() > 36) spineNodes[i].vel.setLength(6);
      }
    }

    let pWQ = new THREE.Quaternion().setFromAxisAngle(UP, curTw[0]);
    for (let i = 0; i < 8; i++) {
      const uS = safeNormalize(new THREE.Vector3().subVectors(spineNodes[i + 1].pos, spineNodes[i].pos), UP);
      const { clampedLocal } = clampVertebra(uS, pWQ, SPINE_SEG_ROM[i]);
      const qLoc = new THREE.Quaternion().setFromUnitVectors(UP, clampedLocal).multiply(new THREE.Quaternion().setFromAxisAngle(UP, i === 0 ? 0 : curTw[i]));
      if (i === 0) { spineBones[0].quaternion.copy(pWQ).multiply(qLoc); pWQ.copy(spineBones[0].quaternion); }
      else { spineBones[i].quaternion.copy(qLoc); pWQ.multiply(qLoc); }
    }
    spineBones[0].position.copy(spineNodes[0].pos);
    syncBones();

    // Alvos de Membros e Poses de Proteção / Pose Confiante 4/4
    const tUp = new THREE.Vector3(0, 1, 0).applyQuaternion(dancer.upperThoraxQuat);
    const tRight = new THREE.Vector3(1, 0, 0).applyQuaternion(dancer.upperThoraxQuat);
    const tFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(dancer.upperThoraxQuat);
    const pUp = new THREE.Vector3(0, 1, 0).applyQuaternion(dancer.pelvisQuat);
    const pRight = new THREE.Vector3(1, 0, 0).applyQuaternion(dancer.pelvisQuat);
    const pFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(dancer.pelvisQuat);

    const natHL = dancer.shoulderL.clone().addScaledVector(tRight, -0.44).addScaledVector(tUp, -0.55).addScaledVector(tFwd, 0.18);
    const natHR = dancer.shoulderR.clone().addScaledVector(tRight,  0.44).addScaledVector(tUp, -0.55).addScaledVector(tFwd, 0.18);
    const natFL = dancer.hipL.clone().addScaledVector(pUp, -1.82).addScaledVector(pFwd, 0.04);
    const natFR = dancer.hipR.clone().addScaledVector(pUp, -1.52).addScaledVector(pFwd, 0.16);

    const gHL = dancer.chest.clone().addScaledVector(tFwd, 0.25).addScaledVector(tRight,  0.10).addScaledVector(tUp, 0.06);
    const gHR = dancer.chest.clone().addScaledVector(tFwd, 0.28).addScaledVector(tRight, -0.10).addScaledVector(tUp, 0.04);
    const gFL = dancer.hipL.clone().addScaledVector(pUp, -1.76).addScaledVector(pFwd, 0.10);
    const gFR = dancer.hipR.clone().addScaledVector(pUp, -1.05).addScaledVector(pFwd, 0.44);

    const passShield = Math.max(recoilShield, (1 - grabW) * state.lingeringGuard * 0.85, finalBreakShield);
    if (passShield > 0.005) {
      natHL.lerp(gHL, passShield); natHR.lerp(gHR, passShield);
      natFL.lerp(gFL, passShield * 0.7); natFR.lerp(gFR, passShield * 0.7);
    }

    if (sovW > 0.002) {
      const sb = Math.sin(t * 1.05) * 0.03;
      natHL.lerp(dancer.shoulderL.clone().addScaledVector(tRight, -1.10).addScaledVector(tUp, -0.34 + sb).addScaledVector(tFwd, 0.16), sovW);
      natHR.lerp(dancer.shoulderR.clone().addScaledVector(tRight,  1.10).addScaledVector(tUp, -0.34 + sb).addScaledVector(tFwd, 0.16), sovW);
      natFL.lerp(dancer.hipL.clone().addScaledVector(pUp, -1.85).addScaledVector(pRight, 0.05).addScaledVector(pFwd, 0.04), sovW);
      natFR.lerp(dancer.hipR.clone().addScaledVector(pUp, -1.15 + sb).addScaledVector(pRight, -0.05).addScaledVector(pFwd, 0.24), sovW);
    }

    dancer.trailHL.step(natHL, THREE.MathUtils.lerp(2.6, 10.5, passShield) / visc, dt, 7);
    dancer.trailHR.step(natHR, THREE.MathUtils.lerp(2.6, 10.5, passShield) / visc, dt, 7);
    dancer.trailFL.step(natFL, THREE.MathUtils.lerp(2.1, 8.5, passShield) / visc, dt, 6.5);
    dancer.trailFR.step(natFR, THREE.MathUtils.lerp(2.1, 8.5, passShield) / visc, dt, 6.5);

    const tgtHL = dancer.trailHL.pos.clone(), tgtHR = dancer.trailHR.pos.clone();
    const tgtFL = dancer.trailFL.pos.clone(), tgtFR = dancer.trailFR.pos.clone();

    if (grabW > 0.005 && state.mode === 'STRUGGLING') {
      const gId = state.lastActiveId, actW = grabW * (1 - sovW);
      const baseTug = THREE.MathUtils.clamp(0.08 + irritation * 0.44 + state.pullAggression * 0.22, 0.06, 0.62);
      if (gId === 'handL' || gId === 'handR') {
        const isL = gId === 'handL';
        const capSh = isL ? dancer.shoulderL : dancer.shoulderR;
        const contested = uPos.clone().lerp(capSh, baseTug).lerp(isL ? gHL : gHR, yankEnv * 0.94);
        if (isL) tgtHL.lerp(contested, actW); else tgtHR.lerp(contested, actW);

        const capElb = isL ? dancer.elbowL : dancer.elbowR, capHnd = isL ? dancer.handL : dancer.handR;
        const assist = capElb.clone().lerp(capHnd, 0.65).addScaledVector(tFwd, 0.09).lerp(isL ? gHR : gHL, yankEnv * 0.9 + irritation * 0.25);
        const defW = Math.max(remapSmooth(intensity, 0.18, 0.55) * actW, yankEnv * actW);
        if (isL) tgtHR.lerp(assist, defW); else tgtHL.lerp(assist, defW);
        tgtFR.lerp(gFR, yankEnv * actW * 0.85);
      } else if (gId === 'footL' || gId === 'footR') {
        const isL = gId === 'footL';
        const contestedF = uPos.clone().lerp(dancer.pelvis, baseTug * 0.75).lerp(isL ? gFL : gFR, yankEnv * 0.94);
        if (isL) tgtFL.lerp(contestedF, actW); else tgtFR.lerp(contestedF, actW);
        const shld = Math.max(remapSmooth(intensity, 0.22, 0.60), yankEnv) * actW;
        tgtHL.lerp(gHL, shld); tgtHR.lerp(gHR, shld);
      } else {
        const shld = Math.max(remapSmooth(intensity, 0.20, 0.55), yankEnv) * actW;
        tgtHL.lerp(gHL, shld); tgtHR.lerp(gHR, shld); tgtFR.lerp(gFR, shld * 0.75);
      }
    }

    const limbOm = THREE.MathUtils.lerp((5.2 / visc) * (1 + intensity * 0.65), 17.5 / Math.sqrt(visc), burst);
    const maxW = THREE.MathUtils.lerp(3.8, 12.5, burst);
    const palmUp = THREE.MathUtils.lerp(0.20, 0.96, sovW);

    stepArm(dancer.armL, dancer.shoulderL, tgtHL, dancer.upperThoraxQuat, -1, limbOm, maxW, dt, palmUp, dancer.elbowL, dancer.handL, dancer.forearmDirL, dancer.palmNormL);
    stepArm(dancer.armR, dancer.shoulderR, tgtHR, dancer.upperThoraxQuat, +1, limbOm, maxW, dt, palmUp, dancer.elbowR, dancer.handR, dancer.forearmDirR, dancer.palmNormR);
    stepLeg(dancer.legL, dancer.hipL, tgtFL, dancer.pelvisQuat, -1, limbOm * 0.9, maxW, dt, dancer.kneeL, dancer.footL);
    stepLeg(dancer.legR, dancer.hipR, tgtFR, dancer.pelvisQuat, +1, limbOm * 0.9, maxW, dt, dancer.kneeR, dancer.footR);

    patienceBarEl.style.transform = `scaleX(${state.patience.toFixed(3)})`;
    updateAudio(state.pullAggression, state.patience, burst > 0.15 ? 1 : 0, grabW);
    return burst > 0.15;
  }

  function syncVisuals(t, dt, yankActive) {
    headGroup.position.copy(dancer.head); headGroup.quaternion.copy(dancer.headQuat);
    shoulderCapL.position.copy(dancer.shoulderL); shoulderCapR.position.copy(dancer.shoulderR);
    elbowCapL.position.copy(dancer.elbowL); elbowCapR.position.copy(dancer.elbowR);
    orientLimb(upperArmL, dancer.shoulderL, dancer.elbowL); orientLimb(upperArmR, dancer.shoulderR, dancer.elbowR);
    orientLimb(foreArmL, dancer.elbowL, dancer.handL); orientLimb(foreArmR, dancer.elbowR, dancer.handR);
    orientFramed(handMeshL, dancer.handL, dancer.forearmDirL, dancer.palmNormL);
    orientFramed(handMeshR, dancer.handR, dancer.forearmDirR, dancer.palmNormR);

    hipCapL.position.copy(dancer.hipL); hipCapR.position.copy(dancer.hipR);
    kneeCapL.position.copy(dancer.kneeL); kneeCapR.position.copy(dancer.kneeR);
    orientLimb(thighL, dancer.hipL, dancer.kneeL); orientLimb(thighR, dancer.hipR, dancer.kneeR);
    orientLimb(calfL, dancer.kneeL, dancer.footL); orientLimb(calfR, dancer.kneeR, dancer.footR);

    const pFwd = new THREE.Vector3(0, 0, 1).applyQuaternion(dancer.pelvisQuat);
    const pRight = new THREE.Vector3(1, 0, 0).applyQuaternion(dancer.pelvisQuat);
    [[footMeshL, dancer.kneeL, dancer.footL, -0.12, 0], [footMeshR, dancer.kneeR, dancer.footR, 0.12, 1.4]].forEach(([fM, kn, ank, turn, ph]) => {
      const shinD = safeNormalize(ank.clone().sub(kn), DOWN);
      const ref = safeNormalize(pFwd.clone().addScaledVector(pRight, turn), new THREE.Vector3(0, 0, 1));
      const nToe = safeNormalize(ref.clone().addScaledVector(shinD, -ref.dot(shinD)), new THREE.Vector3(0, 0, 1));
      const bAx = safeNormalize(new THREE.Vector3().crossVectors(nToe, shinD), new THREE.Vector3(1, 0, 0));
      const ang = (yankActive ? DEG(24) : DEG(45)) + Math.sin(t * 0.9 + ph) * DEG(3);
      orientLimb(fM, ank, ank.clone().addScaledVector(nToe.applyAxisAngle(bAx, ang), ANATOMY.footLen));
    });

    if (state.waveAlpha > 0.01) {
      state.waveScale += dt * (state.mode === 'LIBERATED_FINAL' ? 5.5 : 8.5);
      state.waveAlpha *= Math.exp(-dt * (state.mode === 'LIBERATED_FINAL' ? 2.2 : 4.2));
      ruptureWave.scale.setScalar(state.waveScale);
      ruptureWave.material.opacity = state.waveAlpha;
      ruptureWave.lookAt(camera.position);
    } else ruptureWave.visible = false;

    const hFloor = Math.max(0.5, dancer.pelvis.y - FLOOR_Y);
    levitationShadow.position.set(dancer.pelvis.x, FLOOR_Y + 0.006, dancer.pelvis.z);
    levitationShadow.scale.setScalar(THREE.MathUtils.clamp(0.65 + hFloor * 0.18, 0.7, 1.6));

    for (const st of hairStrands) {
      const rootW = st.offset.clone().applyQuaternion(headGroup.quaternion).add(dancer.head);
      st.pts[0].pos.copy(rootW); st.pts[0].prev.copy(rootW);
      for (let i = 1; i < st.pts.length; i++) {
        const p = st.pts[i];
        const vx = (p.pos.x - p.prev.x) * 0.9, vy = (p.pos.y - p.prev.y) * 0.9, vz = (p.pos.z - p.prev.z) * 0.9;
        p.prev.copy(p.pos);
        p.pos.set(p.pos.x + vx + Math.sin(t * 1.1 + st.phase + i * 0.4) * 0.0005, p.pos.y + vy - 0.0007, p.pos.z + vz - 0.0005);
      }
      for (let it = 0; it < 4; it++) {
        for (let i = 0; i < st.pts.length - 1; i++) {
          const a = st.pts[i], b = st.pts[i + 1];
          const dV = b.pos.clone().sub(a.pos), d = dV.length();
          if (d > 1e-6) {
            const diff = (d - st.segLen) / d;
            if (i === 0) b.pos.addScaledVector(dV, -diff);
            else { a.pos.addScaledVector(dV, diff * 0.5); b.pos.addScaledVector(dV, -diff * 0.5); }
          }
        }
      }
      const attr = st.line.geometry.attributes.position;
      st.pts.forEach((pt, idx) => attr.setXYZ(idx, pt.pos.x, pt.pos.y, pt.pos.z));
      attr.needsUpdate = true;
    }

    const canInteract = state.mode === 'SERENE' || state.mode === 'STRUGGLING';
    Object.values(hotspotById).forEach((h) => {
      h.grp.visible = canInteract;
      h.grp.position.copy(h.getPos());
      h.ring.lookAt(camera.position);
      const isG = state.grabbedId === h.id, isH = state.hoveredId === h.id;
      const col = isG ? (yankActive || state.pullAggression > 0.4 ? 0xe11d48 : 0x38bdf8) : isH ? 0xfbbf24 : 0xf8fafc;
      h.ring.material.color.setHex(col); h.dot.material.color.setHex(col);
      h.ring.scale.setScalar(isG ? (yankActive ? 1.7 : 1.3) : isH ? 1.25 : 1);
    });

    if (state.grabbedId) {
      const jW = hotspotById[state.grabbedId].getPos();
      const attr = tetherLine.geometry.attributes.position;
      attr.setXYZ(0, state.rawUserAnchor.x, state.rawUserAnchor.y, state.rawUserAnchor.z);
      attr.setXYZ(1, jW.x, jW.y, jW.z);
      attr.needsUpdate = true;
    }
  }

  // Interação de Mouse Escopada ao Container
  const raycaster = new THREE.Raycaster(), pointer = new THREE.Vector2();
  function updatePtr(e) {
    const r = container.getBoundingClientRect();
    pointer.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    pointer.y = -((e.clientY - r.top) / r.height) * 2 + 1;
  }

  container.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || state.mode === 'RUPTURE_RECOIL' || state.mode === 'LIBERATED_FINAL') return;
    initAudio();
    updatePtr(e);
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(hotspotMeshes, false);
    if (hits.length > 0) {
      const id = hits[0].object.userData.hotspotId;
      state.grabbedId = id; state.lastActiveId = id; state.holdDuration = 0;
      const startP = hotspotById[id].getPos();
      state.rawUserAnchor.copy(startP); state.prevRawAnchor.copy(startP);
      if (state.grabBlend.val < 0.05) { state.anchorSpring.pos.copy(startP); state.anchorSpring.vel.set(0, 0, 0); }
      const cDir = new THREE.Vector3(); camera.getWorldDirection(cDir);
      state.dragPlane.setFromNormalAndCoplanarPoint(cDir.negate(), startP);
      tetherLine.visible = true;
      container.style.cursor = 'grabbing';
    }
  });

  window.addEventListener('pointermove', (e) => {
    if (!running) return;
    updatePtr(e);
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
      state.hoveredId = null; container.style.cursor = 'default'; return;
    }
    const hits = raycaster.intersectObjects(hotspotMeshes, false);
    state.hoveredId = hits.length > 0 ? hits[0].object.userData.hotspotId : null;
    container.style.cursor = state.hoveredId ? 'grab' : 'default';
  });

  window.addEventListener('pointerup', () => {
    if (state.grabbedId) {
      state.grabbedId = null;
      tetherLine.visible = false;
      container.style.cursor = 'default';
    }
  });

  function resize() {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  }
  window.addEventListener('resize', resize);

  let running = false;
  const clock = new THREE.Clock();
  clock.start();

  // Desenha o 1º quadro imediatamente ao montar para a seção nunca parecer vazia
  resize();
  syncVisuals(0, 1 / 60, false);
  renderer.render(scene, camera);

  function loop() {
    if (!running) return;
    requestAnimationFrame(loop);
    const rawDt = clock.getDelta();
    const dt = THREE.MathUtils.clamp(rawDt > 0 ? rawDt : 1 / 60, 1 / 240, 0.033);
    const t = clock.elapsedTime;

    const yankAct = stepSimulation(t, dt);
    syncVisuals(t, dt, yankAct);
    controls.update();
    renderer.render(scene, camera);
  }

  return {
    resume() {
      if (!running) {
        running = true;
        resize();
        clock.getDelta();
        loop();
      }
    },
    pause() {
      running = false;
      updateAudio(0, 1, 0, 0);
    },
  };
}