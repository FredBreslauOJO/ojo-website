import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// Mesclador leve sem dependências externas para unir as partes do SkinnedMesh
function mergeRigParts(geometries) {
  let totalVerts = 0;
  for (const g of geometries) totalVerts += g.attributes.position.count;

  const position = new Float32Array(totalVerts * 3);
  const normal = new Float32Array(totalVerts * 3);
  const color = new Float32Array(totalVerts * 3);
  const skinIndex = new Uint16Array(totalVerts * 4);
  const skinWeight = new Float32Array(totalVerts * 4);

  let offset = 0;
  for (const g of geometries) {
    const count = g.attributes.position.count;
    position.set(g.attributes.position.array, offset * 3);
    normal.set(g.attributes.normal.array, offset * 3);
    color.set(g.attributes.color.array, offset * 3);
    skinIndex.set(g.attributes.skinIndex.array, offset * 4);
    skinWeight.set(g.attributes.skinWeight.array, offset * 4);
    offset += count;
    g.dispose();
  }

  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(position, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  out.setAttribute('color', new THREE.BufferAttribute(color, 3));
  out.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndex, 4));
  out.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeight, 4));
  return out;
}

function buildAvatarRig() {
  const root = new THREE.Group();
  const bTorso = new THREE.Bone(); bTorso.name = 'Torso'; bTorso.position.set(0, -3.5, 0);
  const bNeck  = new THREE.Bone(); bNeck.name  = 'Neck';  bNeck.position.set(0, 2.1, 0);
  const bHead  = new THREE.Bone(); bHead.name  = 'Head';  bHead.position.set(0, 1.4, 0);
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

  function tagPart(geo, colorHex, weightFn) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.computeVertexNormals();
    const count = g.attributes.position.count;
    const pos = g.attributes.position;
    const colors = new Float32Array(count * 3);
    const sIdx = new Uint16Array(count * 4);
    const sWgt = new Float32Array(count * 4);
    const c = new THREE.Color(colorHex);

    for (let i = 0; i < count; i++) {
      colors[i * 3] = c.r; colors[i * 3 + 1] = c.g; colors[i * 3 + 2] = c.b;
      const [j0, w0, j1, w1, j2, w2] = weightFn(pos.getX(i), pos.getY(i), pos.getZ(i));
      sIdx[i * 4] = j0; sWgt[i * 4] = w0;
      sIdx[i * 4 + 1] = j1; sWgt[i * 4 + 1] = w1;
      sIdx[i * 4 + 2] = j2; sWgt[i * 4 + 2] = w2;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(sIdx, 4));
    g.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sWgt, 4));
    return g;
  }

  const parts = [];
  const torsoGeo = new THREE.CylinderGeometry(1.05, 2.3, 2.1, 36, 6);
  torsoGeo.scale(1.25, 1, 0.72); torsoGeo.translate(0, -2.55, -0.05);
  parts.push(tagPart(torsoGeo, 0x334155, () => [0, 1, 0, 0, 0, 0]));

  const collarGeo = new THREE.TorusGeometry(0.92, 0.15, 14, 36);
  collarGeo.rotateX(Math.PI / 2); collarGeo.scale(1.05, 0.85, 1); collarGeo.translate(0, -1.5, 0);
  parts.push(tagPart(collarGeo, 0x38bdf8, () => [0, 0.85, 1, 0.15, 0, 0]));

  const neckGeo = new THREE.CylinderGeometry(0.68, 0.82, 1.75, 32, 16, true);
  neckGeo.translate(0, -0.75, -0.02);
  parts.push(tagPart(neckGeo, 0xd4a373, (x, y) => {
    const t = THREE.MathUtils.clamp((y + 1.55) / 1.55, 0, 1);
    const w0 = Math.pow(1 - t, 2), w2 = Math.pow(t, 2.2), w1 = Math.max(0, 1 - w0 - w2);
    const s = w0 + w1 + w2 || 1;
    return [0, w0 / s, 1, w1 / s, 2, w2 / s];
  }));

  const headGeo = new THREE.SphereGeometry(1.52, 44, 36);
  headGeo.scale(0.96, 1.16, 1.02); headGeo.translate(0, 0.55, 0.05);
  parts.push(tagPart(headGeo, 0xe9bc94, (x, y, z) => {
    if (z > 0.35 && y < 0.02) {
      const jf = THREE.MathUtils.smoothstep(-y, -0.02, 0.55) * THREE.MathUtils.smoothstep(z, 0.35, 0.95) * 0.92;
      return [3, jf, 2, 1 - jf, 0, 0];
    }
    return [2, 1, 0, 0, 0, 0];
  }));

  const mouthIn = new THREE.SphereGeometry(0.46, 20, 14);
  mouthIn.scale(1.15, 0.65, 0.55); mouthIn.translate(0, -0.22, 1.16);
  parts.push(tagPart(mouthIn, 0x450a0a, () => [2, 0.5, 3, 0.5, 0, 0]));

  const lowerLip = new THREE.BoxGeometry(0.66, 0.12, 0.25);
  lowerLip.translate(0, -0.32, 1.42);
  parts.push(tagPart(lowerLip, 0xc97b63, () => [3, 1, 0, 0, 0, 0]));

  const nose = new THREE.ConeGeometry(0.24, 0.68, 18);
  nose.rotateX(Math.PI * 0.42); nose.translate(0, 0.22, 1.62);
  parts.push(tagPart(nose, 0xdfa97e, () => [2, 1, 0, 0, 0, 0]));

  [-1, 1].forEach((s) => {
    const ear = new THREE.SphereGeometry(0.36, 16, 14);
    ear.scale(0.38, 0.85, 0.55); ear.translate(s * 1.46, 0.38, 0);
    parts.push(tagPart(ear, 0xdca77c, () => [2, 1, 0, 0, 0, 0]));
  });

  [[-0.56, 4], [0.56, 5]].forEach(([x, bIdx]) => {
    const sc = new THREE.SphereGeometry(0.29, 20, 16); sc.translate(x, 0.42, 1.18);
    parts.push(tagPart(sc, 0xf8fafc, () => [bIdx, 1, 0, 0, 0, 0]));
    const ir = new THREE.SphereGeometry(0.14, 16, 12); ir.scale(1, 1, 0.5); ir.translate(x, 0.42, 1.43);
    parts.push(tagPart(ir, 0x0284c7, () => [bIdx, 1, 0, 0, 0, 0]));
    const pu = new THREE.SphereGeometry(0.075, 14, 10); pu.scale(1, 1, 0.5); pu.translate(x, 0.42, 1.47);
    parts.push(tagPart(pu, 0x090d16, () => [bIdx, 1, 0, 0, 0, 0]));
  });

  [[-0.56, 8], [0.56, 9]].forEach(([x, bIdx]) => {
    const lid = new THREE.SphereGeometry(0.315, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.48);
    lid.rotateX(-0.35); lid.translate(x, 0.42, 1.18);
    parts.push(tagPart(lid, 0xd49f75, () => [bIdx, 1, 0, 0, 0, 0]));
  });

  [[-0.58, 6, -0.06], [0.58, 7, 0.06]].forEach(([x, bIdx, tilt]) => {
    const br = new THREE.BoxGeometry(0.56, 0.12, 0.18);
    br.rotateZ(tilt); br.translate(x, 0.88, 1.38);
    parts.push(tagPart(br, 0x27272a, () => [bIdx, 1, 0, 0, 0, 0]));
  });

  const hair = new THREE.SphereGeometry(1.56, 36, 24, 0, Math.PI * 2, 0, Math.PI * 0.56);
  hair.scale(0.98, 1.15, 1.05); hair.rotateX(-0.22); hair.translate(0, 0.62, 0);
  parts.push(tagPart(hair, 0x1e293b, () => [2, 1, 0, 0, 0, 0]));

  const merged = mergeRigParts(parts);
  const mesh = new THREE.SkinnedMesh(
    merged,
    new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.08 })
  );
  mesh.frustumCulled = false;
  mesh.add(bTorso);
  root.add(mesh);
  root.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(boneList));

  return {
    root,
    bones: { Torso: bTorso, Neck: bNeck, Head: bHead, Jaw: bJaw, EyeL: bEyeL, EyeR: bEyeR, BrowL: bBrowL, BrowR: bBrowR, LidL: bLidL, LidR: bLidR },
  };
}

