import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { FilesetResolver, HandLandmarker } from 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs';

// ============================================================================
// 1. FILTRO ONE-EURO + SINTETIZADOR DE ÁUDIO DO JOGO (Sem arquivos externos)
// ============================================================================
class LowPassFilter {
  constructor(alpha) { this.y = null; this.s = null; this.alpha = alpha; }
  filter(value, alpha) {
    if (this.y === null) this.s = value;
    else this.s = alpha * value + (1 - alpha) * this.s;
    this.y = value;
    return this.s;
  }
}

class OneEuroFilter {
  constructor(minCutoff = 1.4, beta = 0.04, dCutoff = 1.0) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
    this.x = new LowPassFilter(1);
    this.dx = new LowPassFilter(1);
    this.lastTime = null;
  }
  alpha(cutoff, dt) {
    const tau = 1.0 / (2 * Math.PI * cutoff);
    return 1.0 / (1.0 + tau / dt);
  }
  filter(value, timestamp = performance.now()) {
    if (this.lastTime === null) {
      this.lastTime = timestamp;
      return this.x.filter(value, 1);
    }
    const dt = Math.max((timestamp - this.lastTime) / 1000, 1 / 120);
    this.lastTime = timestamp;
    const prevX = this.x.s ?? value;
    const dValue = (value - prevX) / dt;
    const edValue = this.dx.filter(dValue, this.alpha(this.dCutoff, dt));
    const cutoff = this.minCutoff + this.beta * Math.abs(edValue);
    return this.x.filter(value, this.alpha(cutoff, dt));
  }
}

let audioCtx = null;
function playSound(freqs, duration = 0.12, type = 'sine') {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    freqs.forEach((f, i) => {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(f, audioCtx.currentTime + i * 0.08);
      gain.gain.setValueAtTime(0.12, audioCtx.currentTime + i * 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + i * 0.08 + duration);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(audioCtx.currentTime + i * 0.08);
      osc.stop(audioCtx.currentTime + i * 0.08 + duration);
    });
  } catch { /* Ignora caso áudio esteja bloqueado */ }
}

// ============================================================================
// 2. HUD DO JOGO (Injetado automaticamente na tela)
// ============================================================================
const viewport = document.getElementById('viewport');
const statusEl = document.getElementById('status');
const video = document.getElementById('webcam');
const overlay = document.getElementById('overlay');
const ctx2d = overlay.getContext('2d');

const gameHud = document.createElement('div');
gameHud.style.cssText = `
  position:absolute; top:16px; left:50%; transform:translateX(-50%);
  display:flex; gap:16px; align-items:center; padding:10px 20px;
  background:rgba(17,22,32,0.9); border:1px solid #35435a; border-radius:99px;
  font-size:14px; font-weight:600; z-index:10; backdrop-filter:blur(8px);
  box-shadow:0 8px 24px rgba(0,0,0,0.4); pointer-events:none;
`;
gameHud.innerHTML = `
  <span>Alinhados: <strong id="hudAligned" style="color:#38bdf8">0 / 3</strong></span>
  <span style="color:#35435a">|</span>
  <span>Vitórias: <strong id="hudScore" style="color:#b8ff57">0</strong></span>
  <span style="color:#35435a">|</span>
  <span>Último Tempo: <strong id="hudTime" style="color:#facc15">--</strong></span>
`;
viewport.appendChild(gameHud);

const winBanner = document.createElement('div');
winBanner.style.cssText = `
  position:absolute; top:50%; left:50%; transform:translate(-50%,-50%) scale(0.85);
  padding:22px 38px; background:rgba(16,24,12,0.94); border:2px solid #b8ff57;
  border-radius:16px; text-align:center; z-index:20; pointer-events:none;
  opacity:0; transition:all 0.25s ease; box-shadow:0 0 40px rgba(184,255,87,0.35);
`;
winBanner.innerHTML = `
  <div style="font-size:24px; font-weight:800; color:#b8ff57; margin-bottom:6px;">ALINHAMENTO COMPLETO!</div>
  <div style="font-size:14px; color:#d1fae5;">Voltando objetos para a posição original...</div>
`;
viewport.appendChild(winBanner);

