import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import * as BufferGeometryUtils from 'three/addons/utils/BufferGeometryUtils.js';
import { FilesetResolver, FaceLandmarker } from 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs';

// ============================================================================
// 1. FILTRO ONE-EURO (Zero tremedeira, resposta imediata)
// ============================================================================
class LowPassFilter {
  constructor() { this.y = null; this.s = null; }
  filter(v, alpha) {
    this.s = this.y === null ? v : alpha * v + (1 - alpha) * this.s;
    this.y = v;
    return this.s;
  }
}

class OneEuroFilter {
  constructor(minCutoff = 1.6, beta = 0.05, dCutoff = 1.0) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
    this.x = new LowPassFilter();
    this.dx = new LowPassFilter();
    this.lastTime = null;
  }
  alpha(cutoff, dt) {
    const tau = 1.0 / (2 * Math.PI * cutoff);
    return 1.0 / (1.0 + tau / dt);
  }
  filter(value, now = performance.now()) {
    if (this.lastTime === null) {
      this.lastTime = now;
      return this.x.filter(value, 1);
    }
    const dt = Math.max((now - this.lastTime) / 1000, 1 / 120);
    this.lastTime = now;
    const prev = this.x.s ?? value;
    const dv = (value - prev) / dt;
    const edv = this.dx.filter(dv, this.alpha(this.dCutoff, dt));
    const cutoff = this.minCutoff + this.beta * Math.abs(edv);
    return this.x.filter(value, this.alpha(cutoff, dt));
  }
}

// ============================================================================
// 2. CENA THREE.JS
// ============================================================================
const viewport = document.getElementById('viewport');
const statusEl = document.getElementById('status');
const video = document.getElementById('webcam');
const overlay = document.getElementById('overlay');
const ctx2d = overlay.getContext('2d');

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0e14);

const grid = new THREE.GridHelper(30, 30, 0x243044, 0x141b26);
grid.position.y = -3.6;
scene.add(grid);

const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);
camera.position.set(0, 1.1, 12.5);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
viewport.appendChild(renderer.domElement);

scene.add(new THREE.HemisphereLight(0xe2e8f0, 0x1e293b, 2.0));
const keyLight = new THREE.DirectionalLight(0xffffff, 2.8);
keyLight.position.set(4, 7, 10);
scene.add(keyLight);
const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.8);
rimLight.position.set(-7, 4, -6);
scene.add(rimLight);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.target.set(0, 0.7, 0);

function onResize() {
  camera.aspect = viewport.clientWidth / viewport.clientHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(viewport.clientWidth, viewport.clientHeight);
}
window.addEventListener('resize', onResize);
onResize();

