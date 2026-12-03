import { OPTICAL_CONFIG } from './transitionConfig.js';
import { isMobileExperienceBypass } from '../design-system/tokens.js';
import { playTransitionSound } from '../ui/uiAudio.js';

// Equações exatas das curvas GSAP em JS puro (0KB de dependência no boot Prioridade 0)
const easeInPower2 = (t) => t * t;
const easeInPower3 = (t) => t * t * t;
const easeInPower4 = (t) => t * t * t * t;
const easeOutPower3 = (t) => 1 - Math.pow(1 - t, 3);
const easeInOutPower2 = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const easeOutExpo = (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));
const clamp01 = (v) => Math.max(0, Math.min(1, v));

const Z_TARGETS_SELECTOR = [
  '[data-z-item]',
  '.ojo-welcome__content > *',
  '.inst-back-row',
  '.inst-hero > *',
  '.inst-case-stage',
  '.inst-grid-2col > *',
  '.inst-cases-grid > *',
  '.inst-clients-section',
  '.inst-bottom-ctas',
].join(', ');

class OpticalRouteTransitionController {
  constructor() {
    this.isTransitioning = false;
    this.svgMounted = false;
    this.filters = {};
  }

  shouldUseSimpleFade() {
    return Boolean(OPTICAL_CONFIG.fallbackFadeOnly || isMobileExperienceBypass());
  }

