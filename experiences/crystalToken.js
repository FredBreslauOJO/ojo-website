import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { downloadPrintableSTL, downloadDigitalGLB } from '../core/exporter3d.js';

/**
 * Gera geometria de cristal paramétrico 100% fechada (Watertight / Manifold) com base plana em Y=0.
 */
function buildWatertightCrystalGeometry(dna) {
  const N = dna.facets;      // Lados radiais (5 a 11)
  const M = 18;              // Anéis verticais
  const H = dna.height;      // Altura total
  const baseRadius = 0.72;

  const positions = [];
  const indices = [];

  // Vértice 0: Centro exato da base plana (Y = 0)
  positions.push(0, 0, 0);

  // Vértices 1 .. (M+1)*N: Anéis da base até a coroa
  for (let i = 0; i <= M; i++) {
    const t = i / M; // 0 na base -> 1 no topo da coroa lateral
    const y = t * H * (1.0 - dna.crownRatio * 0.55);

    // Perfil de raio: pedestal chanfrado estável na base + corpo cristalino + afunilamento superior
    let profileR;
    if (i === 0) {
      profileR = baseRadius; // Base colada na mesa
    } else if (i === 1) {
      profileR = baseRadius * 0.94; // Chanfro limpo do pedestal
    } else {
      const bodyT = (i - 1) / (M - 1);
      const taper = 1.0 - Math.pow(bodyT, 1.65) * 0.58;
      const harmonic = 1.0 + Math.sin(bodyT * Math.PI * dna.ribFrequency) * dna.ribAmplitude;
      profileR = baseRadius * 0.88 * taper * harmonic;
    }

    // Torção progressiva (nula nos 2 primeiros anéis para manter o pedestal firme)
    const twist = i <= 1 ? 0 : dna.twistRad * Math.pow((i - 1) / (M - 1), 1.15);

    for (let j = 0; j < N; j++) {
      const baseAngle = (j / N) * Math.PI * 2;
      const theta = baseAngle + twist;

      // Assimetria orgânica determinística por faceta (nula na base plana i=0)
      const facetMod = i === 0
        ? 1.0
        : 1.0 + Math.cos(baseAngle * 2 + dna.facets) * dna.asymmetry
              + Math.sin(baseAngle * 3 + i * 0.35) * (dna.asymmetry * 0.45);

      const r = Math.max(0.12, profileR * facetMod);
      positions.push(Math.cos(theta) * r, y, Math.sin(theta) * r);
    }
  }

  // Último Vértice: Ápice agudo do cristal no topo (Y = H)
  const apexIndex = 1 + (M + 1) * N;
  const leanX = Math.cos(dna.twistRad) * dna.asymmetry * 0.18;
  const leanZ = Math.sin(dna.twistRad) * dna.asymmetry * 0.18;
  positions.push(leanX, H, leanZ);

  const ringStart = (i) => 1 + i * N;

  // 1. Tampa Inferior Plana (Normal apontando para -Y)
  for (let j = 0; j < N; j++) {
    const jNext = (j + 1) % N;
    indices.push(0, ringStart(0) + j, ringStart(0) + jNext);
  }

  // 2. Paredes Laterais Facetadas (Normais apontando para fora)
  for (let i = 0; i < M; i++) {
    const r0 = ringStart(i);
    const r1 = ringStart(i + 1);
    for (let j = 0; j < N; j++) {
      const jNext = (j + 1) % N;
      const a = r0 + j;
      const b = r1 + j;
      const c = r0 + jNext;
      const d = r1 + jNext;

      indices.push(a, b, c);
      indices.push(c, b, d);
    }
  }

  // 3. Coroa Superior Fechando no Ápice (Sem buracos!)
  const topRing = ringStart(M);
  for (let j = 0; j < N; j++) {
    const jNext = (j + 1) % N;
    indices.push(apexIndex, topRing + jNext, topRing + j);
  }

  const indexedGeo = new THREE.BufferGeometry();
  indexedGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  indexedGeo.setIndex(indices);

  // Converte para NonIndexed para exibir facetas cristalinas nítidas preservando vértices idênticos no STL!
  const crystalGeo = indexedGeo.toNonIndexed();
  crystalGeo.computeVertexNormals();
  indexedGeo.dispose();
  return crystalGeo;
}