// ============================================================================
// 3. CONSTRUTOR DE PERSONAGEM 3D COM SKINNING E PESOS PERFEITOS (Exportável p/ GLB!)
// ============================================================================
function buildRiggedCharacter() {
  const exportRoot = new THREE.Group();
  exportRoot.name = 'AvatarHeadRig';

  // --- A. HIERARQUIA DE OSSOS COM EIXOS 100% PADRONIZADOS (+X Dir, +Y Cima, +Z Frente) ---
  // Índices no Skeleton:
  // 0: Torso (Fixo) | 1: Neck | 2: Head | 3: Jaw | 4: EyeL | 5: EyeR | 6: BrowL | 7: BrowR | 8: LidL | 9: LidR
  const bTorso = new THREE.Bone(); bTorso.name = 'Torso'; bTorso.position.set(0, -3.5, 0);
  const bNeck  = new THREE.Bone(); bNeck.name  = 'Neck';  bNeck.position.set(0, 2.1, 0);   // Mundo Y = -1.4
  const bHead  = new THREE.Bone(); bHead.name  = 'Head';  bHead.position.set(0, 1.4, 0);   // Mundo Y = 0.0
  const bJaw   = new THREE.Bone(); bJaw.name   = 'Jaw';   bJaw.position.set(0, -0.35, 0.25);

  const bEyeL  = new THREE.Bone(); bEyeL.name  = 'EyeL';  bEyeL.position.set(-0.56, 0.42, 1.18);
  const bEyeR  = new THREE.Bone(); bEyeR.name  = 'EyeR';  bEyeR.position.set( 0.56, 0.42, 1.18);

  const bBrowL = new THREE.Bone(); bBrowL.name = 'BrowL'; bBrowL.position.set(-0.58, 0.88, 1.38);
  const bBrowR = new THREE.Bone(); bBrowR.name = 'BrowR'; bBrowR.position.set( 0.58, 0.88, 1.38);

  const bLidL  = new THREE.Bone(); bLidL.name  = 'LidL';  bLidL.position.set(-0.56, 0.42, 1.18);
  const bLidR  = new THREE.Bone(); bLidR.name  = 'LidR';  bLidR.position.set( 0.56, 0.42, 1.18);

  bTorso.add(bNeck);
  bNeck.add(bHead);
  bHead.add(bJaw, bEyeL, bEyeR, bBrowL, bBrowR, bLidL, bLidR);

  const boneList = [bTorso, bNeck, bHead, bJaw, bEyeL, bEyeR, bBrowL, bBrowR, bLidL, bLidR];

  // Função auxiliar que pinta pesos (SkinIndices / SkinWeights) e cores por vértice
  function tagPart(geo, colorHex, weightFn) {
    const nonIndexed = geo.index ? geo.toNonIndexed() : geo;
    const count = nonIndexed.attributes.position.count;
    const pos = nonIndexed.attributes.position;

    const colors = new Float32Array(count * 3);
    const skinIndices = new Uint16Array(count * 4);
    const skinWeights = new Float32Array(count * 4);
    const c = new THREE.Color(colorHex);

    for (let i = 0; i < count; i++) {
      colors[i * 3] = c.r;
      colors[i * 3 + 1] = c.g;
      colors[i * 3 + 2] = c.b;

      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const [j0, w0, j1, w1, j2, w2] = weightFn(x, y, z);
      skinIndices[i * 4] = j0;     skinWeights[i * 4] = w0;
      skinIndices[i * 4 + 1] = j1; skinWeights[i * 4 + 1] = w1;
      skinIndices[i * 4 + 2] = j2; skinWeights[i * 4 + 2] = w2;
      skinIndices[i * 4 + 3] = 0;  skinWeights[i * 4 + 3] = 0;
    }

    nonIndexed.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    nonIndexed.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
    nonIndexed.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
    return nonIndexed;
  }

  const parts = [];

  // 1. BUSTO / OMBROS (100% preso ao osso Torso [0] -> NÃO SAI DO LUGAR!)
  const torsoGeo = new THREE.CylinderGeometry(1.05, 2.3, 2.1, 40, 8);
  torsoGeo.scale(1.25, 1.0, 0.72);
  torsoGeo.translate(0, -2.55, -0.05);
  parts.push(tagPart(torsoGeo, 0x334155, () => [0, 1, 0, 0, 0, 0]));

  // Gola da roupa p/ acabamento limpo na base do pescoço
  const collarGeo = new THREE.TorusGeometry(0.92, 0.16, 16, 40);
  collarGeo.rotateX(Math.PI / 2);
  collarGeo.scale(1.05, 0.85, 1.0);
  collarGeo.translate(0, -1.5, 0.0);
  parts.push(tagPart(collarGeo, 0x38bdf8, () => [0, 0.85, 1, 0.15, 0, 0]));

  // 2. PESCOÇO COM DEFORMAÇÃO ORGÂNICA SUAVE (Gradiente contínuo entre Torso[0], Neck[1] e Head[2]!)
  const neckGeo = new THREE.CylinderGeometry(0.68, 0.82, 1.75, 36, 20, true);
  neckGeo.translate(0, -0.75, -0.02); // Vai de Y = -1.62 até Y = +0.12
  parts.push(tagPart(neckGeo, 0xd4a373, (x, y) => {
    // t = 0 na base do pescoço (colado no torso fixo), t = 1 no topo (colado na cabeça)
    const t = THREE.MathUtils.clamp((y - (-1.55)) / 1.55, 0, 1);
    const wTorso = Math.pow(1 - t, 2.0);
    const wHead = Math.pow(t, 2.2);
    const wNeck = Math.max(0, 1 - wTorso - wHead);
    const sum = wTorso + wNeck + wHead || 1;
    return [0, wTorso / sum, 1, wNeck / sum, 2, wHead / sum];
  }));

  // 3. CRÂNIO + MANDÍBULA COM SKINNING SUAVE (Head[2] + Jaw[3])
  const headGeo = new THREE.SphereGeometry(1.52, 48, 40);
  headGeo.scale(0.96, 1.16, 1.02);
  headGeo.translate(0, 0.55, 0.05);
  parts.push(tagPart(headGeo, 0xe9bc94, (x, y, z) => {
    // Região do queixo e lábio inferior recebe peso suave do osso Jaw (3) para abrir a boca naturalmente!
    if (z > 0.35 && y < 0.02) {
      const jawFactor = THREE.MathUtils.smoothstep(-y, -0.02, 0.55) * THREE.MathUtils.smoothstep(z, 0.35, 0.95);
      return [3, jawFactor * 0.92, 2, 1 - jawFactor * 0.92, 0, 0];
    }
    return [2, 1, 0, 0, 0, 0];
  }));

  // Cavidade interna escura da boca + lábio inferior (aparece quando abre a boca!)
  const mouthInGeo = new THREE.SphereGeometry(0.46, 24, 16);
  mouthInGeo.scale(1.15, 0.65, 0.55);
  mouthInGeo.translate(0, -0.22, 1.16);
  parts.push(tagPart(mouthInGeo, 0x450a0a, () => [2, 0.5, 3, 0.5, 0, 0]));

  const lowerLipGeo = new THREE.BoxGeometry(0.66, 0.12, 0.25, 8, 2, 2);
  lowerLipGeo.translate(0, -0.32, 1.42);
  parts.push(tagPart(lowerLipGeo, 0xc97b63, () => [3, 1, 0, 0, 0, 0]));

  // 4. NARIZ E ORELHAS (Presos em Head[2] - dão leitura imediata do ângulo Yaw/Pitch!)
  const noseGeo = new THREE.ConeGeometry(0.24, 0.68, 20);
  noseGeo.rotateX(Math.PI * 0.42);
  noseGeo.translate(0, 0.22, 1.62);
  parts.push(tagPart(noseGeo, 0xdfa97e, () => [2, 1, 0, 0, 0, 0]));

  [-1, 1].forEach((side) => {
    const earGeo = new THREE.SphereGeometry(0.36, 20, 16);
    earGeo.scale(0.38, 0.85, 0.55);
    earGeo.translate(side * 1.46, 0.38, 0.0);
    parts.push(tagPart(earGeo, 0xdca77c, () => [2, 1, 0, 0, 0, 0]));
  });

  // 5. OLHOS + PUPILAS (Presos em EyeL[4] e EyeR[5])
  [[-0.56, 4], [0.56, 5]].forEach(([xPos, boneIdx]) => {
    const sclera = new THREE.SphereGeometry(0.29, 24, 20);
    sclera.translate(xPos, 0.42, 1.18);
    parts.push(tagPart(sclera, 0xf8fafc, () => [boneIdx, 1, 0, 0, 0, 0]));

    const iris = new THREE.SphereGeometry(0.14, 20, 16);
    iris.scale(1, 1, 0.5);
    iris.translate(xPos, 0.42, 1.43);
    parts.push(tagPart(iris, 0x0284c7, () => [boneIdx, 1, 0, 0, 0, 0]));

    const pupil = new THREE.SphereGeometry(0.075, 16, 12);
    pupil.scale(1, 1, 0.5);
    pupil.translate(xPos, 0.42, 1.47);
    parts.push(tagPart(pupil, 0x090d16, () => [boneIdx, 1, 0, 0, 0, 0]));
  });

  // 6. PÁLPEBRAS SUPERIORES (Presas em LidL[8] e LidR[9] para piscar!)
  [[-0.56, 8], [0.56, 9]].forEach(([xPos, boneIdx]) => {
    const lid = new THREE.SphereGeometry(0.315, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.48);
    lid.rotateX(-0.35);
    lid.translate(xPos, 0.42, 1.18);
    parts.push(tagPart(lid, 0xd49f75, () => [boneIdx, 1, 0, 0, 0, 0]));
  });

  // 7. SOBRANCELHAS EXPRESSIVAS (Presas em BrowL[6] e BrowR[7])
  [[-0.58, 6, -0.06], [0.58, 7, 0.06]].forEach(([xPos, boneIdx, tilt]) => {
    const brow = new THREE.BoxGeometry(0.56, 0.12, 0.18, 6, 2, 2);
    brow.rotateZ(tilt);
    brow.translate(xPos, 0.88, 1.38);
    parts.push(tagPart(brow, 0x27272a, () => [boneIdx, 1, 0, 0, 0, 0]));
  });

  // 8. TOPO / CABELO ESTILIZADO (Preso em Head[2])
  const hairGeo = new THREE.SphereGeometry(1.56, 40, 28, 0, Math.PI * 2, 0, Math.PI * 0.56);
  hairGeo.scale(0.98, 1.15, 1.05);
  hairGeo.rotateX(-0.22);
  hairGeo.translate(0, 0.62, 0.0);
  parts.push(tagPart(hairGeo, 0x1e293b, () => [2, 1, 0, 0, 0, 0]));

  // Unifica todas as partes em UMA ÚNICA SkinnedMesh super leve e limpa!
  const mergedGeo = BufferGeometryUtils.mergeGeometries(parts, false);
  mergedGeo.computeVertexNormals();

  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.42,
    metalness: 0.08,
  });

  const skinnedMesh = new THREE.SkinnedMesh(mergedGeo, material);
  skinnedMesh.name = 'CharacterMesh';
  skinnedMesh.frustumCulled = false;

  // Vincula o Skeleton na Bind Pose exata
  skinnedMesh.add(bTorso);
  exportRoot.add(skinnedMesh);
  exportRoot.updateMatrixWorld(true);

  const skeleton = new THREE.Skeleton(boneList);
  skinnedMesh.bind(skeleton);

  return {
    exportRoot,
    skinnedMesh,
    bones: {
      Torso: bTorso, Neck: bNeck, Head: bHead, Jaw: bJaw,
      EyeL: bEyeL, EyeR: bEyeR, BrowL: bBrowL, BrowR: bBrowR,
      LidL: bLidL, LidR: bLidR,
    },
  };
}

