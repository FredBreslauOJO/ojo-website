/**
 * Gerenciador Isolado da Experiência HYPERBODY (/experience)
 * Implementa Prioridade 1 (Scene 01 + sceneReady) e Prioridade 2 (Fila progressiva das Cenas 02-08)
 */
const STAGE_MANIFEST = [
  {
    index: 0,
    id: 'hero',
    domId: 'sec-hero',
    load: () => import('../experiences/hero.js').then((m) => ({
      factory: m.createHeroExperience,
      preload: m.preloadHeroAssets,
    })),
  },
  {
    index: 1,
    id: 'concept',
    domId: 'sec-concept',
    load: () => import('../experiences/conceptSection.js').then((m) => ({ factory: m.createConceptExperience })),
  },
  {
    index: 2,
    id: 'hand',
    domId: 'sec-hand',
    load: () => import('../experiences/handGame.js').then((m) => ({ factory: m.createHandExperience })),
  },
  {
    index: 3,
    id: 'face',
    domId: 'sec-face',
    load: () => import('../experiences/faceAvatar.js').then((m) => ({ factory: m.createFaceExperience })),
  },
  {
    index: 4,
    id: 'marionette',
    domId: 'sec-marionette',
    load: () => import('../experiences/marionette.js').then((m) => ({ factory: m.createMarionetteExperience })),
  },
  {
    index: 5,
    id: 'archive',
    domId: 'sec-archive',
    load: () => import('../experiences/archiveSection.js').then((m) => ({ factory: m.createArchiveExperience })),
  },
  {
    index: 6,
    id: 'token',
    domId: 'sec-token',
    load: () => import('../experiences/crystalToken.js').then((m) => ({ factory: m.createCrystalTokenExperience })),
  },
  {
    index: 7,
    id: 'footer',
    domId: 'sec-footer',
    load: () => import('../experiences/footerSection.js').then((m) => ({ factory: m.createFooterExperience })),
  },
];

class HyperbodyExperienceManager {
  constructor({ router, i18n, eventBus }) {
    this.router = router;
    this.i18n = i18n;
    this.eventBus = eventBus;

    this.opticalEngine = null;
    this.OPTICAL_CONFIG = null;
    this.telemetry = null;
    this.cameraManager = null;

    this.instances = new Map();
    this.stageLoadPromises = new Map();
    this.activeStage = STAGE_MANIFEST[0];

    this.scene01Ready = false;
    this.scene01Promise = null;
    this.uiMounted = false;
    this.isActive = false;
    this.priority2Started = false;
    this.eventsBound = false;
  }

  isScene01Ready() {
    return this.scene01Ready;
  }

  /**
   * PRIORIDADE 1: Carrega motor óptico, UI de HYPERBODY e recursos indispensáveis da Scene 01
   */
  async prepareScene01({ forceRetry = false } = {}) {
    if (this.scene01Ready) return true;
    if (this.scene01Promise && !forceRetry) return this.scene01Promise;

    this.scene01Promise = (async () => {
      const [postFxMod, telemetryMod, camMod, uiMod, heroBundle] = await Promise.all([
        import('../core/opticalPostFX.js'),
        import('../core/telemetry.js'),
        import('../core/cameraManager.js'),
        import('../ui/uiController.js'),
        STAGE_MANIFEST[0].load(),
      ]);

      if (!postFxMod.checkWebGLSupport()) {
        throw new Error('WEBGL_UNSUPPORTED');
      }

      this.opticalEngine = postFxMod.opticalEngine;
      this.OPTICAL_CONFIG = postFxMod.OPTICAL_CONFIG;
      this.telemetry = telemetryMod.telemetry;
      this.cameraManager = camMod.cameraManager;

      // Pré-carrega texturas e materiais indispensáveis da Scene 01 antes de declarar pronta
      if (heroBundle.preload) {
        await heroBundle.preload();
      }

      const canvasEl = document.getElementById('ojo-webgl-canvas');
      if (!this.opticalEngine.masterRenderer) {
        this.opticalEngine.init(canvasEl, { startPaused: true });
      }

      if (!this.uiMounted) {
        uiMod.initUI({
          stages: STAGE_MANIFEST,
          eventBus: this.eventBus,
          telemetry: this.telemetry,
          cameraManager: this.cameraManager,
          router: this.router,
          i18n: this.i18n,
        });

        this.cameraManager.bindDOM({
          videoEl: document.getElementById('sharedWebcam'),
          overlayEl: document.getElementById('sharedOverlay'),
          previewBox: document.getElementById('sharedCamBox'),
          selectEl: document.getElementById('uiCameraSelect'),
          ownerBadge: document.getElementById('camOwnerBadge'),
        });

        this.bindExperienceEvents();
        this.uiMounted = true;
      }

      // Monta a Scene 01 e compila shaders em 1 frame offscreen (sem rodar loop em background)
      await this.ensureStageMounted(0, heroBundle);
      this.opticalEngine.warmupStage('hero');

      this.scene01Ready = true;
      return true;
    })();

    try {
      return await this.scene01Promise;
    } catch (err) {
      this.scene01Promise = null;
      throw err;
    }
  }

