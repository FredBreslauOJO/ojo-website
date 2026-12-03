import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

class OneEuroFilter {
  constructor(minCutoff = 1.5, beta = 0.05) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.s = null;
    this.ds = 0;
    this.lastTime = null;
  }
  alpha(cutoff, dt) {
    const tau = 1.0 / (2 * Math.PI * cutoff);
    return 1.0 / (1.0 + tau / dt);
  }
  filter(val, now = performance.now()) {
    if (this.s === null) {
      this.s = val;
      this.lastTime = now;
      return val;
    }
    const dt = Math.max((now - this.lastTime) / 1000, 1 / 120);
    this.lastTime = now;
    const dv = (val - this.s) / dt;
    this.ds = this.ds + this.alpha(1.0, dt) * (dv - this.ds);
    const cutoff = this.minCutoff + this.beta * Math.abs(this.ds);
    this.s = this.s + this.alpha(cutoff, dt) * (val - this.s);
    return this.s;
  }
}

const HAND_CONNECTIONS = [
  [0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],
  [9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]
];

export function createHandExperience({ container, telemetry, cameraManager, onComplete }) {
  container.innerHTML = `
    <div class="exp-hud">
      <span class="exp-step">Ato I · Captura de Mão & Espaço</span>
      <h2>Alinhamento Cinético (<span id="handAlignedCount">0</span>/3)</h2>
      <p id="handStatusText">Ative a câmera e use o movimento de pinça (polegar + indicador) para alinhar os 3 artefatos nos anéis centrais.</p>
      <div class="exp-actions">
        <button class="primary-btn" id="btnHandCam">Ativar Câmera</button>
        <button id="btnHandCalib" disabled>Calibrar Z (Espaço)</button>
        <button class="ghost-btn" id="btnHandSkip" title="Avançar sem webcam">Pular ↓</button>
      </div>
    </div>
  `;

  const statusText = container.querySelector('#handStatusText');
  const countEl = container.querySelector('#handAlignedCount');
  const btnCam = container.querySelector('#btnHandCam');
  const btnCalib = container.querySelector('#btnHandCalib');

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0e14);

  const FLOOR_Y = -6.5;
  const grid = new THREE.GridHelper(46, 46, 0x26354d, 0x151d2a);
  grid.position.y = FLOOR_Y;
  scene.add(grid);

  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 200);
  camera.position.set(0, 3.5, 25);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;z-index:1;';
  container.appendChild(renderer.domElement);

  scene.add(new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 2.2));
  const dirLight = new THREE.DirectionalLight(0xffffff, 3.0);
  dirLight.position.set(-6, 14, 14);
  scene.add(dirLight);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.enableZoom = false; // Mantém a roda do mouse livre para rolar a página!
  controls.mouseButtons = { LEFT: null, MIDDLE: null, RIGHT: THREE.MOUSE.ROTATE };

  function createShadow(radius, color = 0x000000, opacity = 0.45) {
    const m = new THREE.Mesh(
      new THREE.CircleGeometry(radius, 24),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false })
    );
    m.rotation.x = -Math.PI / 2;
    m.position.y = FLOOR_Y + 0.02;
    scene.add(m);
    return m;
  }

  // Linha e 3 Bases de Alinhamento
  const SLOT_Y = -2.3, SLOT_Z = -0.5;
  const alignBeam = new THREE.Mesh(
    new THREE.CylinderGeometry(0.07, 0.07, 14, 16),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.45 })
  );
  alignBeam.rotation.z = Math.PI / 2;
  alignBeam.position.set(0, SLOT_Y, SLOT_Z);
  scene.add(alignBeam);

  const targetSlots = [-5.5, 0, 5.5].map((x) => {
    const pos = new THREE.Vector3(x, SLOT_Y, SLOT_Z);
    const group = new THREE.Group();
    group.position.copy(pos);

    const outerRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.75, 0.09, 16, 48),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.75 })
    );
    outerRing.rotation.x = Math.PI / 2;
    const innerDisc = new THREE.Mesh(
      new THREE.CircleGeometry(1.65, 32),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.14, side: THREE.DoubleSide })
    );
    innerDisc.rotation.x = Math.PI / 2;
    group.add(outerRing, innerDisc);
    scene.add(group);
    return { position: pos, group, outerRing, innerDisc, occupiedBy: null };
  });

  const SPAWN_POSITIONS = [
    new THREE.Vector3(-6.6, 3.3, 2.0),
    new THREE.Vector3(0.0, 4.2, -2.5),
    new THREE.Vector3(6.6, 2.9, 1.6),
  ];
  const colors = [0xf97316, 0xa855f7, 0x10b981];
  const grabbables = [];
  const hitProxies = [];

  SPAWN_POSITIONS.forEach((spawnPos, idx) => {
    const geo = idx === 1
      ? new THREE.OctahedronGeometry(1.6, 0)
      : idx === 2
        ? new THREE.TorusKnotGeometry(0.95, 0.32, 72, 16)
        : new THREE.BoxGeometry(2.2, 2.2, 2.2);

    const mesh = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ color: colors[idx], roughness: 0.3, metalness: 0.2 })
    );
    mesh.position.copy(spawnPos);

    const outline = new THREE.LineSegments(
      new THREE.EdgesGeometry(geo, 20),
      new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0 })
    );
    outline.scale.setScalar(1.05);
    mesh.add(outline);

    const hitSphere = new THREE.Mesh(
      new THREE.SphereGeometry(3.0, 14, 14),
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
      shadow: createShadow(1.35, 0x000000, 0.5),
      lockedSlot: null,
    };
    scene.add(mesh);
    grabbables.push(mesh);
  });

  // Cursor 3D da Pinça
  const pinchCursor = new THREE.Mesh(
    new THREE.SphereGeometry(0.42, 24, 24),
    new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0284c7, roughness: 0.2 })
  );
  pinchCursor.visible = false;
  scene.add(pinchCursor);

  const cursorRing = new THREE.Mesh(
    new THREE.RingGeometry(0.58, 0.76, 32),
    new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, transparent: true, opacity: 0.75 })
  );
  pinchCursor.add(cursorRing);
  const cursorShadow = createShadow(0.55, 0x38bdf8, 0.35);
  cursorShadow.visible = false;

  // Estado de Tracking e Telemetria
  const filters = {
    ndcX: new OneEuroFilter(1.5, 0.05),
    ndcY: new OneEuroFilter(1.5, 0.05),
    scale: new OneEuroFilter(0.9, 0.025),
    pinch: new OneEuroFilter(2.0, 0.05),
  };

  const raycaster = new THREE.Raycaster();
  const pointerNDC = new THREE.Vector2();
  let neutralPalmSize = null;
  let latestPalmSize = 0.18;
  let smoothHandQuat = new THREE.Quaternion();
  let hasHandQuat = false;

  const stats = {
    pinchCount: 0,
    minX: 1, maxX: -1, minY: 1, maxY: -1,
    alignedCount: 0,
    completedOnce: false,
  };

  const pinchState = {
    isPinching: false,
    lastPinchTime: 0,
    cursorTarget: new THREE.Vector3(),
    hoveredObject: null,
    grabbedObject: null,
    grabStartCursor: new THREE.Vector3(),
    grabStartObjPos: new THREE.Vector3(),
    grabStartHandQuat: new THREE.Quaternion(),
    grabStartObjQuat: new THREE.Quaternion(),
  };

  function unprojectAtZ(ndcX, ndcY, targetZ) {
    raycaster.setFromCamera({ x: ndcX, y: ndcY }, camera);
    const dir = raycaster.ray.direction;
    const orig = raycaster.ray.origin;
    const t = (targetZ - orig.z) / (dir.z || -0.0001);
    return orig.clone().addScaledVector(dir, t);
  }

  function findTarget(ndc) {
    const free = hitProxies.filter((hp) => !hp.userData.ownerMesh.userData.lockedSlot);
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(free, false);
    if (hits.length > 0) return hits[0].object.userData.ownerMesh;

    let best = null, bestD = 0.28;
    const proj = new THREE.Vector3();
    for (const obj of grabbables) {
      if (obj.userData.lockedSlot) continue;
      proj.copy(obj.position).project(camera);
      const d = Math.hypot(proj.x - ndc.x, proj.y - ndc.y);
      if (d < bestD) { bestD = d; best = obj; }
    }
    return best;
  }

  function computePalmQuat(lmWorld, side) {
    const v = (i) => new THREE.Vector3(-lmWorld[i].x, -lmWorld[i].y, -lmWorld[i].z);
    const p0 = v(0), p5 = v(5), p9 = v(9), p17 = v(17);
    const up = p9.clone().sub(p0).normalize();
    const across = p5.clone().sub(p17).normalize();
    if (side === 'Right') across.negate();
    const normal = new THREE.Vector3().crossVectors(across, up).normalize();
    const right = new THREE.Vector3().crossVectors(up, normal).normalize();
    const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, normal));
    if (!hasHandQuat) { smoothHandQuat.copy(q); hasHandQuat = true; }
    else smoothHandQuat.slerp(q, 0.32);
    return smoothHandQuat.clone();
  }

  function drawOverlay(landmarks) {
    const cvs = cameraManager.overlayEl;
    const vid = cameraManager.videoEl;
    if (!cvs || !vid) return;
    if (cvs.width !== vid.videoWidth && vid.videoWidth > 0) {
      cvs.width = vid.videoWidth;
      cvs.height = vid.videoHeight;
    }
    const ctx = cvs.getContext('2d');
    ctx.clearRect(0, 0, cvs.width, cvs.height);
    if (!landmarks) return;

    ctx.strokeStyle = 'rgba(184,255,87,0.75)';
    ctx.lineWidth = 2.5;
    for (const [a, b] of HAND_CONNECTIONS) {
      ctx.beginPath();
      ctx.moveTo(landmarks[a].x * cvs.width, landmarks[a].y * cvs.height);
      ctx.lineTo(landmarks[b].x * cvs.width, landmarks[b].y * cvs.height);
      ctx.stroke();
    }
    const tx = landmarks[4].x * cvs.width, ty = landmarks[4].y * cvs.height;
    const ix = landmarks[8].x * cvs.width, iy = landmarks[8].y * cvs.height;
    ctx.strokeStyle = pinchState.isPinching ? '#facc15' : '#38bdf8';
    ctx.lineWidth = pinchState.isPinching ? 5 : 2;
    ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(ix, iy); ctx.stroke();
  }

  function checkSlotSnap(obj) {
    for (const slot of targetSlots) {
      if (slot.occupiedBy) continue;
      if (obj.userData.targetPos.distanceTo(slot.position) <= 3.1) {
        slot.occupiedBy = obj;
        obj.userData.lockedSlot = slot;
        obj.userData.targetPos.copy(slot.position);
        obj.userData.targetQuat.identity();
        slot.outerRing.material.color.setHex(0xb8ff57);
        slot.innerDisc.material.color.setHex(0xb8ff57);
        slot.innerDisc.material.opacity = 0.38;

        pinchState.grabbedObject = null;
        stats.alignedCount++;
        countEl.textContent = String(stats.alignedCount);

        if (stats.alignedCount === 3) {
          alignBeam.material.color.setHex(0xb8ff57);
          statusText.textContent = 'Alinhamento completo! Avançando para o Ato II...';
          const entropy = THREE.MathUtils.clamp(((stats.maxX - stats.minX) + (stats.maxY - stats.minY)) * 0.35, 0.15, 1.0);
          telemetry.updateMetrics({
            handCompleted: true,
            pinchCount: stats.pinchCount,
            handSpatialEntropy: entropy,
          });
          if (!stats.completedOnce) {
            stats.completedOnce = true;
            setTimeout(() => onComplete(), 1300);
          }
        }
        return;
      }
    }
  }

  function updateFromHand(lm2d, lmWorld, side, now) {
    const lenP = Math.hypot(lm2d[9].x - lm2d[0].x, lm2d[9].y - lm2d[0].y);
    const widP = Math.hypot(lm2d[5].x - lm2d[17].x, lm2d[5].y - lm2d[17].y) * 1.25;
    const scale2D = filters.scale.filter(Math.max(lenP, widP, 0.06), now);
    latestPalmSize = scale2D;
    if (neutralPalmSize === null) neutralPalmSize = scale2D;

    const midX = (lm2d[4].x + lm2d[8].x) * 0.5;
    const midY = (lm2d[4].y + lm2d[8].y) * 0.5;
    const rawX = 1.0 - (midX * 0.65 + lm2d[5].x * 0.35);
    const rawY = midY * 0.65 + lm2d[5].y * 0.35;

    const ndcX = filters.ndcX.filter(rawX * 2 - 1, now);
    const ndcY = filters.ndcY.filter(-(rawY * 2 - 1), now);
    pointerNDC.set(ndcX, ndcY);

    stats.minX = Math.min(stats.minX, ndcX); stats.maxX = Math.max(stats.maxX, ndcX);
    stats.minY = Math.min(stats.minY, ndcY); stats.maxY = Math.max(stats.maxY, ndcY);

    const handDeltaZ = THREE.MathUtils.clamp(-(scale2D - neutralPalmSize) * 65.0, -15, 10);
    const handQuat = computePalmQuat(lmWorld, side);

    const dist2D = Math.hypot(lm2d[4].x - lm2d[8].x, lm2d[4].y - lm2d[8].y) / scale2D;
    const ratio = filters.pinch.filter(dist2D, now);

    const wasPinching = pinchState.isPinching;
    if (!wasPinching && ratio < 0.38) {
      pinchState.isPinching = true;
      pinchState.lastPinchTime = now;
      stats.pinchCount++;
    } else if (wasPinching && ratio > 0.56) {
      pinchState.isPinching = false;
    }

    if (!pinchState.grabbedObject) {
      const target = findTarget(pointerNDC);
      pinchState.hoveredObject = target;
      const cursorZ = target ? target.position.z + 1.5 : handDeltaZ;
      pinchState.cursorTarget.copy(unprojectAtZ(ndcX, ndcY, cursorZ));

      const buffered = pinchState.isPinching && (now - pinchState.lastPinchTime <= 250);
      if (target && ((!wasPinching && pinchState.isPinching) || buffered)) {
        pinchState.grabbedObject = target;
        pinchState.grabStartObjPos.copy(target.position);
        pinchState.grabStartObjQuat.copy(target.quaternion);
        pinchState.grabStartHandQuat.copy(handQuat);
        const anchor = unprojectAtZ(ndcX, ndcY, target.position.z);
        pinchState.grabStartCursor.set(anchor.x, anchor.y, handDeltaZ);
      }
    }

    if (pinchState.grabbedObject) {
      if (!pinchState.isPinching) {
        pinchState.grabbedObject = null;
      } else {
        const obj = pinchState.grabbedObject;
        const newZ = THREE.MathUtils.clamp(
          pinchState.grabStartObjPos.z + (handDeltaZ - pinchState.grabStartCursor.z), -15, 9
        );
        const posAtZ = unprojectAtZ(ndcX, ndcY, newZ);
        obj.userData.targetPos.set(
          posAtZ.x + (pinchState.grabStartObjPos.x - pinchState.grabStartCursor.x),
          Math.max(FLOOR_Y + 1.35, posAtZ.y + (pinchState.grabStartObjPos.y - pinchState.grabStartCursor.y)),
          newZ
        );
        pinchState.cursorTarget.set(posAtZ.x, posAtZ.y, newZ + 1.4);

        const dq = handQuat.clone().multiply(pinchState.grabStartHandQuat.clone().invert());
        obj.userData.targetQuat.copy(dq).multiply(pinchState.grabStartObjQuat);
        checkSlotSnap(obj);
      }
    }

    pinchCursor.visible = true;
    cursorShadow.visible = true;
    pinchCursor.material.color.setHex(pinchState.isPinching ? 0xb8ff57 : 0x38bdf8);
    cursorRing.scale.setScalar(THREE.MathUtils.clamp(ratio * 1.6, 0.45, 2.1));
    cursorRing.lookAt(camera.position);

    for (const obj of grabbables) {
      const locked = Boolean(obj.userData.lockedSlot);
      const grabbed = obj === pinchState.grabbedObject;
      const hovered = obj === pinchState.hoveredObject && !grabbed && !locked;
      obj.userData.outline.material.opacity = locked ? 0.9 : grabbed ? 1.0 : hovered ? 0.85 : 0.0;
      obj.userData.outline.material.color.setHex(locked || grabbed ? 0xb8ff57 : 0xffffff);
    }
  }

  let handLandmarker = null;
  let running = false;
  let cameraReady = false;
  let lastVideoTime = -1;

  async function activateHandTracking() {
    btnCam.disabled = true;
    statusText.textContent = 'Carregando Google HandLandmarker...';
    try {
      handLandmarker = await cameraManager.getHandLandmarker();
      await cameraManager.startStream();
      cameraReady = true;
      btnCam.textContent = 'Câmera Ativa';
      btnCalib.disabled = false;
      if (running) cameraManager.showPreview('Ato I · Mão');
      statusText.textContent = 'Pinça pronta! Alinhe os 3 objetos nos anéis azuis.';
    } catch (err) {
      statusText.textContent = `Erro na câmera: ${err.message}`;
      btnCam.disabled = false;
    }
  }

  btnCam.addEventListener('click', activateHandTracking);
  btnCalib.addEventListener('click', () => { neutralPalmSize = latestPalmSize; });
  window.addEventListener('keydown', (e) => {
    if (running && e.code === 'Space') neutralPalmSize = latestPalmSize;
  });

  container.querySelector('#btnHandSkip').addEventListener('click', () => {
    telemetry.updateMetrics({ handCompleted: true });
    onComplete();
  });

  function resize() {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  }
  window.addEventListener('resize', resize);
  resize();

  const clock = new THREE.Clock();
  function loop() {
    if (!running) return;
    requestAnimationFrame(loop);

    const vid = cameraManager.videoEl;
    if (cameraReady && handLandmarker && vid && vid.readyState >= 2 && vid.currentTime !== lastVideoTime) {
      lastVideoTime = vid.currentTime;
      const now = performance.now();
      const res = handLandmarker.detectForVideo(vid, now);
      const lm2d = res.landmarks?.[0];
      const lmWorld = res.worldLandmarks?.[0];
      const side = res.handednesses?.[0]?.[0]?.categoryName || 'Right';
      if (lm2d && lmWorld) {
        drawOverlay(lm2d);
        updateFromHand(lm2d, lmWorld, side, now);
      } else {
        drawOverlay(null);
      }
    }

    const dt = Math.min(clock.getDelta(), 0.05);
    const alpha = 1 - Math.exp(-dt * 18);

    if (pinchCursor.visible) {
      pinchCursor.position.lerp(pinchState.cursorTarget, alpha);
      cursorShadow.position.x = pinchCursor.position.x;
      cursorShadow.position.z = pinchCursor.position.z;
    }
    for (const obj of grabbables) {
      obj.position.lerp(obj.userData.targetPos, alpha);
      obj.quaternion.slerp(obj.userData.targetQuat, alpha);
      obj.userData.shadow.position.x = obj.position.x;
      obj.userData.shadow.position.z = obj.position.z;
    }

    controls.update();
    renderer.render(scene, camera);
  }

  return {
    resume() {
      if (!running) {
        running = true;
        resize();
        clock.getDelta();
        if (cameraManager.stream && !cameraReady) activateHandTracking();
        else if (cameraReady) cameraManager.showPreview('Ato I · Mão');
        loop();
      }
    },
    pause() {
      running = false;
      cameraManager.hidePreview();
    },
  };
}