// ============================================================================
// 3. CENA THREE.JS + BASES DE ALINHAMENTO + OBJETOS
// ============================================================================
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0e14);

const FLOOR_Y = -6.5;
const grid = new THREE.GridHelper(48, 48, 0x2a3950, 0x161e2b);
grid.position.y = FLOOR_Y;
scene.add(grid);

const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 200);
camera.position.set(0, 3.5, 25);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
viewport.appendChild(renderer.domElement);

scene.add(new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 2.2));
const dirLight = new THREE.DirectionalLight(0xffffff, 3.0);
dirLight.position.set(-6, 14, 14);
scene.add(dirLight);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;

function onResize() {
  camera.aspect = viewport.clientWidth / viewport.clientHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(viewport.clientWidth, viewport.clientHeight);
}
window.addEventListener('resize', onResize);
onResize();

function createFloorShadow(radius, color = 0x000000, opacity = 0.45) {
  const m = new THREE.Mesh(
    new THREE.CircleGeometry(radius, 24),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false })
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = FLOOR_Y + 0.02;
  scene.add(m);
  return m;
}

// --- Linha Guia e 3 Slots de Alinhamento ---
const SLOT_Y = -2.4;
const SLOT_Z = -0.5;
const slotPositions = [
  new THREE.Vector3(-5.5, SLOT_Y, SLOT_Z),
  new THREE.Vector3(0.0, SLOT_Y, SLOT_Z),
  new THREE.Vector3(5.5, SLOT_Y, SLOT_Z),
];

// Feixe laser horizontal ligando os 3 slots
const alignBeam = new THREE.Mesh(
  new THREE.CylinderGeometry(0.07, 0.07, 14, 16),
  new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.45 })
);
alignBeam.rotation.z = Math.PI / 2;
alignBeam.position.set(0, SLOT_Y, SLOT_Z);
scene.add(alignBeam);

const targetSlots = slotPositions.map((pos) => {
  const group = new THREE.Group();
  group.position.copy(pos);

  const outerRing = new THREE.Mesh(
    new THREE.TorusGeometry(1.75, 0.09, 16, 48),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.75 })
  );
  outerRing.rotation.x = Math.PI / 2;
  group.add(outerRing);

  const innerDisc = new THREE.Mesh(
    new THREE.CircleGeometry(1.65, 32),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.14, side: THREE.DoubleSide })
  );
  innerDisc.rotation.x = Math.PI / 2;
  group.add(innerDisc);

  scene.add(group);
  return {
    position: pos.clone(),
    group,
    outerRing,
    innerDisc,
    occupiedBy: null,
  };
});

// --- Posições Originais Desalinhadas (Para onde voltam ao reiniciar!) ---
const SPAWN_POSITIONS = [
  new THREE.Vector3(-6.8, 3.4, 2.2),  // Esquerda alto à frente
  new THREE.Vector3(0.0, 4.3, -2.8),  // Centro alto mais ao fundo
  new THREE.Vector3(6.8, 3.0, 1.8),   // Direita alto à frente
];

const grabbables = [];
const hitProxies = [];
const colors = [0xf97316, 0xa855f7, 0x10b981];

SPAWN_POSITIONS.forEach((spawnPos, idx) => {
  const geo = idx === 1
    ? new THREE.OctahedronGeometry(1.6, 0)
    : idx === 2
      ? new THREE.TorusKnotGeometry(0.95, 0.32, 80, 16)
      : new THREE.BoxGeometry(2.2, 2.2, 2.2);

  const mat = new THREE.MeshStandardMaterial({
    color: colors[idx],
    roughness: 0.3,
    metalness: 0.2,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.copy(spawnPos);

  const outline = new THREE.LineSegments(
    new THREE.EdgesGeometry(geo, 20),
    new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0 })
  );
  outline.scale.setScalar(1.05);
  mesh.add(outline);

  const zoneVisual = new THREE.Mesh(
    new THREE.SphereGeometry(2.7, 18, 18),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, wireframe: true, transparent: true, opacity: 0 })
  );
  mesh.add(zoneVisual);

  // Hitbox invisível gigante p/ pegar fácil qualquer formato
  const hitSphere = new THREE.Mesh(
    new THREE.SphereGeometry(3.0, 16, 16),
    new THREE.MeshBasicMaterial({ visible: false })
  );
  hitSphere.userData.ownerMesh = mesh;
  mesh.add(hitSphere);
  hitProxies.push(hitSphere);

  mesh.userData = {
    spawnPos: spawnPos.clone(),
    targetPos: spawnPos.clone(),
    targetQuat: new THREE.Quaternion(),
    outline,
    zoneVisual,
    shadow: createFloorShadow(1.35, 0x000000, 0.5),
    lockedSlot: null,
  };

  scene.add(mesh);
  grabbables.push(mesh);
});