  async ensureStageMounted(index, preloadedBundle = null) {
    const meta = STAGE_MANIFEST[index];
    if (!meta) return null;
    if (this.instances.has(meta.id)) return this.instances.get(meta.id);
    if (this.stageLoadPromises.has(meta.id)) return this.stageLoadPromises.get(meta.id);

    const p = (async () => {
      const bundle = preloadedBundle || (await meta.load());
      const container = document.getElementById(meta.domId);
      const inst = bundle.factory({
        container,
        telemetry: this.telemetry,
        cameraManager: this.cameraManager,
        eventBus: this.eventBus,
        router: this.router,
        i18n: this.i18n,
        onComplete: () => {
          this.eventBus.emit('stage:completed', { index: meta.index, id: meta.id });
          this.navigateToIndex(meta.index + 1);
        },
      });
      this.instances.set(meta.id, inst);
      return inst;
    })();

    this.stageLoadPromises.set(meta.id, p);
    return p;
  }

  /**
   * PRIORIDADE 2: Carrega progressivamente as cenas 02..08 respeitando memória e rede do dispositivo
   */
  schedulePriority2Queue() {
    if (this.priority2Started) return;

    const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
    const lowMemory = typeof navigator.deviceMemory === 'number' && navigator.deviceMemory < 4;
    if (conn?.saveData || lowMemory) {
      // Dispositivos restritos carregam cenas 02..08 estritamente sob demanda ao navegar
      return;
    }

    this.priority2Started = true;
    let cursor = 1;

    const loadNextIdle = () => {
      if (cursor >= STAGE_MANIFEST.length) return;
      const idxToLoad = cursor++;

      const task = async () => {
        try {
          await this.ensureStageMounted(idxToLoad);
        } catch (err) {
          console.warn(`[OJO Priority 2] Adiando cena ${idxToLoad}:`, err);
        }
        setTimeout(() => {
          if ('requestIdleCallback' in window) {
            window.requestIdleCallback(loadNextIdle, { timeout: 2200 });
          } else {
            loadNextIdle();
          }
        }, 420);
      };

      task();
    };

    if ('requestIdleCallback' in window) {
      window.requestIdleCallback(loadNextIdle, { timeout: 2000 });
    } else {
      setTimeout(loadNextIdle, 800);
    }
  }