export function createCrystalTokenExperience({ container, telemetry }) {
  container.innerHTML = `
    <div class="exp-hud" style="max-width:410px;">
      <span class="exp-step">Artefato Gerado · Token Único</span>
      <h2>Cristal de Memória #<span id="uiTokenCode">------</span></h2>
      <p>Esculpido matematicamente a partir do tempo, precisão, olhar e força registrados durante a sua sessão. Malha sólida 100% fechada pronta para impressão 3D.</p>

      <div id="uiTokenStats" style="font-family:monospace;font-size:12px;color:#cbd5e1;background:rgba(0,0,0,0.35);padding:12px;border-radius:8px;margin-bottom:14px;line-height:1.6;"></div>

      <div class="exp-actions">
        <button class="primary-btn" id="btnExportSTL">Baixar .STL (Imprimir 3D)</button>
        <button id="btnExportGLB">Baixar .GLB (Digital)</button>
        <button class="ghost-btn" id="btnRandomizeDNA" title="Testar variações de parâmetros">Simular Outra Sessão</button>
      </div>
    </div>
  `;

  const codeEl = container.querySelector('#uiTokenCode');
  const statsEl = container.querySelector('#uiTokenStats');

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x090b10);

  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
  camera.position.set(0, 1.8, 5.6);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.2;
  container.appendChild(renderer.domElement);

  // Iluminação de joalheria / galeria para destacar as facetas do cristal
  scene.add(new THREE.HemisphereLight(0xe2e8f0, 0x0f172a, 1.4));
  const keyLight = new THREE.DirectionalLight(0xffffff, 3.4);
  keyLight.position.set(4, 7, 5);
  scene.add(keyLight);

  const rimLight1 = new THREE.PointLight(0x38bdf8, 14, 15);
  rimLight1.position.set(-3.5, 2.5, -2.5);
  scene.add(rimLight1);

  const rimLight2 = new THREE.PointLight(0xfb7185, 10, 15);
  rimLight2.position.set(3.5, 0.8, -3.0);
  scene.add(rimLight2);

  // Base expositora no palco
  const plinth = new THREE.Mesh(
    new THREE.CylinderGeometry(1.35, 1.5, 0.18, 48),
    new THREE.MeshStandardMaterial({ color: 0x161b26, roughness: 0.35, metalness: 0.5 })
  );
  plinth.position.y = -0.09;
  scene.add(plinth);

  const crystalMat = new THREE.MeshPhysicalMaterial({
    color: 0x38bdf8,
    roughness: 0.14,
    metalness: 0.12,
    transmission: 0.55,
    thickness: 1.4,
    ior: 1.55,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    flatShading: true,
  });

  const crystalMesh = new THREE.Mesh(new THREE.BufferGeometry(), crystalMat);
  crystalMesh.name = 'SessionCrystalToken';
  scene.add(crystalMesh);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.target.set(0, 1.1, 0);

  let currentDNA = telemetry.computeCrystalDNA();

  function rebuildCrystal(dna) {
    currentDNA = dna;
    const oldGeo = crystalMesh.geometry;
    crystalMesh.geometry = buildWatertightCrystalGeometry(dna);
    oldGeo?.dispose();

    crystalMat.color.setHSL(dna.hue / 360, 0.72, 0.62);
    controls.target.set(0, dna.height * 0.45, 0);

    codeEl.textContent = dna.tokenCode;
    const heightMm = Math.round(dna.height * 24);
    statsEl.innerHTML = `
      Facetas Radiais: <strong>${dna.facets} lados</strong><br>
      Altura Física STL: <strong>${heightMm} mm</strong> (Base Plana)<br>
      Torção de Força: <strong>${Math.round((dna.twistRad * 180) / Math.PI)}°</strong><br>
      Ondas de Expressão: <strong>${dna.ribFrequency}x (${Math.round(dna.ribAmplitude * 100)}%)</strong><br>
      Tempo Ativo Total: <strong>${dna.totalActiveSec}s</strong>
    `;
  }

  rebuildCrystal(currentDNA);
  telemetry.onChange((dna) => rebuildCrystal(dna));

  // Botões de Download (.STL para Impressão 3D e .GLB Digital)
  container.querySelector('#btnExportSTL').addEventListener('click', () => {
    downloadPrintableSTL(crystalMesh, `cristal_${currentDNA.tokenCode}.stl`, 24);
  });

  container.querySelector('#btnExportGLB').addEventListener('click', () => {
    const savedRot = crystalMesh.rotation.y;
    crystalMesh.rotation.y = 0;
    downloadDigitalGLB(crystalMesh, `cristal_${currentDNA.tokenCode}.glb`);
    crystalMesh.rotation.y = savedRot;
  });

  // Botão útil para você visualizar na hora como diferentes perfis de usuários geram cristais diferentes!
  container.querySelector('#btnRandomizeDNA').addEventListener('click', () => {
    telemetry.stageTimeSec.hand = 10 + Math.random() * 60;
    telemetry.stageTimeSec.face = 10 + Math.random() * 50;
    telemetry.stageTimeSec.marionette = 15 + Math.random() * 90;
    telemetry.updateMetrics({
      pinchCount: Math.floor(Math.random() * 18),
      handSpatialEntropy: Math.random(),
      headYawRange: 0.2 + Math.random() * 0.9,
      headPitchRange: 0.2 + Math.random() * 0.8,
      expressionPeak: Math.random(),
      ruptureCount: 4,
      peakAggression: Math.random(),
      defensiveYanks: Math.floor(Math.random() * 10),
    });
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

  let running = false;
  const clock = new THREE.Clock();

  function loop() {
    if (!running) return;
    requestAnimationFrame(loop);
    const dt = clock.getDelta();
    crystalMesh.rotation.y += dt * 0.38;
    controls.update();
    renderer.render(scene, camera);
  }

  return {
    resume() {
      rebuildCrystal(telemetry.computeCrystalDNA());
      if (!running) {
        running = true;
        resize();
        clock.getDelta();
        loop();
      }
    },
    pause() {
      running = false;
    },
  };
}