// --- Cursor 3D da Pinça ---
const pinchCursor = new THREE.Mesh(
  new THREE.SphereGeometry(0.42, 24, 24),
  new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, roughness: 0.2 })
);
pinchCursor.visible = false;
scene.add(pinchCursor);

const cursorShadow = createFloorShadow(0.55, 0x38bdf8, 0.35);
cursorShadow.visible = false;

const cursorRing = new THREE.Mesh(
  new THREE.RingGeometry(0.58, 0.76, 32),
  new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, transparent: true, opacity: 0.75 })
);
pinchCursor.add(cursorRing);

const dropLine = new THREE.Line(
  new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
  new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.3 })
);
dropLine.visible = false;
scene.add(dropLine);

// ============================================================================
// 4. LÓGICA DE JOGO (Encaixe Magnético, Pontuação e Auto-Reset)
// ============================================================================
const gameState = {
  alignedCount: 0,
  wins: 0,
  roundStartTime: null,
  isCelebrating: false,
};

function updateHud() {
  document.getElementById('hudAligned').textContent = `${gameState.alignedCount} / 3`;
  document.getElementById('hudScore').textContent = `${gameState.wins}`;
}

function resetObjectsToOriginal() {
  pinchState.grabbedObject = null;
  pinchState.hoveredObject = null;
  gameState.alignedCount = 0;
  gameState.roundStartTime = null;
  gameState.isCelebrating = false;

  winBanner.style.opacity = '0';
  winBanner.style.transform = 'translate(-50%,-50%) scale(0.85)';
  alignBeam.material.color.setHex(0x38bdf8);
  alignBeam.material.opacity = 0.45;

  targetSlots.forEach((slot) => {
    slot.occupiedBy = null;
    slot.outerRing.material.color.setHex(0x38bdf8);
    slot.innerDisc.material.color.setHex(0x38bdf8);
    slot.innerDisc.material.opacity = 0.14;
    slot.group.scale.setScalar(1.0);
  });

  grabbables.forEach((obj) => {
    obj.userData.lockedSlot = null;
    obj.userData.targetPos.copy(obj.userData.spawnPos);
    obj.userData.targetQuat.identity();
  });

  updateHud();
  statusEl.textContent = 'Nova rodada pronta! Alinhe os 3 objetos nos anéis azuis.';
}

function checkSnapToSlot(obj) {
  const SNAP_DISTANCE = 3.1; // Ímã bem generoso ao aproximar da base!
  for (const slot of targetSlots) {
    if (slot.occupiedBy) continue;
    const dist = obj.userData.targetPos.distanceTo(slot.position);

    // Feedback visual quando está quase encaixando
    if (dist < SNAP_DISTANCE * 1.35) {
      slot.outerRing.material.color.setHex(0xfacc15);
      slot.group.scale.setScalar(1.12);
    } else {
      slot.outerRing.material.color.setHex(0x38bdf8);
      slot.group.scale.setScalar(1.0);
    }

    // Encaixou! Trava o objeto perfeitamente alinhado no anel
    if (dist <= SNAP_DISTANCE) {
      slot.occupiedBy = obj;
      obj.userData.lockedSlot = slot;
      obj.userData.targetPos.copy(slot.position);
      obj.userData.targetQuat.identity();

      slot.outerRing.material.color.setHex(0xb8ff57);
      slot.innerDisc.material.color.setHex(0xb8ff57);
      slot.innerDisc.material.opacity = 0.38;
      slot.group.scale.setScalar(1.0);

      pinchState.grabbedObject = null; // Libera da mão automaticamente
      gameState.alignedCount++;
      updateHud();
      playSound([587, 880], 0.16, 'triangle');

      if (gameState.alignedCount === 3) {
        triggerVictory();
      } else {
        statusEl.textContent = `Boa! (${gameState.alignedCount}/3 alinhados) · Pegue o próximo objeto!`;
      }
      return true;
    }
  }
  return false;
}

