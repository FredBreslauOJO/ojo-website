import { syncMasterGridVars, isMobileExperienceBypass } from './design-system/tokens.js';
import { createGlobalHeader, createExperienceLoadingScreen } from './design-system/components.js';
import { i18n } from './i18n/index.js';
import { router } from './core/router.js';
import { eventBus } from './core/eventBus.js';
import { initUIAudio, playTransitionSound } from './ui/uiAudio.js';
import { captureElementToTexture } from './core/domSnapshot.js';
import { renderWelcomeIndex } from './pages/indexWelcome.js';
import {
  renderAboutPage,
  renderContactPage,
} from './pages/institutionalPages.js';
// [integração] /work e /work/[slug] vêm do Supabase (geridos no admin.html)
import { renderWorkPage } from './pages/workRoulette.js';
import { renderCaseDetailPage } from './pages/caseDetailSupabase.js';

syncMasterGridVars();
window.addEventListener('resize', syncMasterGridVars);

// Inicializa áudio desde o boot para sonorizar tanto trocas de página quanto capítulos 3D
initUIAudio({ eventBus });

const headerSlot = document.getElementById('global-header-slot');
const viewSlot = document.getElementById('institutional-view');
const experienceLayer = document.getElementById('experience-layer');

const globalHeader = createGlobalHeader({ router, i18n });
headerSlot.appendChild(globalHeader);

let expManagerPromise = null;
function getExperienceManager() {
  if (!expManagerPromise) {
    expManagerPromise = import('./experience/experienceManager.js').then((m) =>
      m.getOrCreateExperienceManager({ router, i18n, eventBus })
    );
  }
  return expManagerPromise;
}

let opticalModsPromise = null;
function getOpticalModules() {
  if (!opticalModsPromise) {
    opticalModsPromise = Promise.all([import('./core/opticalPostFX.js'), import('gsap')]).then(
      ([postFx, gsapMod]) => {
        if (postFx.checkWebGLSupport() && !postFx.opticalEngine.masterRenderer) {
          postFx.opticalEngine.init(document.getElementById('ojo-webgl-canvas'), { startPaused: true });
        }
        return {
          opticalEngine: postFx.opticalEngine,
          OPTICAL_CONFIG: postFx.OPTICAL_CONFIG,
          checkWebGLSupport: postFx.checkWebGLSupport,
          gsap: gsapMod.gsap,
        };
      }
    );
  }
  return opticalModsPromise;
}

const loadingScreen = createExperienceLoadingScreen({
  i18n,
  onRetry: () => handleRoute(router.current, { isInitial: false, forceRetry: true }),
  onNavigateInstitutional: (path) => router.navigate(path),
});
document.body.appendChild(loadingScreen.el);

let currentViewCleanup = null;
let scene01PreloadState = 'idle';
let routeTransitionLock = false;

function unmountInstitutionalView() {
  if (currentViewCleanup) {
    currentViewCleanup();
    currentViewCleanup = null;
  }
  viewSlot.innerHTML = '';
}

function mountInstitutionalRouteDOM(route) {
  unmountInstitutionalView();
  window.scrollTo({ top: 0, behavior: 'auto' });

  if (route.name === 'index') {
    document.title = 'OJO STUDIO';
    currentViewCleanup = renderWelcomeIndex({
      container: viewSlot,
      router,
      i18n,
      eventBus,
      getPreloadState: () => scene01PreloadState,
      onVideoSettled: () => schedulePriority1Scene01Warmup(),
    });
  } else if (route.name === 'about') {
    document.title = `OJO STUDIO · ${i18n.t('nav.about').toUpperCase()}`;
    currentViewCleanup = renderAboutPage({ container: viewSlot, router, i18n });
  } else if (route.name === 'work') {
    document.title = `OJO STUDIO · ${i18n.t('nav.work').toUpperCase()}`;
    currentViewCleanup = renderWorkPage({ container: viewSlot, router, i18n });
  } else if (route.name === 'case-detail') {
    document.title = `OJO STUDIO · ${route.params.slug.toUpperCase()}`;
    currentViewCleanup = renderCaseDetailPage({
      container: viewSlot,
      slug: route.params.slug,
      router,
      i18n,
    });
  } else if (route.name === 'contact') {
    document.title = `OJO STUDIO · ${i18n.t('nav.contact').toUpperCase()}`;
    currentViewCleanup = renderContactPage({ container: viewSlot, router, i18n });
  }

  i18n.translateDOM(viewSlot);
}

