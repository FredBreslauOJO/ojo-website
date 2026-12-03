import * as THREE from 'three';
import { UI_FOOTER_CONFIG } from '../ui/uiConfig.js';
import { i18n } from '../i18n/index.js';

export function createFooterExperience({ container, telemetry, eventBus, router }) {
  const uiLayer = document.createElement('div');
  uiLayer.className = 'ojo-footer-wrap';
  container.appendChild(uiLayer);

  function renderFooterHTML() {
    const columnsHtml = UI_FOOTER_CONFIG.columns
      .map((col) => {
        const listHtml = (col.links || [])
          .map((lnk) => {
            if (typeof lnk.navIndex === 'number') {
              return `<li><button type="button" class="ojo-ft-link" data-nav="${lnk.navIndex}">${lnk.label}</button></li>`;
            }
            if (lnk.route) {
              const label = lnk.i18nKey ? i18n.t(lnk.i18nKey) : lnk.label;
              return `<li><button type="button" class="ojo-ft-link" data-route="${lnk.route}">${label} →</button></li>`;
            }
            return `<li><a class="ojo-ft-link" href="${lnk.href}" target="_blank" rel="noopener">${lnk.label}</a></li>`;
          })
          .concat((col.items || []).map((txt) => `<li class="ojo-ft-item">${txt}</li>`))
          .join('');

        return `
          <div class="ojo-ft-col">
            <span class="ojo-ft-col-title">${col.title}</span>
            <ul class="ojo-ft-list">${listHtml}</ul>
          </div>
        `;
      })
      .join('');

    const dna = telemetry.computeCrystalDNA();

    uiLayer.innerHTML = `
      <div class="ojo-ft-top">
        <div class="ojo-ft-cta-block">
          <span class="ojo-ft-kicker">— ${i18n.t('contact.eyebrow')}</span>
          <h2 class="ojo-ft-headline">${UI_FOOTER_CONFIG.headline}</h2>
          <a href="mailto:${UI_FOOTER_CONFIG.email}" class="ojo-ft-mail">
            <span class="ojo-circle-icon">↗</span>
            <span>${UI_FOOTER_CONFIG.email}</span>
          </a>
        </div>

        <div class="ojo-ft-session-badge">
          <span class="ojo-ft-col-title">SESSION SIGNATURE</span>
          <div class="ojo-ft-hash" id="ftTokenHash">#${dna.tokenCode}</div>
          <div class="ojo-ft-meta" id="ftSessionMeta">${dna.totalActiveSec}S RECORDED · ${dna.facets} FACETS</div>
          <button type="button" class="ojo-pill-btn" id="ftBackToToken">← VIEW CRYSTAL (07)</button>
        </div>
      </div>

      <div class="ojo-ft-grid">
        ${columnsHtml}
      </div>

      <div class="ojo-ft-bottom">
        <span>${UI_FOOTER_CONFIG.copyright}</span>
        <span>${i18n.t('contact.locationValue')}</span>
        <button type="button" class="ojo-circle-cta ojo-circle-cta--sm" id="ftBackToTop">
          <span class="ojo-cta-label">${i18n.t('nav.home')}</span>
          <span class="ojo-circle-icon">↑</span>
        </button>
      </div>
    `;

    uiLayer.querySelectorAll('[data-nav]').forEach((btn) => {
      btn.addEventListener('click', () => {
        eventBus.emit('ui:navigate', { index: Number(btn.dataset.nav) });
      });
    });

    uiLayer.querySelectorAll('[data-route]').forEach((btn) => {
      btn.addEventListener('click', () => {
        router?.navigate(btn.dataset.route);
      });
    });

    uiLayer.querySelector('#ftBackToToken')?.addEventListener('click', () => {
      eventBus.emit('ui:navigate', { index: 6 });
    });

    uiLayer.querySelector('#ftBackToTop')?.addEventListener('click', () => {
      router?.navigate('/');
    });
  }

  renderFooterHTML();
  i18n.onChange(renderFooterHTML);

  function refreshSessionSummary() {
    const hashEl = uiLayer.querySelector('#ftTokenHash');
    const metaEl = uiLayer.querySelector('#ftSessionMeta');
    if (!hashEl || !metaEl) return;
    const dna = telemetry.computeCrystalDNA();
    hashEl.textContent = `#${dna.tokenCode}`;
    metaEl.textContent = `${dna.totalActiveSec}S RECORDED · ${dna.facets} FACETS`;
  }
  telemetry.onChange(refreshSessionSummary);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0a0b0e);

  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
  camera.position.set(0, 1.8, 7.5);
  camera.lookAt(0, -0.4, 0);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;z-index:1;';
  container.appendChild(renderer.domElement);

  const planeGeo = new THREE.PlaneGeometry(24, 12, 44, 22);
  planeGeo.rotateX(-Math.PI / 2);
  const basePos = planeGeo.attributes.position.clone();

  const horizonMesh = new THREE.Mesh(
    planeGeo,
    new THREE.MeshBasicMaterial({
      color: 0xe5a970,
      wireframe: true,
      transparent: true,
      opacity: 0.09,
    })
  );
  horizonMesh.position.y = -1.35;
  scene.add(horizonMesh);

  const ptr = { x: 0, y: 0 };
  container.addEventListener('pointermove', (e) => {
    const r = container.getBoundingClientRect();
    ptr.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    ptr.y = -((e.clientY - r.top) / r.height) * 2 + 1;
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
    const t = clock.getElapsedTime();

    const pos = planeGeo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const bx = basePos.getX(i);
      const bz = basePos.getZ(i);
      const wave = Math.sin(bx * 0.45 + t * 0.55) * Math.cos(bz * 0.55 + t * 0.35) * 0.28;
      pos.setY(i, wave);
    }
    pos.needsUpdate = true;

    camera.position.x += (ptr.x * 0.45 - camera.position.x) * 0.04;
    camera.lookAt(0, -0.4, 0);
    renderer.render(scene, camera);
  }

  return {
    resume() {
      refreshSessionSummary();
      if (!running) {
        running = true;
        resize();
        loop();
      }
    },
    pause() {
      running = false;
    },
  };
}