function triggerVictory() {
  gameState.isCelebrating = true;
  gameState.wins++;

  if (gameState.roundStartTime) {
    const elapsed = ((performance.now() - gameState.roundStartTime) / 1000).toFixed(1);
    document.getElementById('hudTime').textContent = `${elapsed}s`;
  }
  updateHud();

  alignBeam.material.color.setHex(0xb8ff57);
  alignBeam.material.opacity = 0.95;
  winBanner.style.opacity = '1';
  winBanner.style.transform = 'translate(-50%,-50%) scale(1)';

  playSound([523.25, 659.25, 783.99, 1046.5], 0.28, 'triangle');
  statusEl.textContent = ' Vitória! Reiniciando objetos em instantes...';

  // Aguarda 2.1 segundos comemorando e devolve tudo para a posição original!
  setTimeout(() => {
    resetObjectsToOriginal();
  }, 2100);
}

// ============================================================================
// 5. MOTOR DE PINCH + ROTAÇÃO 3D + PROFUNDIDADE Z INVERTIDA
// ============================================================================
const PINCH_CONFIG = {
  engageRatio: 0.38,
  releaseRatio: 0.56,
  screenMagnetNdc: 0.28,
  pinchBufferMs: 250,
  lostGraceMs: 350,
};

const raycaster = new THREE.Raycaster();
const pointerNDC = new THREE.Vector2();

const pinchState = {
  isPinching: false,
  lastPinchStartTime: 0,
  cursorTarget: new THREE.Vector3(),
  hoveredObject: null,
  grabbedObject: null,
  grabStartCursor: new THREE.Vector3(),
  grabStartObjPos: new THREE.Vector3(),
  grabStartHandQuat: new THREE.Quaternion(),
  grabStartObjQuat: new THREE.Quaternion(),
};

const cursorFilters = {
  ndcX: new OneEuroFilter(1.5, 0.05),
  ndcY: new OneEuroFilter(1.5, 0.05),
  scale: new OneEuroFilter(0.9, 0.025),
  pinch: new OneEuroFilter(2.0, 0.05),
};

let worldPalmFilters = null;
let smoothHandQuat = new THREE.Quaternion();
let hasHandQuat = false;
let neutralPalmSize = null;
let latestPalmSize = 0.18;
let lastValidHandTime = 0;

function computeHandQuaternion(lmWorld, handSide, now) {
  if (!worldPalmFilters) {
    worldPalmFilters = {};
    for (const idx of [0, 5, 9, 17]) {
      worldPalmFilters[idx] = {
        x: new OneEuroFilter(1.4, 0.04),
        y: new OneEuroFilter(1.4, 0.04),
        z: new OneEuroFilter(1.4, 0.04),
      };
    }
  }
  const getPt = (idx) => {
    const f = worldPalmFilters[idx];
    const p = lmWorld[idx];
    return new THREE.Vector3(f.x.filter(-p.x, now), f.y.filter(-p.y, now), f.z.filter(-p.z, now));
  };

  const p0 = getPt(0), p5 = getPt(5), p9 = getPt(9), p17 = getPt(17);
  const upPalm = p9.clone().sub(p0).normalize();
  const acrossPalm = p5.clone().sub(p17).normalize();
  if (handSide === 'Right') acrossPalm.negate();

  const palmNormal = new THREE.Vector3().crossVectors(acrossPalm, upPalm).normalize();
  const orthoRight = new THREE.Vector3().crossVectors(upPalm, palmNormal).normalize();

  const rawQuat = new THREE.Quaternion().setFromRotationMatrix(
    new THREE.Matrix4().makeBasis(orthoRight, upPalm, palmNormal)
  );
  if (!hasHandQuat) {
    smoothHandQuat.copy(rawQuat);
    hasHandQuat = true;
  } else {
    smoothHandQuat.slerp(rawQuat, 0.35);
  }
  return smoothHandQuat.clone();
}

