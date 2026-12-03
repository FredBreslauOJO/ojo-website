import { telemetry } from '../core/telemetry.js';
import { cameraManager } from '../core/cameraManager.js';
import { eventBus } from '../core/eventBus.js';
import { opticalEngine, OPTICAL_CONFIG } from '../core/opticalPostFX.js';
import { initUI } from '../ui/uiController.js';

import { createHeroExperience } from '../experiences/hero.js';
import { createConceptExperience } from '../experiences/conceptSection.js';
import { createHandExperience } from '../experiences/handGame.js';
import { createFaceExperience } from '../experiences/faceAvatar.js';
import { createMarionetteExperience } from '../experiences/marionette.js';
import { createArchiveExperience } from '../experiences/archiveSection.js';
import { createCrystalTokenExperience } from '../experiences/crystalToken.js';
import { createFooterExperience } from '../experiences/footerSection.js';

const STAGE_REGISTRY = [
  { index: 0, id: 'hero',       domId: 'sec-hero',       factory: createHeroExperience },
  { index: 1, id: 'concept',    domId: 'sec-concept',    factory: createConceptExperience },
  { index: 2, id: 'hand',       domId: 'sec-hand',       factory: createHandExperience },
  { index: 3, id: 'face',       domId: 'sec-face',       factory: createFaceExperience },
  { index: 4, id: 'marionette', domId: 'sec-marionette', factory: createMarionetteExperience },
  { index: 5, id: 'archive',    domId: 'sec-archive',    factory: createArchiveExperience },
  { index: 6, id: 'token',      domId: 'sec-token',      factory: createCrystalTokenExperience },
  { index: 7, id: 'footer',     domId: 'sec-footer',     factory: createFooterExperience },
];

// Inicializa o Compositor Óptico Mestre WebGL2
opticalEngine.init(document.getElementById('ojo-webgl-canvas'));

// Monta a UI totalmente isolada
initUI({ stages: STAGE_REGISTRY, eventBus, telemetry, cameraManager });

cameraManager.bindDOM({
  videoEl: document.getElementById('sharedWebcam'),
  overlayEl: document.getElementById('sharedOverlay'),
  previewBox: document.getElementById('sharedCamBox'),
  selectEl: document.getElementById('uiCameraSelect'),
  ownerBadge: document.getElementById('camOwnerBadge'),
});

const instances = new Map();
let activeStage = STAGE_REGISTRY[0];

// Transição dedicada entre cenas (bloqueia apenas acionamentos duplicados enquanto em curso)
function navigateToIndex(rawIndex) {
  const clampedIdx = Math.max(0, Math.min(STAGE_REGISTRY.length - 1, rawIndex));
  const nextStage = STAGE_REGISTRY[clampedIdx];

  if (!nextStage || nextStage.id === activeStage.id) return;
  if (opticalEngine.isTransitioning) return;

  const prevStage = activeStage;
  const prevEl = document.getElementById(prevStage.domId);
  const nextEl = document.getElementById(nextStage.domId);
  const nextInst = instances.get(nextStage.id);
  const prevInst = instances.get(prevStage.id);
  const direction = nextStage.index > prevStage.index ? 1 : -1;

  // Acorda a cena de destino imediatamente para renderizar em tempo real durante o crossfade
  nextEl?.classList.add('is-transition-target', 'is-running');
  nextInst?.resume?.();

  // Notifica a UI para iniciar a animação sincronizada no eixo Z e atualizar o navegador curvo
  eventBus.emit('transition:start', {
    from: prevStage,
    to: nextStage,
    direction,
    durationMs: OPTICAL_CONFIG.fallbackFadeOnly ? 360 : OPTICAL_CONFIG.durationMs,
    fallback: OPTICAL_CONFIG.fallbackFadeOnly,
  });

  opticalEngine.transitionTo(
    nextStage.id,
    direction,
    () => {
      // No ápice do Snap, transfere o estado ativo do DOM
      prevEl?.classList.remove('is-active');
      nextEl?.classList.remove('is-transition-target');
      nextEl?.classList.add('is-active');
      activeStage = nextStage;
      eventBus.emit('stage:active', nextStage);
    },
    () => {
      // Ao estabilizar o Release, pausa a cena anterior para zerar consumo ocioso
      prevEl?.classList.remove('is-running');
      prevInst?.pause?.();
      eventBus.emit('transition:end', { active: nextStage });
    }
  );
}

eventBus.on('ui:navigate', ({ index }) => navigateToIndex(index));
eventBus.on('ui:testTransition', () => {
  const nextIdx = (activeStage.index + 1) % STAGE_REGISTRY.length;
  navigateToIndex(nextIdx);
});

// Monta todas as cenas isoladas
STAGE_REGISTRY.forEach((stage, idx) => {
  const container = document.getElementById(stage.domId);
  try {
    const inst = stage.factory({
      container,
      telemetry,
      cameraManager,
      eventBus,
      onComplete: () => {
        eventBus.emit('stage:completed', { index: idx, id: stage.id });
        navigateToIndex(idx + 1);
      },
    });
    instances.set(stage.id, inst);
  } catch (err) {
    console.error(`Erro ao montar [${stage.id}]:`, err);
  }
});

// Ativa inicialmente apenas o capítulo 01 (Hero)
const heroEl = document.getElementById(STAGE_REGISTRY[0].domId);
heroEl?.classList.add('is-active', 'is-running');
instances.get('hero')?.resume?.();
eventBus.emit('stage:active', activeStage);

// Scroll convencional NÃO muda capítulos — reservado para interações internas da cena ativa
window.addEventListener(
  'wheel',
  (e) => {
    if (e.target.closest('.ojo-drawer')) return;
    eventBus.emit('stage:wheel', {
      stageId: activeStage.id,
      index: activeStage.index,
      deltaX: e.deltaX,
      deltaY: e.deltaY,
    });
  },
  { passive: true }
);

let lastTick = performance.now();
function tickTime() {
  const now = performance.now();
  const dt = Math.min((now - lastTick) / 1000, 0.1);
  lastTick = now;
  if (activeStage) telemetry.addStageTime(activeStage.id, dt);
  requestAnimationFrame(tickTime);
}
tickTime();