  /**
   * Constrói o mapa radial de lente (k1*r^2 + k2*r^4) e os filtros SVG de Warp + Aberração Cromática RGB
   */
  ensureOpticalSvgFilters() {
    if (this.svgMounted) {
      this.syncSvgViewport();
      return;
    }
    this.svgMounted = true;

    // Gera mapa radial 256x256 onde R = deslocamento X, G = deslocamento Y (128 = neutro no centro)
    const size = 256;
    const cvs = document.createElement('canvas');
    cvs.width = size;
    cvs.height = size;
    const ctx = cvs.getContext('2d');
    const imgData = ctx.createImageData(size, size);
    const data = imgData.data;

    for (let y = 0; y < size; y++) {
      const v = y / (size - 1);
      const dy = v - 0.5;
      for (let x = 0; x < size; x++) {
        const u = x / (size - 1);
        const dx = u - 0.5;
        const r2 = (dx * dx + dy * dy) / 0.5;
        const lensProfile = 0.55 * r2 + 0.45 * r2 * r2;

        // Vetor apontando para o centro para nunca amostrar fora das bordas
        const vx = -dx * lensProfile;
        const vy = -dy * lensProfile;

        const idx = (y * size + x) * 4;
        data[idx] = Math.max(0, Math.min(255, Math.round(128 + vx * 254)));
        data[idx + 1] = Math.max(0, Math.min(255, Math.round(128 + vy * 254)));
        data[idx + 2] = 128;
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(imgData, 0, 0);
    const mapDataUrl = cvs.toDataURL('image/png');

    const ns = 'http://www.w3.org/2000/svg';
    const xlinkNs = 'http://www.w3.org/1999/xlink';
    const svg = document.createElementNS(ns, 'svg');
    svg.id = 'ojo-route-optical-svg';
    svg.setAttribute('aria-hidden', 'true');
    svg.style.cssText = 'position:fixed;width:0;height:0;pointer-events:none;opacity:0;z-index:-1;';

    const defs = document.createElementNS(ns, 'defs');

    const buildFilterNode = (id) => {
      const filter = document.createElementNS(ns, 'filter');
      filter.setAttribute('id', id);
      filter.setAttribute('filterUnits', 'userSpaceOnUse');
      filter.setAttribute('primitiveUnits', 'userSpaceOnUse');
      filter.setAttribute('color-interpolation-filters', 'sRGB');

      const feImg = document.createElementNS(ns, 'feImage');
      feImg.setAttribute('preserveAspectRatio', 'none');
      feImg.setAttribute('result', 'lensMap');
      feImg.setAttribute('href', mapDataUrl);
      feImg.setAttributeNS(xlinkNs, 'xlink:href', mapDataUrl);

      const makeChannel = (dispResult, matValues, chanResult) => {
        const disp = document.createElementNS(ns, 'feDisplacementMap');
        disp.setAttribute('in', 'SourceGraphic');
        disp.setAttribute('in2', 'lensMap');
        disp.setAttribute('scale', '0');
        disp.setAttribute('xChannelSelector', 'R');
        disp.setAttribute('yChannelSelector', 'G');
        disp.setAttribute('result', dispResult);

        const mat = document.createElementNS(ns, 'feColorMatrix');
        mat.setAttribute('in', dispResult);
        mat.setAttribute('type', 'matrix');
        mat.setAttribute('values', matValues);
        mat.setAttribute('result', chanResult);
        return { disp, mat };
      };

      const chR = makeChannel('wR', '1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0', 'cR');
      const chG = makeChannel('wG', '0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0', 'cG');
      const chB = makeChannel('wB', '0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0', 'cB');

      const blendRG = document.createElementNS(ns, 'feBlend');
      blendRG.setAttribute('in', 'cR');
      blendRG.setAttribute('in2', 'cG');
      blendRG.setAttribute('mode', 'screen');
      blendRG.setAttribute('result', 'rg');

      const blendRGB = document.createElementNS(ns, 'feBlend');
      blendRGB.setAttribute('in', 'rg');
      blendRGB.setAttribute('in2', 'cB');
      blendRGB.setAttribute('mode', 'screen');

      filter.append(
        feImg,
        chR.disp, chR.mat,
        chG.disp, chG.mat,
        chB.disp, chB.mat,
        blendRG,
        blendRGB
      );
      defs.appendChild(filter);

      return {
        id,
        filter,
        feImg,
        dispR: chR.disp,
        dispG: chG.disp,
        dispB: chB.disp,
      };
    };

    this.filters.from = buildFilterNode('ojo-route-warp-from');
    this.filters.to = buildFilterNode('ojo-route-warp-to');

    svg.appendChild(defs);
    document.body.appendChild(svg);
    this.syncSvgViewport();
    window.addEventListener('resize', () => this.syncSvgViewport());
  }

  syncSvgViewport() {
    if (!this.svgMounted) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    Object.values(this.filters).forEach(({ filter, feImg }) => {
      filter.setAttribute('x', '0');
      filter.setAttribute('y', '0');
      filter.setAttribute('width', String(vw));
      filter.setAttribute('height', String(vh));
      feImg.setAttribute('x', '0');
      feImg.setAttribute('y', '0');
      feImg.setAttribute('width', String(vw));
      feImg.setAttribute('height', String(vh));
    });
  }

  applyDomOpticalState(el, filterGroup, warpNorm, chromaNorm, zoomVal) {
    if (!el) return;
    if (warpNorm <= 0.002 && chromaNorm <= 0.002 && Math.abs(zoomVal) <= 0.001) {
      el.style.filter = 'none';
      el.style.transform = 'none';
      return;
    }

    const minDim = Math.min(window.innerWidth, window.innerHeight);
    const maxDisp = minDim * 0.14 * OPTICAL_CONFIG.warpIntensity * (0.55 + 0.45 * OPTICAL_CONFIG.curvature);
    const baseScale = warpNorm * maxDisp;
    const chromaSpread = chromaNorm * OPTICAL_CONFIG.chromaAmount * (minDim * 0.024);

    filterGroup.dispR.setAttribute('scale', Math.max(0, baseScale - chromaSpread).toFixed(2));
    filterGroup.dispG.setAttribute('scale', Math.max(0, baseScale).toFixed(2));
    filterGroup.dispB.setAttribute('scale', Math.max(0, baseScale + chromaSpread).toFixed(2));

    // Leve overscan elástico proporcional ao warp evita qualquer artefato nos cantos
    const overscan = 1 + zoomVal + warpNorm * 0.038 * OPTICAL_CONFIG.warpIntensity;
    el.style.filter = `url(#${filterGroup.id})`;
    el.style.transform = `scale(${overscan.toFixed(4)})`;
  }

  clearDomOpticalState(el) {
    if (!el) return;
    el.style.filter = '';
    el.style.transform = '';
    el.style.opacity = '';
  }

  collectZItems(slotEl) {
    if (!slotEl) return [];
    return Array.from(slotEl.querySelectorAll(Z_TARGETS_SELECTOR));
  }

  applyZExit(items, progress01, zDist, useBlur) {
    const count = items.length;
    items.forEach((el, idx) => {
      const stag = Math.min(0.22, idx * 0.035);
      const localT = clamp01((progress01 - stag) / Math.max(0.2, 1 - stag));
      const e = easeInPower2(localT);
      const z = (e * zDist * 0.76).toFixed(1);
      const op = (1 - e).toFixed(3);
      el.style.transform = `translate3d(0, 0, ${z}px)`;
      el.style.opacity = op;
      if (useBlur) el.style.filter = `blur(${(e * 3.5).toFixed(2)}px)`;
    });
  }

  applyZEnter(items, progress01, zDist, useBlur) {
    items.forEach((el, idx) => {
      const stag = Math.min(0.26, idx * 0.04);
      const localT = clamp01((progress01 - stag) / Math.max(0.2, 1 - stag));
      const e = easeOutExpo(localT);
      const z = ((-1 + e) * zDist).toFixed(1);
      el.style.transform = localT >= 0.999 ? '' : `translate3d(0, 0, ${z}px)`;
      el.style.opacity = localT >= 0.999 ? '' : e.toFixed(3);
      if (useBlur) {
        el.style.filter = localT >= 0.999 ? '' : `blur(${((1 - e) * 4.5).toFixed(2)}px)`;
      }
    });
  }

  resetZItems(items) {
    items.forEach((el) => {
      el.style.transform = '';
      el.style.opacity = '';
      el.style.filter = '';
    });
  }

  /**
   * Calcula os valores normalizados da curva Warp & Release em um instante u in [0, 1]
   */
  sampleMasterCurves(u) {
    const apex = 0.40;
    const warpNorm = u <= apex
      ? easeInPower3(u / apex)
      : 1 - easeOutExpo((u - apex) / (1 - apex));

    let chromaNorm = 0;
    if (u <= apex) {
      chromaNorm = easeInPower4(u / apex);
    } else if (u <= apex + 0.28) {
      chromaNorm = 1 - easeOutPower3((u - apex) / 0.28);
    }

    const zoomFrom = easeInPower2(clamp01(u / 0.54)) * OPTICAL_CONFIG.zoomAmount;
    const zoomTo = -OPTICAL_CONFIG.zoomAmount * 0.26 * warpNorm;
    const mix = easeInOutPower2(clamp01((u - 0.31) / 0.22));
    const exitTextT = clamp01(u / 0.39);
    const enterTextT = clamp01((u - 0.39) / 0.61);

    return { warpNorm, chromaNorm, zoomFrom, zoomTo, mix, exitTextT, enterTextT };
  }

  runTimeline(durationMs, onTick) {
    return new Promise((resolve) => {
      const start = performance.now();
      const step = (now) => {
        const u = clamp01((now - start) / Math.max(120, durationMs));
        onTick(u);
        if (u < 1) {
          requestAnimationFrame(step);
        } else {
          resolve();
        }
      };
      requestAnimationFrame(step);
    });
  }

  /**
   * CASO 1: Institucional -> Institucional (ex: / -> /about, /work -> /work/devenir)
   * Roda 100% sem WebGL/Three.js!
   */
  async transitionInstitutionalToInstitutional({
    viewSlot,
    fromSlot,
    cleanupFrom,
    mountToSlot,
  }) {
    this.isTransitioning = true;
    playTransitionSound();

    const simple = this.shouldUseSimpleFade();
    if (!simple) this.ensureOpticalSvgFilters();

    const savedScrollY = window.scrollY || 0;
    document.body.classList.add('is-route-transitioning');

    // Trava o slot de saída exatamente na posição atual de leitura sem salto visual
    if (fromSlot) {
      fromSlot.classList.add('is-ViewportLocked', 'is-slot-from');
      fromSlot.scrollTop = savedScrollY;
    }
    window.scrollTo({ top: 0, behavior: 'auto' });

    const toSlot = document.createElement('div');
    toSlot.className = 'ojo-route-slot is-ViewportLocked is-slot-to';
    toSlot.style.opacity = '0';
    viewSlot.appendChild(toSlot);

    const toCleanup = mountToSlot(toSlot);
    const fromZItems = this.collectZItems(fromSlot);
    const toZItems = this.collectZItems(toSlot);
    const zDist = simple ? 0 : OPTICAL_CONFIG.textDepthZ;

    if (!simple) {
      this.applyZEnter(toZItems, 0, zDist, true);
    }

    const dur = simple ? 340 : OPTICAL_CONFIG.durationMs;

    await this.runTimeline(dur, (u) => {
      if (simple) {
        const m = easeInOutPower2(u);
        if (fromSlot) fromSlot.style.opacity = (1 - m).toFixed(3);
        toSlot.style.opacity = m.toFixed(3);
        return;
      }

      const c = this.sampleMasterCurves(u);
      if (fromSlot) {
        this.applyDomOpticalState(fromSlot, this.filters.from, c.warpNorm, c.chromaNorm, c.zoomFrom);
        fromSlot.style.opacity = (1 - c.mix).toFixed(3);
        this.applyZExit(fromZItems, c.exitTextT, zDist, true);
      }

      this.applyDomOpticalState(toSlot, this.filters.to, c.warpNorm, c.chromaNorm, c.zoomTo);
      toSlot.style.opacity = c.mix.toFixed(3);
      if (u >= 0.38) {
        this.applyZEnter(toZItems, c.enterTextT, zDist, true);
      }
    });

    // Limpeza completa (0% de filtro ou custo de GPU em repouso)
    cleanupFrom?.();
    fromSlot?.remove();

    this.clearDomOpticalState(toSlot);
    this.resetZItems(toZItems);
    toSlot.classList.remove('is-ViewportLocked', 'is-slot-to');
    document.body.classList.remove('is-route-transitioning');

    this.isTransitioning = false;
    return { slotEl: toSlot, cleanup: toCleanup };
  }

  /**
   * CASO 2A: Institucional (/) -> HYPERBODY (/experience) com Scene 01 já pré-aquecida!
   * Comprime o DOM de saída e faz o Release direto no Shader WebGL da Scene 01.
   */
  async transitionInstitutionalToExperienceReady({
    appShellEl,
    expLayerEl,
    fromSlot,
    cleanupFrom,
    expManager,
    eventBus,
  }) {
    this.isTransitioning = true;
    playTransitionSound();

    const simple = this.shouldUseSimpleFade();
    if (!simple) this.ensureOpticalSvgFilters();

    const savedScrollY = window.scrollY || 0;
    if (fromSlot) {
      fromSlot.classList.add('is-ViewportLocked', 'is-slot-from');
      fromSlot.scrollTop = savedScrollY;
    }
    window.scrollTo({ top: 0, behavior: 'auto' });

    document.body.classList.remove('is-institutional-route');
    document.body.classList.add('is-experience-route', 'is-cross-route-transition');
    expLayerEl.setAttribute('aria-hidden', 'false');

    await expManager.activate();
    const engine = expManager.opticalEngine;
    const fromZItems = this.collectZItems(fromSlot);
    const zDist = simple ? 0 : OPTICAL_CONFIG.textDepthZ;
    const dur = simple ? 360 : OPTICAL_CONFIG.durationMs;

    // Prepara os textos de HYPERBODY em -Z para entrarem sincronizados no ápice (39%)
    eventBus.emit('route:experience-enter-z', {
      durationMs: dur,
      fallback: simple,
      delaySec: (dur / 1000) * 0.39,
    });

    await this.runTimeline(dur, (u) => {
      if (simple) {
        const m = easeInOutPower2(u);
        appShellEl.style.opacity = (1 - m).toFixed(3);
        return;
      }

      const c = this.sampleMasterCurves(u);

      if (c.mix < 0.999) {
        if (fromSlot) {
          this.applyDomOpticalState(fromSlot, this.filters.from, c.warpNorm, c.chromaNorm, c.zoomFrom);
          this.applyZExit(fromZItems, c.exitTextT, zDist, true);
        }
        appShellEl.style.opacity = (1 - c.mix).toFixed(3);
      } else {
        appShellEl.style.opacity = '0';
      }

      // A partir do crossfade, o próprio WebGL de HYPERBODY assume o Warp & Release até 0!
      engine?.setRouteTransitionState({
        active: true,
        warpNorm: c.warpNorm,
        chromaNorm: c.chromaNorm,
        zoom: c.zoomTo,
        dir: -1,
      });
    });

    engine?.setRouteTransitionState({ active: false });
    cleanupFrom?.();
    if (fromSlot) {
      this.clearDomOpticalState(fromSlot);
      fromSlot.remove();
    }
    appShellEl.style.opacity = '';
    document.body.classList.remove('is-cross-route-transition');
    this.isTransitioning = false;
  }

  /**
   * CASO 2B: Institucional -> LoadingScreen (quando Scene 01 ainda está terminando download)
   */
  async compressInstitutionalToLoader({ appShellEl, fromSlot, cleanupFrom, loadingScreen }) {
    this.isTransitioning = true;
    playTransitionSound();

    const simple = this.shouldUseSimpleFade();
    if (!simple) this.ensureOpticalSvgFilters();

    const fromZItems = this.collectZItems(fromSlot);
    const zDist = simple ? 0 : OPTICAL_CONFIG.textDepthZ;
    const compressMs = simple ? 220 : Math.round(OPTICAL_CONFIG.durationMs * 0.44);

    loadingScreen.showLoading();

    await this.runTimeline(compressMs, (u) => {
      if (simple) {
        appShellEl.style.opacity = (1 - u).toFixed(3);
        return;
      }
      const w = easeInPower3(u);
      const ch = easeInPower4(u);
      const zm = easeInPower2(u) * OPTICAL_CONFIG.zoomAmount;
      if (fromSlot) {
        this.applyDomOpticalState(fromSlot, this.filters.from, w, ch, zm);
        this.applyZExit(fromZItems, u, zDist, true);
      }
      appShellEl.style.opacity = (1 - easeInPower2(u)).toFixed(3);
    });

    cleanupFrom?.();
    if (fromSlot) {
      this.clearDomOpticalState(fromSlot);
      fromSlot.remove();
    }
    appShellEl.style.opacity = '';
    this.isTransitioning = false;
  }

  /**
   * Release final da LoadingScreen para a Scene 01 assim que o download conclui
   */
  async releaseExperienceFromLoader({ loadingScreen, expManager, eventBus }) {
    this.isTransitioning = true;
    const simple = this.shouldUseSimpleFade();
    const engine = expManager.opticalEngine;
    const releaseMs = simple ? 260 : Math.round(OPTICAL_CONFIG.durationMs * 0.62);

    eventBus.emit('route:experience-enter-z', {
      durationMs: OPTICAL_CONFIG.durationMs,
      fallback: simple,
      delaySec: 0.02,
    });

    loadingScreen.hide();

    if (!simple && engine) {
      await this.runTimeline(releaseMs, (u) => {
        const w = 1 - easeOutExpo(u);
        const ch = u < 0.45 ? 1 - easeOutPower3(u / 0.45) : 0;
        engine.setRouteTransitionState({
          active: true,
          warpNorm: w,
          chromaNorm: ch,
          zoom: -OPTICAL_CONFIG.zoomAmount * 0.26 * w,
          dir: -1,
        });
      });
      engine.setRouteTransitionState({ active: false });
    }

    this.isTransitioning = false;
  }

  /**
   * CASO 3: HYPERBODY (/experience) -> Institucional (ex: Visit the Case -> /work/devenir ou /)
   * Comprime a cena 3D real no Shader WebGL e faz o Release na página institucional de destino.
   */
  async transitionExperienceToInstitutional({
    appShellEl,
    expLayerEl,
    viewSlot,
    mountToSlot,
    expManager,
    eventBus,
  }) {
    this.isTransitioning = true;
    playTransitionSound();

    const simple = this.shouldUseSimpleFade();
    if (!simple) this.ensureOpticalSvgFilters();

    document.body.classList.add('is-cross-route-transition');
    appShellEl.style.opacity = '0';

    const toSlot = document.createElement('div');
    toSlot.className = 'ojo-route-slot is-ViewportLocked is-slot-to';
    viewSlot.innerHTML = '';
    viewSlot.appendChild(toSlot);

    const toCleanup = mountToSlot(toSlot);
    const toZItems = this.collectZItems(toSlot);
    const zDist = simple ? 0 : OPTICAL_CONFIG.textDepthZ;

    if (!simple) {
      this.applyZEnter(toZItems, 0, zDist, true);
    }

    const dur = simple ? 360 : OPTICAL_CONFIG.durationMs;
    const engine = expManager?.opticalEngine;

    // Avança os textos atuais da cena HYPERBODY em +Z antes do pico
    eventBus.emit('route:experience-exit-z', {
      durationMs: dur,
      fallback: simple,
    });

    let webglSuspended = false;

    await this.runTimeline(dur, (u) => {
      if (simple) {
        const m = easeInOutPower2(u);
        appShellEl.style.opacity = m.toFixed(3);
        return;
      }

      const c = this.sampleMasterCurves(u);

      if (c.mix < 0.995) {
        engine?.setRouteTransitionState({
          active: true,
          warpNorm: c.warpNorm,
          chromaNorm: c.chromaNorm,
          zoom: c.zoomFrom,
          dir: 1,
        });
      } else if (!webglSuspended) {
        webglSuspended = true;
        engine?.setRouteTransitionState({ active: false });
        expManager?.suspend();
      }

      appShellEl.style.opacity = c.mix.toFixed(3);
      this.applyDomOpticalState(toSlot, this.filters.to, c.warpNorm, c.chromaNorm, c.zoomTo);

      if (u >= 0.38) {
        this.applyZEnter(toZItems, c.enterTextT, zDist, true);
      }
    });

    if (!webglSuspended) {
      engine?.setRouteTransitionState({ active: false });
      expManager?.suspend();
    }

    this.clearDomOpticalState(toSlot);
    this.resetZItems(toZItems);
    toSlot.classList.remove('is-ViewportLocked', 'is-slot-to');

    appShellEl.style.opacity = '';
    expLayerEl.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('is-experience-route', 'is-cross-route-transition');
    document.body.classList.add('is-institutional-route');

    this.isTransitioning = false;
    return { slotEl: toSlot, cleanup: toCleanup };
  }
}

export const routeTransition = new OpticalRouteTransitionController();