function findAvailableTarget(ndc) {
  // Ignora objetos que já estão encaixados nos slots!
  const freeProxies = hitProxies.filter(hp => !hp.userData.ownerMesh.userData.lockedSlot);
  raycaster.setFromCamera(ndc, camera);
  const hits = raycaster.intersectObjects(freeProxies, false);
  if (hits.length > 0) return hits[0].object.userData.ownerMesh;

  let bestObj = null;
  let bestDist = PINCH_CONFIG.screenMagnetNdc;
  const proj = new THREE.Vector3();
  for (const obj of grabbables) {
    if (obj.userData.lockedSlot) continue;
    proj.copy(obj.position).project(camera);
    const d = Math.hypot(proj.x - ndc.x, proj.y - ndc.y);
    if (d < bestDist) {
      bestDist = d;
      bestObj = obj;
    }
  }
  return bestObj;
}

function unprojectAtZ(ndcX, ndcY, targetWorldZ) {
  raycaster.setFromCamera({ x: ndcX, y: ndcY }, camera);
  const dir = raycaster.ray.direction;
  const orig = raycaster.ray.origin;
  const t = (targetWorldZ - orig.z) / (dir.z || -0.0001);
  return orig.clone().addScaledVector(dir, t);
}

function updatePinchInteraction(lm2d, lmWorld, handSide, now) {
  if (gameState.isCelebrating) return;

  const depthGain = Number(document.getElementById('rngDepth')?.value || 12);

  const lenPalm2D = Math.hypot(lm2d[9].x - lm2d[0].x, lm2d[9].y - lm2d[0].y);
  const widPalm2D = Math.hypot(lm2d[5].x - lm2d[17].x, lm2d[5].y - lm2d[17].y) * 1.25;
  const robustScale2D = cursorFilters.scale.filter(Math.max(lenPalm2D, widPalm2D, 0.06), now);
  latestPalmSize = robustScale2D;
  if (neutralPalmSize === null) neutralPalmSize = robustScale2D;

  const pinchMidX = (lm2d[4].x + lm2d[8].x) * 0.5;
  const pinchMidY = (lm2d[4].y + lm2d[8].y) * 0.5;
  const stableRawX = 1.0 - (pinchMidX * 0.65 + lm2d[5].x * 0.35);
  const stableRawY = pinchMidY * 0.65 + lm2d[5].y * 0.35;

  const smoothNdcX = cursorFilters.ndcX.filter(stableRawX * 2 - 1, now);
  const smoothNdcY = cursorFilters.ndcY.filter(-(stableRawY * 2 - 1), now);
  pointerNDC.set(smoothNdcX, smoothNdcY);

  // Profundidade invertida: mão perto da câmera empurra o objeto para o fundo (-Z)
  const handDeltaZ = THREE.MathUtils.clamp(
    -(robustScale2D - neutralPalmSize) * depthGain * 5.5,
    -15,
    10
  );

  const currentHandQuat = computeHandQuaternion(lmWorld, handSide, now);

  const dist2D = Math.hypot(lm2d[4].x - lm2d[8].x, lm2d[4].y - lm2d[8].y) / robustScale2D;
  const palmLen3D = Math.max(
    Math.hypot(lmWorld[9].x - lmWorld[0].x, lmWorld[9].y - lmWorld[0].y, lmWorld[9].z - lmWorld[0].z),
    0.05
  );
  const dist3D = Math.hypot(
    lmWorld[4].x - lmWorld[8].x,
    lmWorld[4].y - lmWorld[8].y,
    lmWorld[4].z - lmWorld[8].z
  ) / palmLen3D;

  const smoothRatio = cursorFilters.pinch.filter(dist2D * 0.75 + dist3D * 0.25, now);

  const wasPinching = pinchState.isPinching;
  if (!wasPinching && smoothRatio < PINCH_CONFIG.engageRatio) {
    pinchState.isPinching = true;
    pinchState.lastPinchStartTime = now;
  } else if (wasPinching && smoothRatio > PINCH_CONFIG.releaseRatio) {
    pinchState.isPinching = false;
  }

  // Busca e captura de objetos livres
  if (!pinchState.grabbedObject) {
    const target = findAvailableTarget(pointerNDC);
    pinchState.hoveredObject = target;

    const cursorZ = target ? target.position.z + 1.5 : handDeltaZ;
    pinchState.cursorTarget.copy(unprojectAtZ(smoothNdcX, smoothNdcY, cursorZ));

    const withinGrabBuffer = pinchState.isPinching && (now - pinchState.lastPinchStartTime <= PINCH_CONFIG.pinchBufferMs);
    if (target && ((!wasPinching && pinchState.isPinching) || withinGrabBuffer)) {
      if (!gameState.roundStartTime) gameState.roundStartTime = now;

      pinchState.grabbedObject = target;
      pinchState.grabStartObjPos.copy(target.position);
      pinchState.grabStartObjQuat.copy(target.quaternion);
      pinchState.grabStartHandQuat.copy(currentHandQuat);

      const anchor = unprojectAtZ(smoothNdcX, smoothNdcY, target.position.z);
      pinchState.grabStartCursor.set(anchor.x, anchor.y, handDeltaZ);
      playSound([360, 480], 0.08, 'sine');
    }
  }

  // Arrasto + Giro + Checagem de Encaixe nos Slots
  if (pinchState.grabbedObject) {
    if (!pinchState.isPinching) {
      pinchState.grabbedObject = null;
    } else {
      const obj = pinchState.grabbedObject;
      const newZ = THREE.MathUtils.clamp(
        pinchState.grabStartObjPos.z + (handDeltaZ - pinchState.grabStartCursor.z),
        -15,
        9
      );
      const posAtNewZ = unprojectAtZ(smoothNdcX, smoothNdcY, newZ);
      const offsetX = pinchState.grabStartObjPos.x - pinchState.grabStartCursor.x;
      const offsetY = pinchState.grabStartObjPos.y - pinchState.grabStartCursor.y;

      obj.userData.targetPos.set(
        posAtNewZ.x + offsetX,
        Math.max(FLOOR_Y + 1.35, posAtNewZ.y + offsetY),
        newZ
      );
      pinchState.cursorTarget.set(posAtNewZ.x, posAtNewZ.y, newZ + 1.4);

      const handDeltaQuat = currentHandQuat.clone().multiply(pinchState.grabStartHandQuat.clone().invert());
      obj.userData.targetQuat.copy(handDeltaQuat).multiply(pinchState.grabStartObjQuat);

      // Verifica se chegou perto de algum slot da linha de alinhamento!
      checkSnapToSlot(obj);
    }
  }

  // Feedback visual
  pinchCursor.visible = true;
  cursorShadow.visible = true;
  dropLine.visible = true;

  pinchCursor.material.color.setHex(pinchState.isPinching ? 0xb8ff57 : 0x38bdf8);
  pinchCursor.material.emissive.setHex(pinchState.isPinching ? 0x4d7c0f : 0x0284c7);
  cursorRing.scale.setScalar(THREE.MathUtils.clamp(smoothRatio * 1.6, 0.45, 2.1));
  cursorRing.lookAt(camera.position);

  for (const obj of grabbables) {
    const isLocked = Boolean(obj.userData.lockedSlot);
    const isGrabbed = obj === pinchState.grabbedObject;
    const isHovered = obj === pinchState.hoveredObject && !pinchState.grabbedObject && !isLocked;

    obj.material.emissive.setHex(
      isLocked ? 0x1e3a1e : isGrabbed ? 0x3b4d12 : isHovered ? 0x243447 : 0x000000
    );
    obj.userData.outline.material.opacity = isLocked ? 0.9 : isGrabbed ? 1.0 : isHovered ? 0.85 : 0.0;
    obj.userData.outline.material.color.setHex(isLocked || isGrabbed ? 0xb8ff57 : 0xffffff);
    obj.userData.zoneVisual.material.opacity = isHovered ? 0.16 : 0.0;
  }

  if (!gameState.isCelebrating && pinchState.grabbedObject) {
    statusEl.textContent = 'Leve o objeto até um dos 3 anéis azuis na linha central!';
  } else if (!gameState.isCelebrating && pinchState.hoveredObject) {
    statusEl.textContent = 'ALVO NA MIRA! Feche a pinça para pegar';
  }
}