const avatar = buildRiggedCharacter();
scene.add(avatar.exportRoot);

const skeletonHelper = new THREE.SkeletonHelper(avatar.skinnedMesh);
skeletonHelper.visible = false;
scene.add(skeletonHelper);

// Guarda poses originais de repouso (Bind Pose)
const restQuats = new Map();
const restPos = new Map();
const targetQuats = new Map();
const targetPos = new Map();

Object.entries(avatar.bones).forEach(([name, bone]) => {
  restQuats.set(name, bone.quaternion.clone());
  restPos.set(name, bone.position.clone());
  targetQuats.set(name, bone.quaternion.clone());
  targetPos.set(name, bone.position.clone());
});

// ============================================================================
// 4. BOTÃO PARA EXPORTAR E BAIXAR O ARQUIVO .GLB REAL PRO SEU PC!
// ============================================================================
document.getElementById('btnDownloadGLB').addEventListener('click', () => {
  // Coloca temporariamente na bind pose neutra para exportar um GLB limpo de fábrica
  const savedQ = new Map();
  const savedP = new Map();
  Object.entries(avatar.bones).forEach(([name, b]) => {
    savedQ.set(name, b.quaternion.clone());
    savedP.set(name, b.position.clone());
    b.quaternion.copy(restQuats.get(name));
    b.position.copy(restPos.get(name));
  });
  avatar.exportRoot.updateMatrixWorld(true);

  const exporter = new GLTFExporter();
  exporter.parse(
    avatar.exportRoot,
    (glbBuffer) => {
      // Restaura pose atual
      Object.entries(avatar.bones).forEach(([name, b]) => {
        b.quaternion.copy(savedQ.get(name));
        b.position.copy(savedP.get(name));
      });

      const blob = new Blob([glbBuffer], { type: 'model/gltf-binary' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'head_rigged.glb';
      a.click();
      URL.revokeObjectURL(url);
      statusEl.textContent = 'Arquivo head_rigged.glb exportado com sucesso!';
    },
    (err) => console.error('Erro ao exportar GLB:', err),
    { binary: true }
  );
});

// ============================================================================
// 5. MOTOR DE RETARGETING (Corpo 100% Fixo + Pescoço + Cabeça + Expressões)
// ============================================================================
const filters = {
  pitch: new OneEuroFilter(1.6, 0.05),
  yaw: new OneEuroFilter(1.6, 0.05),
  roll: new OneEuroFilter(1.6, 0.05),
  jaw: new OneEuroFilter(2.5, 0.08),
  blinkL: new OneEuroFilter(3.0, 0.1),
  blinkR: new OneEuroFilter(3.0, 0.1),
};

let neutralInvQuat = null;
let latestRawQuat = null;

function setTargetEuler(boneName, rx, ry, rz) {
  const baseQ = restQuats.get(boneName);
  if (!baseQ) return;
  const deltaQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ'));
  targetQuats.set(boneName, baseQ.clone().multiply(deltaQ));
}

function getShape(shapes, name) {
  if (!shapes) return 0;
  return shapes.find((s) => s.categoryName === name)?.score || 0;
}

function resetNeutralPose() {
  Object.keys(avatar.bones).forEach((name) => {
    targetQuats.set(name, restQuats.get(name).clone());
    targetPos.set(name, restPos.get(name).clone());
  });
}

function updateAvatarFromFace(matrixData, shapes, landmarks2d, now) {
  drawFaceOverlay(landmarks2d);
  if (!matrixData) return;

  // Extrai apenas a ROTAÇÃO da matriz 4x4 (ignora translação p/ manter cabeça e corpo cravados no lugar!)
  const mat = new THREE.Matrix4().fromArray(matrixData);
  const rawQuat = new THREE.Quaternion().setFromRotationMatrix(mat);
  latestRawQuat = rawQuat.clone();

  if (!neutralInvQuat) {
    neutralInvQuat = rawQuat.clone().invert();
  }

  const relQuat = neutralInvQuat.clone().multiply(rawQuat);
  const rawEuler = new THREE.Euler().setFromQuaternion(relQuat, 'YXZ');

  const gain = Number(document.getElementById('rngRotGain').value);
  const neckShare = Number(document.getElementById('rngNeckShare').value); // Ex: 0.35 (35% pescoço, 65% cabeça)
  const headShare = 1.0 - neckShare;

  const sPitch = document.getElementById('chkInvPitch').checked ? 1 : -1;
  const sYaw   = document.getElementById('chkInvYaw').checked ? 1 : -1;
  const sRoll  = document.getElementById('chkInvRoll').checked ? 1 : -1;

  // Limites anatômicos confortáveis
  const pitch = THREE.MathUtils.clamp(filters.pitch.filter(rawEuler.x, now) * gain * sPitch, -0.70, 0.70);
  const yaw   = THREE.MathUtils.clamp(filters.yaw.filter(rawEuler.y, now) * gain * sYaw, -1.15, 1.15);
  const roll  = THREE.MathUtils.clamp(filters.roll.filter(rawEuler.z, now) * gain * sRoll, -0.60, 0.60);

  // 1. ROTAÇÃO DIVIDIDA ENTRE PESCOÇO E CABEÇA (Torso permanece 100% imóvel!)
  setTargetEuler('Neck', pitch * neckShare, yaw * neckShare, roll * (neckShare + 0.05));
  setTargetEuler('Head', pitch * headShare, yaw * headShare, roll * (headShare - 0.05));

  // 2. EXPRESSÕES FACIAIS EM TEMPO REAL (Blendshapes do MediaPipe)
  if (document.getElementById('chkExpressions').checked && shapes) {
    // Abrir a boca (Jaw gira pra baixo no eixo +X)
    const jawOpen = filters.jaw.filter(getShape(shapes, 'jawOpen'), now);
    setTargetEuler('Jaw', jawOpen * 0.58, 0, 0);

    // Direção do olhar (Globo ocular esquerdo e direito)
    // Obs: espelhado para acompanhar você como um espelho!
    const gazeH = (getShape(shapes, 'eyeLookInLeft') - getShape(shapes, 'eyeLookOutLeft'));
    const gazeV = (getShape(shapes, 'eyeLookUpLeft') - getShape(shapes, 'eyeLookDownLeft'));
    setTargetEuler('EyeL', -gazeV * 0.42, gazeH * 0.52, 0);
    setTargetEuler('EyeR', -gazeV * 0.42, gazeH * 0.52, 0);

    // Piscadas independentes (Pálpebras descem cobrindo o olho!)
    const blinkRUser = filters.blinkL.filter(getShape(shapes, 'eyeBlinkLeft'), now);
    const blinkLUser = filters.blinkR.filter(getShape(shapes, 'eyeBlinkRight'), now);
    setTargetEuler('LidL', blinkLUser * 1.15, 0, 0);
    setTargetEuler('LidR', blinkRUser * 1.15, 0, 0);

    // Sobrancelhas (Subir surpreso / Franzir bravo)
    const browUpL = getShape(shapes, 'browOuterUpRight') * 0.6 + getShape(shapes, 'browInnerUp') * 0.6;
    const browUpR = getShape(shapes, 'browOuterUpLeft') * 0.6 + getShape(shapes, 'browInnerUp') * 0.6;
    const browDownL = getShape(shapes, 'browDownRight');
    const browDownR = getShape(shapes, 'browDownLeft');

    const pBrowL = restPos.get('BrowL').clone();
    pBrowL.y += (browUpL - browDownL * 0.7) * 0.22;
    targetPos.set('BrowL', pBrowL);
    setTargetEuler('BrowL', 0, 0, -browDownL * 0.28 + browUpL * 0.12);

    const pBrowR = restPos.get('BrowR').clone();
    pBrowR.y += (browUpR - browDownR * 0.7) * 0.22;
    targetPos.set('BrowR', pBrowR);
    setTargetEuler('BrowR', 0, 0, browDownR * 0.28 - browUpR * 0.12);
  } else {
    setTargetEuler('Jaw', 0, 0, 0);
    setTargetEuler('EyeL', 0, 0, 0);
    setTargetEuler('EyeR', 0, 0, 0);
    setTargetEuler('LidL', 0, 0, 0);
    setTargetEuler('LidR', 0, 0, 0);
    targetPos.set('BrowL', restPos.get('BrowL').clone());
    targetPos.set('BrowR', restPos.get('BrowR').clone());
  }

  statusEl.textContent = 'Rastreando Pescoço, Cabeça e Expressões · Corpo fixo no lugar!';
}

// ============================================================================
// 6. OVERLAY 2D + WEBCAM + MEDIAPIPE FACE LANDMARKER
// ============================================================================
const KEY_POINTS = [10, 4, 152, 33, 133, 362, 263, 61, 291];

function drawFaceOverlay(landmarks) {
  if (overlay.width !== video.videoWidth && video.videoWidth > 0) {
    overlay.width = video.videoWidth;
    overlay.height = video.videoHeight;
  }
  ctx2d.clearRect(0, 0, overlay.width, overlay.height);
  if (!landmarks) return;

  ctx2d.fillStyle = 'rgba(56, 189, 248, 0.38)';
  for (let i = 0; i < landmarks.length; i += 4) {
    ctx2d.fillRect(landmarks[i].x * overlay.width - 1, landmarks[i].y * overlay.height - 1, 2, 2);
  }

  ctx2d.strokeStyle = '#b8ff57';
  ctx2d.lineWidth = 2.5;
  ctx2d.beginPath();
  ctx2d.moveTo(landmarks[10].x * overlay.width, landmarks[10].y * overlay.height);
  ctx2d.lineTo(landmarks[4].x * overlay.width, landmarks[4].y * overlay.height);
  ctx2d.lineTo(landmarks[152].x * overlay.width, landmarks[152].y * overlay.height);
  ctx2d.stroke();

  ctx2d.fillStyle = '#b8ff57';
  for (const idx of KEY_POINTS) {
    ctx2d.beginPath();
    ctx2d.arc(landmarks[idx].x * overlay.width, landmarks[idx].y * overlay.height, 3.5, 0, Math.PI * 2);
    ctx2d.fill();
  }
}

let faceLandmarker = null;
let currentStream = null;
let loopRunning = false;
let lastFaceSeen = 0;

async function populateCameras() {
  const select = document.getElementById('cameraSelect');
  const devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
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
  const videoConstraints = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 } };
  if (deviceId) videoConstraints.deviceId = { exact: deviceId };
  const nextStream = await navigator.mediaDevices.getUserMedia({ video: videoConstraints, audio: false });
  currentStream?.getTracks().forEach((t) => t.stop());
  currentStream = nextStream;
  video.srcObject = currentStream;
  await video.play();
  await populateCameras();
}