function getInstitutionalZTargets() {
  return Array.from(
    viewSlot.querySelectorAll(
      '.ojo-welcome__content > *, .inst-back-row, .inst-hero > *, .inst-grid-2col, .inst-clients-section, .inst-bottom-ctas, .inst-cases-grid, .inst-case-stage, .pf-reel__col, .pf-case__gallery' // [integração] + .pf-reel__col, .pf-case__gallery
    )
  );
}

/**
 * Prioridade 1: Aquece o compositor óptico e a Scene 01 em segundo plano após o Index abrir
 */
function schedulePriority1Scene01Warmup() {
  if (isMobileExperienceBypass()) return;
  if (scene01PreloadState !== 'idle') return;

  const conn = navigator.connection || navigator.mozConnection || navigator.webkitConnection;
  if (conn?.saveData) return;

  scene01PreloadState = 'warming';
  eventBus.emit('preload:scene01-status', { status: 'warming' });

  const runWarmup = async () => {
    try {
      await getOpticalModules();
      if (router.current.name !== 'index' && router.current.name !== 'experience') {
        scene01PreloadState = 'idle';
        return;
      }
      const manager = await getExperienceManager();
      await manager.prepareScene01();
      scene01PreloadState = 'ready';
      eventBus.emit('preload:scene01-status', { status: 'ready' });
      manager.schedulePriority2Queue();
    } catch (err) {
      scene01PreloadState = 'failed';
      eventBus.emit('preload:scene01-status', { status: 'failed', error: err });
    }
  };

  if ('requestIdleCallback' in window) {
    window.requestIdleCallback(() => runWarmup(), { timeout: 1400 });
  } else {
    setTimeout(runWarmup, 700);
  }
}

/**
 * Executa a transição cinematográfica Warp & Release entre qualquer par de rotas
 */