// ============================================================================
// 6. OVERLAY 2D + WEBCAM + RENDER LOOP
// ============================================================================
const HAND_CONNECTIONS = [
  [0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],
  [9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]
];

function draw2DOverlay(landmarks) {
  if (overlay.width !== video.videoWidth && video.videoWidth > 0) {
    overlay.width = video.videoWidth;
    overlay.height = video.videoHeight;
  }
  ctx2d.clearRect(0, 0, overlay.width, overlay.height);
  if (!landmarks) return;

  ctx2d.strokeStyle = 'rgba(184, 255, 87, 0.75)';
  ctx2d.lineWidth = 2.5;
  for (const [a, b] of HAND_CONNECTIONS) {
    ctx2d.beginPath();
    ctx2d.moveTo(landmarks[a].x * overlay.width, landmarks[a].y * overlay.height);
    ctx2d.lineTo(landmarks[b].x * overlay.width, landmarks[b].y * overlay.height);
    ctx2d.stroke();
  }

  const tx = landmarks[4].x * overlay.width, ty = landmarks[4].y * overlay.height;
  const ix = landmarks[8].x * overlay.width, iy = landmarks[8].y * overlay.height;
  ctx2d.strokeStyle = pinchState.isPinching ? '#ffdd00' : '#38bdf8';
  ctx2d.lineWidth = pinchState.isPinching ? 5 : 2;
  ctx2d.beginPath();
  ctx2d.moveTo(tx, ty);
  ctx2d.lineTo(ix, iy);
  ctx2d.stroke();

  ctx2d.fillStyle = pinchState.isPinching ? '#b8ff57' : '#ffffff';
  ctx2d.beginPath();
  ctx2d.arc((tx + ix) * 0.5, (ty + iy) * 0.5, pinchState.isPinching ? 8 : 5, 0, Math.PI * 2);
  ctx2d.fill();
}