export function createFaceExperience({ container, telemetry, cameraManager, onComplete }) {
  container.innerHTML = `
    <div class="exp-hud">
      <span class="exp-step">Ato II · Espelho Cervical & Expressão</span>
      <h2>Sincronia Facial (<span id="faceSyncPct">0</span>%)</h2>
      <p id="faceStatusText">Gire suavemente a cabeça, pisque e abra a boca para sincronizar o avatar e gravar as ondas harmônicas do seu cristal.</p>
      <div style="width:100%;height:5px;background:rgba(255,255,255,0.1);border-radius:99px;overflow:hidden;margin-bottom:14px;">
        <div id="faceSyncBar" style="width:0%;height:100%;background:linear-gradient(90deg,#38bdf8,#b8ff57);transition:width 0.15s;"></div>
      </div>
      <div class="exp-actions">
        <button class="primary-btn" id="btnFaceCam">Ativar Câmera</button>
        <button id="btnFaceCalib" disabled>Calibrar Olhar (Espaço)</button>
        <button class="ghost-btn" id="btnFaceSkip">Avançar ↓</button>
      </div>
    </div>
  `;

  const statusText = container.querySelector('#faceStatusText');
  const syncPctEl = container.querySelector('#faceSyncPct');
  const syncBarEl = container.querySelector('#faceSyncBar');
  const btnCam = container.querySelector('#btnFaceCam');
  const btnCalib = container.querySelector('#btnFaceCalib');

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
  renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;z-index:1;';
  container.appendChild(renderer.domElement);

  scene.add(new THREE.HemisphereLight(0xe2e8f0, 0x1e293b, 2.0));
  const keyLight = new THREE.DirectionalLight(0xffffff, 2.8);
  keyLight.position.set(4, 7, 10);
  scene.add(keyLight);
  const rimLight = new THREE.DirectionalLight(0x38bdf8, 1.8);
  rimLight.position.set(-7, 4, -6);
  scene.add(rimLight);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.enableZoom = false;
  controls.target.set(0, 0.7, 0);
  controls.mouseButtons = { LEFT: null, MIDDLE: null, RIGHT: THREE.MOUSE.ROTATE };

  const avatar = buildAvatarRig();
  scene.add(avatar.root);

  const restQuats = new Map(), restPos = new Map();
  const targetQuats = new Map(), targetPos = new Map();
  Object.entries(avatar.bones).forEach(([name, b]) => {
    restQuats.set(name, b.quaternion.clone());
    restPos.set(name, b.position.clone());
    targetQuats.set(name, b.quaternion.clone());
    targetPos.set(name, b.position.clone());
  });

  function setTargetEuler(name, rx, ry, rz) {
    const base = restQuats.get(name);
    if (base) targetQuats.set(name, base.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ'))));
  }

  function getShape(shapes, key) {
    return shapes?.find((s) => s.categoryName === key)?.score || 0;
  }

  let neutralInvQuat = null;
  let latestRawQuat = null;
  let lastTsMs = 0;

  const stats = {
    maxYaw: 0.1,
    maxPitch: 0.1,
    maxExpr: 0.1,
    syncProgress: 0,
    completedOnce: false,
  };

  function drawFaceOverlay(landmarks) {
    const cvs = cameraManager.overlayEl;
    const vid = cameraManager.videoEl;
    if (!cvs || !vid) return;
    if (cvs.width !== vid.videoWidth && vid.videoWidth > 0) {
      cvs.width = vid.videoWidth; cvs.height = vid.videoHeight;
    }
    const ctx = cvs.getContext('2d');
    ctx.clearRect(0, 0, cvs.width, cvs.height);
    if (!landmarks) return;

    ctx.fillStyle = 'rgba(56,189,248,0.38)';
    for (let i = 0; i < landmarks.length; i += 4) {
      ctx.fillRect(landmarks[i].x * cvs.width - 1, landmarks[i].y * cvs.height - 1, 2, 2);
    }
    ctx.strokeStyle = '#b8ff57'; ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(landmarks[10].x * cvs.width, landmarks[10].y * cvs.height);
    ctx.lineTo(landmarks[4].x * cvs.width, landmarks[4].y * cvs.height);
    ctx.lineTo(landmarks[152].x * cvs.width, landmarks[152].y * cvs.height);
    ctx.stroke();
  }

  function updateAvatar(matData, shapes, dt) {
    const mat = new THREE.Matrix4().fromArray(matData);
    const rawQuat = new THREE.Quaternion().setFromRotationMatrix(mat);
    latestRawQuat = rawQuat.clone();
    if (!neutralInvQuat) neutralInvQuat = rawQuat.clone().invert();

    const relQuat = neutralInvQuat.clone().multiply(rawQuat);
    const euler = new THREE.Euler().setFromQuaternion(relQuat, 'YXZ');

    const pitch = THREE.MathUtils.clamp(-euler.x * 1.15, -0.7, 0.7);
    const yaw   = THREE.MathUtils.clamp(-euler.y * 1.15, -1.15, 1.15);
    const roll  = THREE.MathUtils.clamp(-euler.z * 1.15, -0.6, 0.6);

    setTargetEuler('Neck', pitch * 0.35, yaw * 0.35, roll * 0.4);
    setTargetEuler('Head', pitch * 0.65, yaw * 0.65, roll * 0.6);

    const jawOpen = getShape(shapes, 'jawOpen');
    const blinkL  = getShape(shapes, 'eyeBlinkRight');
    const blinkR  = getShape(shapes, 'eyeBlinkLeft');
    const browUp  = getShape(shapes, 'browInnerUp');
    const gazeH   = getShape(shapes, 'eyeLookInLeft') - getShape(shapes, 'eyeLookOutLeft');
    const gazeV   = getShape(shapes, 'eyeLookUpLeft') - getShape(shapes, 'eyeLookDownLeft');

    setTargetEuler('Jaw', jawOpen * 0.58, 0, 0);
    setTargetEuler('LidL', blinkL * 1.15, 0, 0);
    setTargetEuler('LidR', blinkR * 1.15, 0, 0);
    setTargetEuler('EyeL', -gazeV * 0.42, gazeH * 0.52, 0);
    setTargetEuler('EyeR', -gazeV * 0.42, gazeH * 0.52, 0);

    ['BrowL', 'BrowR'].forEach((bName) => {
      const p = restPos.get(bName).clone();
      p.y += browUp * 0.22;
      targetPos.set(bName, p);
    });

    stats.maxYaw   = Math.max(stats.maxYaw, Math.abs(yaw));
    stats.maxPitch = Math.max(stats.maxPitch, Math.abs(pitch));
    stats.maxExpr  = Math.max(stats.maxExpr, jawOpen, browUp);

    const activity = Math.abs(yaw) * 0.35 + Math.abs(pitch) * 0.35 + jawOpen * 0.6 + browUp * 0.5 + 0.08;
    if (!stats.completedOnce) {
      stats.syncProgress = Math.min(100, stats.syncProgress + activity * dt * 22);
      const pct = Math.round(stats.syncProgress);
      syncPctEl.textContent = String(pct);
      syncBarEl.style.width = `${pct}%`;

      if (stats.syncProgress >= 100) {
        stats.completedOnce = true;
        statusText.textContent = 'Sincronia concluída! Desbloqueando Ato III...';
        telemetry.updateMetrics({
          faceCompleted: true,
          headYawRange: THREE.MathUtils.clamp(stats.maxYaw, 0.2, 1.1),
          headPitchRange: THREE.MathUtils.clamp(stats.maxPitch, 0.2, 0.8),
          expressionPeak: THREE.MathUtils.clamp(stats.maxExpr, 0.2, 1.0),
        });
        setTimeout(() => onComplete(), 1100);
      }
    }
  }

  let faceLandmarker = null;
  let running = false;
  let cameraReady = false;
  let activating = false;
  let lastVideoTime = -1;

  async function activateFaceTracking() {
    if (activating || cameraReady) return;
    activating = true;
    btnCam.disabled = true;
    statusText.textContent = 'Carregando Google FaceLandmarker...';
    try {
      faceLandmarker = await cameraManager.getFaceLandmarker();
      await cameraManager.startStream();
      cameraReady = true;
      btnCam.textContent = 'Câmera Ativa';
      btnCalib.disabled = false;
      if (running) cameraManager.showPreview('Ato II · Rosto');
      statusText.textContent = 'Mova o pescoço, olhe para os lados e abra a boca para chegar a 100%.';
    } catch (err) {
      statusText.textContent = `Erro na câmera: ${err.message}`;
      btnCam.disabled = false;
    } finally {
      activating = false;
    }
  }

  btnCam.addEventListener('click', activateFaceTracking);
  btnCalib.addEventListener('click', () => {
    if (latestRawQuat) neutralInvQuat = latestRawQuat.clone().invert();
  });
  window.addEventListener('keydown', (e) => {
    if (running && e.code === 'Space' && latestRawQuat) neutralInvQuat = latestRawQuat.clone().invert();
  });

  container.querySelector('#btnFaceSkip').addEventListener('click', () => {
    telemetry.updateMetrics({ faceCompleted: true });
    onComplete();
  });

  function resize() {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    renderer.render(scene, camera);
  }
  window.addEventListener('resize', resize);
  resize();

  const clock = new THREE.Clock();
  function loop() {
    if (!running) return;
    requestAnimationFrame(loop);

    const dt = Math.min(clock.getDelta(), 0.05);
    const vid = cameraManager.videoEl;
    if (cameraReady && faceLandmarker && vid && vid.readyState >= 2 && vid.videoWidth > 0 && vid.currentTime !== lastVideoTime) {
      lastVideoTime = vid.currentTime;
      const ts = Math.max(performance.now(), lastTsMs + 1);
      lastTsMs = ts;
      const res = faceLandmarker.detectForVideo(vid, ts);
      const matData = res.facialTransformationMatrixes?.[0]?.data;
      const shapes = res.faceBlendshapes?.[0]?.categories;
      const lm2d = res.faceLandmarks?.[0];
      if (matData && lm2d) {
        drawFaceOverlay(lm2d);
        updateAvatar(matData, shapes, dt);
      } else {
        drawFaceOverlay(null);
      }
    }

    const alpha = 1 - Math.exp(-dt * 18);
    Object.entries(avatar.bones).forEach(([name, b]) => {
      b.quaternion.slerp(targetQuats.get(name), alpha);
      b.position.lerp(targetPos.get(name), alpha);
    });

    controls.update();
    renderer.render(scene, camera);
  }

  return {
    resume() {
      if (!running) {
        running = true;
        resize();
        clock.getDelta();
        if (cameraManager.stream && !cameraReady) activateFaceTracking();
        else if (cameraReady) cameraManager.showPreview('Ato II · Rosto');
        loop();
      }
    },
    pause() {
      running = false;
      cameraManager.hidePreview();
    },
  };
}