async function handleRoute(route, { isInitial = false, forceRetry = false } = {}) {
  const goingToExp = route.name === 'experience';
  const wasInExp = document.body.classList.contains('is-experience-route');

  // 1. PRIMEIRA ABERTURA DO SITE (Sem transição anterior)
  if (isInitial) {
    if (goingToExp) {
      document.title = 'OJO STUDIO · HYPERBODY';
      document.body.classList.remove('is-institutional-route');
      document.body.classList.add('is-experience-route');
      experienceLayer.setAttribute('aria-hidden', 'false');
      try {
        const manager = await getExperienceManager();
        if (!manager.isScene01Ready() || forceRetry) {
          loadingScreen.showLoading();
          await manager.prepareScene01({ forceRetry });
        }
        await manager.activate();
        loadingScreen.hide();
      } catch (err) {
        console.error('[OJO App] Falha ao iniciar HYPERBODY:', err);
        loadingScreen.showError();
      }
    } else {
      document.body.classList.remove('is-experience-route');
      document.body.classList.add('is-institutional-route');
      experienceLayer.setAttribute('aria-hidden', 'true');
      mountInstitutionalRouteDOM(route);
    }
    return;
  }

  if (routeTransitionLock) return;
  routeTransitionLock = true;

  try {
    const opt = await getOpticalModules();
    const { opticalEngine, OPTICAL_CONFIG, checkWebGLSupport, gsap } = opt;

    if (!checkWebGLSupport() || !opticalEngine.masterRenderer) {
      // Fallback caso o dispositivo não suporte WebGL
      if (goingToExp) {
        loadingScreen.showError();
      } else {
        document.body.classList.remove('is-experience-route');
        document.body.classList.add('is-institutional-route');
        mountInstitutionalRouteDOM(route);
      }
      routeTransitionLock = false;
      return;
    }

    const fallback = OPTICAL_CONFIG.fallbackFadeOnly;
    const durSec = fallback ? 0.36 : Math.max(0.28, OPTICAL_CONFIG.durationMs / 1000);
    const zDist = fallback ? 0 : OPTICAL_CONFIG.textDepthZ;
    const tSwap = durSec * 0.39;
    const entryDur = durSec * 0.78;

    // =========================================================================
    // CASO A: INTRO / PÁGINA INSTITUCIONAL  --->  HYPERBODY (/experience)
    // =========================================================================
    if (!wasInExp && goingToExp) {
      document.title = 'OJO STUDIO · HYPERBODY';
      const manager = await getExperienceManager();

      // Se Scene 01 ainda estiver carregando, exibe o loader elegante antes de disparar o Warp
      if (!manager.isScene01Ready() || forceRetry) {
        loadingScreen.showLoading();
        try {
          await manager.prepareScene01({ forceRetry });
        } catch (err) {
          console.error('[OJO App] Falha ao preparar Scene 01:', err);
          loadingScreen.showError();
          routeTransitionLock = false;
          return;
        }
        if (router.current.name !== 'experience') {
          loadingScreen.hide();
          routeTransitionLock = false;
          return;
        }
        loadingScreen.hide();
      }

      // Captura textura da Intro atual e inicia saída dos textos no eixo +Z
      const fromTex = captureElementToTexture(viewSlot);
      const outTargets = getInstitutionalZTargets();

      playTransitionSound();
      document.body.classList.add('is-route-transitioning');
      opticalEngine.onResize();
      opticalEngine.setActive(true);

      // Acorda a cena ativa de HYPERBODY em background para renderizar ao vivo durante o crossfade
      await manager.activate();

      // Prepara os textos de HYPERBODY para entrarem de -Z após o ápice
      const expTextItems = Array.from(document.querySelectorAll('#ui-root .ojo-z-item'));
      const expCaseCard = document.getElementById('ojoCaseCard');
      const expFooterWrap = document.querySelector('#sec-footer .ojo-footer-wrap');

      gsap.to(outTargets, {
        z: zDist * 0.74,
        opacity: 0,
        filter: fallback ? 'blur(0px)' : 'blur(3.5px)',
        duration: tSwap,
        stagger: 0.015,
        ease: 'power2.in',
      });

      opticalEngine.transitionTextureToStage(
        fromTex,
        manager.activeStage.id,
        1,
        () => {
          // Ápice do Snap: alterna de vez para o modo experiência e dispara entrada -Z -> 0
          document.body.classList.remove('is-institutional-route');
          document.body.classList.add('is-experience-route');
          experienceLayer.setAttribute('aria-hidden', 'false');
          unmountInstitutionalView();

          const isFooter = document.getElementById('ojoUiShell')?.classList.contains('is-footer-view');
          if (!isFooter) {
            gsap.set(expTextItems, { z: -zDist, opacity: 0, filter: fallback ? 'blur(0px)' : 'blur(4.5px)' });
            if (expCaseCard) gsap.set(expCaseCard, { z: -zDist * 0.85, opacity: 0 });

            gsap.to(expTextItems, {
              z: 0,
              opacity: 1,
              filter: 'blur(0px)',
              duration: entryDur,
              stagger: 0.024,
              ease: 'expo.out',
              clearProps: 'filter',
            });
            if (expCaseCard) {
              gsap.to(expCaseCard, { z: 0, opacity: 1, duration: entryDur, ease: 'expo.out' });
            }
          } else if (expFooterWrap) {
            gsap.set(expFooterWrap, { z: -zDist * 0.85, opacity: 0, filter: fallback ? 'blur(0px)' : 'blur(4px)' });
            gsap.to(expFooterWrap, {
              z: 0,
              opacity: 1,
              filter: 'blur(0px)',
              duration: entryDur,
              ease: 'expo.out',
              clearProps: 'filter',
            });
          }
        },
        () => {
          fromTex.dispose();
          document.body.classList.remove('is-route-transitioning');
          routeTransitionLock = false;
        }
      );
      return;
    }

    // =========================================================================
    // CASO B: HYPERBODY (/experience)  --->  INTRO / PÁGINA INSTITUCIONAL
    // =========================================================================
    if (wasInExp && !goingToExp) {
      const manager = await getExperienceManager();
      const fromStageId = manager.activeStage.id;

      // Monta a nova página institucional invisível para fotografar sua textura e animar Z
      mountInstitutionalRouteDOM(route);
      const inTargets = getInstitutionalZTargets();
      gsap.set(inTargets, { opacity: 1, z: 0, clearProps: 'filter' });
      const toTex = captureElementToTexture(viewSlot);
      gsap.set(inTargets, { z: -zDist, opacity: 0, filter: fallback ? 'blur(0px)' : 'blur(4.5px)' });

      const expTextItems = Array.from(document.querySelectorAll('#ui-root .ojo-z-item'));
      const expCaseCard = document.getElementById('ojoCaseCard');
      const expFooterWrap = document.querySelector('#sec-footer .ojo-footer-wrap');

      playTransitionSound();
      document.body.classList.add('is-route-transitioning');

      gsap.to(expTextItems, {
        z: zDist * 0.76,
        opacity: 0,
        filter: fallback ? 'blur(0px)' : 'blur(3.5px)',
        duration: tSwap,
        stagger: 0.015,
        ease: 'power2.in',
      });
      if (expCaseCard) {
        gsap.to(expCaseCard, { z: zDist * 0.62, opacity: 0, duration: tSwap, ease: 'power2.in' });
      }
      if (expFooterWrap) {
        gsap.to(expFooterWrap, { z: zDist * 0.65, opacity: 0, duration: tSwap, ease: 'power2.in' });
      }

      opticalEngine.transitionStageToTexture(
        fromStageId,
        toTex,
        -1,
        () => {
          // Ápice do Snap: revela a página institucional e traz seus textos de -Z para 0
          document.body.classList.remove('is-experience-route');
          document.body.classList.add('is-institutional-route');
          experienceLayer.setAttribute('aria-hidden', 'true');

          // Reseta estilos inline dos textos de HYPERBODY para a próxima visita
          gsap.set([expTextItems, expCaseCard, expFooterWrap].filter(Boolean), {
            clearProps: 'transform,opacity,filter',
          });

          gsap.to(inTargets, {
            z: 0,
            opacity: 1,
            filter: 'blur(0px)',
            duration: entryDur,
            stagger: 0.022,
            ease: 'expo.out',
            clearProps: 'filter',
          });
        },
        () => {
          toTex.dispose();
          manager.suspend();
          document.body.classList.remove('is-route-transitioning');
          routeTransitionLock = false;
        }
      );
      return;
    }

    // =========================================================================
    // CASO C: INTRO / INSTITUCIONAL  --->  OUTRA PÁGINA INSTITUCIONAL / INTRO
    // =========================================================================
    const fromTex = captureElementToTexture(viewSlot);
    const outTargets = getInstitutionalZTargets();
    const direction = route.name === 'index' ? -1 : 1;

    playTransitionSound();
    document.body.classList.add('is-route-transitioning');
    opticalEngine.onResize();
    opticalEngine.setActive(true);

    gsap.to(outTargets, {
      z: zDist * 0.72,
      opacity: 0,
      filter: fallback ? 'blur(0px)' : 'blur(3.5px)',
      duration: tSwap,
      stagger: 0.015,
      ease: 'power2.in',
    });

    let activeToTex = null;

    opticalEngine.transitionTextureToTexture(
      fromTex,
      fromTex,
      direction,
      () => {
        // Ápice do Snap: troca o conteúdo DOM, fotografa o destino para o shader e traz de -Z -> 0
        mountInstitutionalRouteDOM(route);
        const inTargets = getInstitutionalZTargets();
        gsap.set(inTargets, { opacity: 1, z: 0, clearProps: 'filter' });
        activeToTex = captureElementToTexture(viewSlot);
        opticalEngine.setTargetTexture(activeToTex);

        gsap.set(inTargets, {
          z: -zDist,
          opacity: 0,
          filter: fallback ? 'blur(0px)' : 'blur(4.5px)',
        });

        gsap.to(inTargets, {
          z: 0,
          opacity: 1,
          filter: 'blur(0px)',
          duration: entryDur,
          stagger: 0.022,
          ease: 'expo.out',
          clearProps: 'filter',
        });
      },
      () => {
        fromTex.dispose();
        activeToTex?.dispose();
        opticalEngine.setActive(false);
        document.body.classList.remove('is-route-transitioning');
        routeTransitionLock = false;
      }
    );
  } catch (err) {
    console.error('[OJO Route Transition] Erro inesperado:', err);
    document.body.classList.remove('is-route-transitioning');
    if (goingToExp) {
      loadingScreen.showError();
    } else {
      document.body.classList.remove('is-experience-route');
      document.body.classList.add('is-institutional-route');
      mountInstitutionalRouteDOM(route);
    }
    routeTransitionLock = false;
  }
}

router.onChange((nextRoute) => handleRoute(nextRoute, { isInitial: false }));
const initialRoute = router.init();
handleRoute(initialRoute, { isInitial: true });