let handLandmarker = null;
let currentStream = null;
let trackingLoopStarted = false;

async function populateCameras() {
  const select = document.getElementById('cameraSelect');
  const devices = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === 'videoinput');
  const currentId = currentStream?.getVideoTracks()[0]?.getSettings().deviceId || '';
  select.innerHTML = '';
  devices.forEach((d, idx) => {
    const opt = document.createElement('option');
    opt.value = d.deviceId;
    opt.textContent = d.label || `Câmera ${idx + 1}`;
    opt.selected = d.deviceId === currentId;
    select.appendChild(opt);
  });
  select.style.display = devices.length > 0 ? 'inline-block' : 'none';
}

async function startCamera(deviceId = null) {
  const videoConstraints = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60, min: 30 } };
  if (deviceId) videoConstraints.deviceId = { exact: deviceId };
  let nextStream;
  try {
    nextStream = await navigator.mediaDevices.getUserMedia({ video: videoConstraints, audio: false });
  } catch {
    delete videoConstraints.frameRate;
    nextStream = await navigator.mediaDevices.getUserMedia({ video: videoConstraints, audio: false });
  }
  currentStream?.getTracks().forEach(t => t.stop());
  currentStream = nextStream;
  video.srcObject = currentStream;
  await video.play();
  await populateCameras();
}