document.getElementById('btnStart').addEventListener('click', async (e) => {
  const btn = e.currentTarget;
  btn.disabled = true;
  try {
    statusEl.textContent = 'Carregando Google FaceLandmarker...';
    if (!faceLandmarker) {
      const vision = await FilesetResolver.forVisionTasks(
        'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm'
      );
      const modelUrl = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
      const options = {
        baseOptions: { modelAssetPath: modelUrl, delegate: 'GPU' },
        runningMode: 'VIDEO',
        numFaces: 1,
        outputFacialTransformationMatrixes: true,
        outputFaceBlendshapes: true,
        minFaceDetectionConfidence: 0.5,
        minFacePresenceConfidence: 0.35,
        minTrackingConfidence: 0.35,
      };
      try {
        faceLandmarker = await FaceLandmarker.createFromOptions(vision, options);
      } catch {
        options.baseOptions.delegate = 'CPU';
        faceLandmarker = await FaceLandmarker.createFromOptions(vision, options);
      }
    }

    await startCamera();
    document.getElementById('camBox').style.display = 'block';
    document.getElementById('btnCalibrate').disabled = false;
    btn.textContent = 'Câmera Ativa';

    if (!loopRunning) {
      loopRunning = true;
      let lastVideoTime = -1;
      const detectLoop = () => {
        if (video.readyState >= 2 && video.currentTime !== lastVideoTime) {
          lastVideoTime = video.currentTime;
          const now = performance.now();
          const res = faceLandmarker.detectForVideo(video, now);
          const matData = res.facialTransformationMatrixes?.[0]?.data;
          const shapes = res.faceBlendshapes?.[0]?.categories;
          const lm2d = res.faceLandmarks?.[0];

          if (matData && lm2d) {
            lastFaceSeen = now;
            updateAvatarFromFace(matData, shapes, lm2d, now);
          } else {
            drawFaceOverlay(null);
            if (now - lastFaceSeen > 600) {
              resetNeutralPose();
              statusEl.textContent = 'Procurando rosto na webcam...';
            }
          }
        }
        requestAnimationFrame(detectLoop);
      };
      detectLoop();
    }
  } catch (err) {
    console.error(err);
    statusEl.textContent = `Erro: ${err.message}`;
    statusEl.style.color = '#ff7b72';
    btn.disabled = false;
  }
});