  bindExperienceEvents() {
    if (this.eventsBound) return;
    this.eventsBound = true;

    this.eventBus.on('ui:navigate', ({ index }) => this.navigateToIndex(index));
    this.eventBus.on('ui:testTransition', () => {
      const nextIdx = (this.activeStage.index + 1) % STAGE_MANIFEST.length;
      this.navigateToIndex(nextIdx);
    });

    // Conecta os botões "VISIT THE CASE" de HYPERBODY diretamente à rota institucional /work/[slug]
    this.eventBus.on('case:open', ({ caseData }) => {
      if (caseData?.slug) {
        this.router.navigate(`/work/${caseData.slug}`);
      }
    });

    window.addEventListener(
      'wheel',
      (e) => {
        if (!this.isActive) return;
        if (e.target.closest('.ojo-drawer') || e.target.closest('#ojoDebugModal')) return;
        this.eventBus.emit('stage:wheel', {
          stageId: this.activeStage.id,
          index: this.activeStage.index,
          deltaX: e.deltaX,
          deltaY: e.deltaY,
        });
      },
      { passive: true }
    );

    let lastTick = performance.now();
    const tickTelemetry = () => {
      const now = performance.now();
      const dt = Math.min((now - lastTick) / 1000, 0.1);
      lastTick = now;
      if (this.isActive && this.activeStage && this.telemetry) {
        this.telemetry.addStageTime(this.activeStage.id, dt);
      }
      requestAnimationFrame(tickTelemetry);
    };
    tickTelemetry();
  }

  async navigateToIndex(rawIndex) {
    if (!this.isActive || !this.opticalEngine) return;
    const clampedIdx = Math.max(0, Math.min(STAGE_MANIFEST.length - 1, rawIndex));
    const nextStage = STAGE_MANIFEST[clampedIdx];

    if (!nextStage || nextStage.id === this.activeStage.id) return;
    if (this.opticalEngine.isTransitioning) return;

    // Garante carregamento sob demanda caso a cena ainda não tenha sido baixada pela fila Prioridade 2
    const nextInst = await this.ensureStageMounted(clampedIdx);
    const prevStage = this.activeStage;
    const prevInst = this.instances.get(prevStage.id);

    const prevEl = document.getElementById(prevStage.domId);
    const nextEl = document.getElementById(nextStage.domId);
    const direction = nextStage.index > prevStage.index ? 1 : -1;

    nextEl?.classList.add('is-transition-target', 'is-running');
    nextInst?.resume?.();

    this.eventBus.emit('transition:start', {
      from: prevStage,
      to: nextStage,
      direction,
      durationMs: this.OPTICAL_CONFIG.fallbackFadeOnly ? 360 : this.OPTICAL_CONFIG.durationMs,
      fallback: this.OPTICAL_CONFIG.fallbackFadeOnly,
    });

    this.opticalEngine.transitionTo(
      nextStage.id,
      direction,
      () => {
        prevEl?.classList.remove('is-active');
        nextEl?.classList.remove('is-transition-target');
        nextEl?.classList.add('is-active');
        this.activeStage = nextStage;
        this.eventBus.emit('stage:active', nextStage);
      },
      () => {
        prevEl?.classList.remove('is-running');
        prevInst?.pause?.();
        this.eventBus.emit('transition:end', { active: nextStage });
      }
    );
  }

  async activate() {
    await this.prepareScene01();
    this.isActive = true;

    const currentEl = document.getElementById(this.activeStage.domId);
    currentEl?.classList.add('is-active', 'is-running');

    const activeInst = await this.ensureStageMounted(this.activeStage.index);
    this.opticalEngine.onResize();
    this.opticalEngine.setActive(true);
    activeInst?.resume?.();

    this.eventBus.emit('stage:active', this.activeStage);
    this.schedulePriority2Queue();
  }

  suspend() {
    if (!this.isActive) return;
    this.isActive = false;

    const currentEl = document.getElementById(this.activeStage.domId);
    currentEl?.classList.remove('is-running');

    const activeInst = this.instances.get(this.activeStage.id);
    activeInst?.pause?.();
    this.cameraManager?.hidePreview();
    this.opticalEngine?.setActive(false);
  }
}

let singleton = null;
export function getOrCreateExperienceManager(deps) {
  if (!singleton) singleton = new HyperbodyExperienceManager(deps);
  return singleton;
}