document.getElementById('btnStart').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  btn.disabled = true;
  try {
    statusEl.textContent = 'Carregando IA MediaPipe...';
    if (!handLandmarker) {
      const vision = await FilesetResolver.forVisionTasks(
        'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm'
      );
      const modelUrl = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
      const mpOptions = {
        baseOptions: { modelAssetPath: modelUrl, delegate: 'GPU' },
        runningMode: 'VIDEO',
        numHands: 1,
        minHandDetectionConfidence: 0.5,
        minHandPresenceConfidence: 0.25,
        minTrackingConfidence: 0.25,
      };
      try {
        handLandmarker = await HandLandmarker.createFromOptions(vision, mpOptions);
      } catch {
        mpOptions.baseOptions.delegate = 'CPU';
        handLandmarker = await HandLandmarker.createFromOptions(vision, mpOptions);
      }
    }

    await startCamera();
    document.getElementById('camBox').style.display = 'block';
    document.getElementById('btnCalibrate').disabled = false;
    btn.textContent = 'Câmera Ativa';
    statusEl.textContent = 'Desafio: Pegue os 3 objetos no alto e alinhe nos anéis azuis!';

    if (!trackingLoopStarted) {
      trackingLoopStarted = true;
      let lastVideoTime = -1;
      const detectLoop = () => {
        if (video.readyState >= 2 && video.currentTime !== lastVideoTime) {
          lastVideoTime = video.currentTime;
          const now = performance.now();
          const res = handLandmarker.detectForVideo(video, now);
          const lm2d = res.landmarks?.[0];
          const lmWorld = res.worldLandmarks?.[0];
          const handSide = res.handednesses?.[0]?.[0]?.categoryName || 'Right';

          if (lm2d && lmWorld) {
            lastValidHandTime = now;
            draw2DOverlay(lm2d);
            updatePinchInteraction(lm2d, lmWorld, handSide, now);
          } else {
            draw2DOverlay(null);
            if (now - lastValidHandTime > PINCH_CONFIG.lostGraceMs) {
              pinchCursor.visible = false;
              cursorShadow.visible = false;
              dropLine.visible = false;
              pinchState.grabbedObject = null;
              pinchState.hoveredObject = null;
              pinchState.isPinching = false;
              hasHandQuat = false;
              worldPalmFilters = null;
            }
          }
        }
        requestAnimationFrame(detectLoop);
      };
      detectLoop();
    }
  } catch (err) {
    console.error(err);
    statusEl.textContent = `Erro na câmera: ${err.message}`;
    statusEl.style.color = '#ff7b72';
    btn.disabled = false;
  }
});

document.getElementById('cameraSelect').addEventListener('change', (e) => {
  if (e.target.value) startCamera(e.target.value);
});

function calibrateDepth() {
  neutralPalmSize = latestPalmSize;
  statusEl.textContent = 'Profundidade Z recalibrada!';
}
document.getElementById('btnCalibrate').addEventListener('click', calibrateDepth);
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') calibrateDepth();
});
document.getElementById('btnDebug').addEventListener('click', () => {
  document.getElementById('debugPanel').classList.toggle('hidden');
});
document.getElementById('btnResetView').addEventListener('click', () => {
  controls.reset();
  resetObjectsToOriginal();
});

const clock = new THREE.Clock();
let frameCount = 0;
let lastFpsUpdate = performance.now();

function renderLoop() {
  requestAnimationFrame(renderLoop);
  const dt = clock.getDelta();
  const posAlpha = 1 - Math.exp(-dt * 18);
  const rotAlpha = 1 - Math.exp(-dt * 16);

  if (pinchCursor.visible) {
    pinchCursor.position.lerp(pinchState.cursorTarget, posAlpha);
    cursorShadow.position.x = pinchCursor.position.x;
    cursorShadow.position.z = pinchCursor.position.z;

    const linePts = dropLine.geometry.attributes.position;
    linePts.setXYZ(0, pinchCursor.position.x, pinchCursor.position.y, pinchCursor.position.z);
    linePts.setXYZ(1, pinchCursor.position.x, FLOOR_Y, pinchCursor.position.z);
    linePts.needsUpdate = true;
  }

  for (const obj of grabbables) {
    obj.position.lerp(obj.userData.targetPos, posAlpha);
    if (gameState.isCelebrating) {
      // Giro comemorativo rápido antes de voltar à posição original!
      obj.rotation.y += dt * 5.0;
    } else {
      obj.quaternion.slerp(obj.userData.targetQuat, rotAlpha);
    }
    obj.userData.shadow.position.x = obj.position.x;
    obj.userData.shadow.position.z = obj.position.z;
  }

  controls.update();
  renderer.render(scene, camera);

  frameCount++;
  const now = performance.now();
  if (now - lastFpsUpdate >= 1000) {
    document.getElementById('fps').textContent = `${frameCount} FPS`;
    frameCount = 0;
    lastFpsUpdate = now;
  }
}
renderLoop();