document.getElementById('cameraSelect').addEventListener('change', (e) => {
  if (e.target.value) startCamera(e.target.value);
});

function calibrateNeutral() {
  if (latestRawQuat) {
    neutralInvQuat = latestRawQuat.clone().invert();
    statusEl.textContent = 'Olhar neutro calibrado!';
  }
}
document.getElementById('btnCalibrate').addEventListener('click', calibrateNeutral);
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') calibrateNeutral();
});
document.getElementById('btnDebug').addEventListener('click', () => {
  document.getElementById('debugPanel').classList.toggle('hidden');
});
document.getElementById('chkSkeleton').addEventListener('change', (e) => {
  skeletonHelper.visible = e.target.checked;
});
document.getElementById('btnResetView').addEventListener('click', () => controls.reset());

// ============================================================================
// 7. RENDER LOOP
// ============================================================================
const clock = new THREE.Clock();
let frameCount = 0;
let lastFpsUpdate = performance.now();

function renderLoop() {
  requestAnimationFrame(renderLoop);
  const dt = clock.getDelta();
  const alpha = 1 - Math.exp(-dt * 20);

  Object.entries(avatar.bones).forEach(([name, bone]) => {
    bone.quaternion.slerp(targetQuats.get(name), alpha);
    bone.position.lerp(targetPos.get(name), alpha);
  });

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