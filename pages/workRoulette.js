/**
 * ROTA: /work · Portfólio em roleta (projetos do Supabase, geridos no admin)
 *
 * Substitui o renderWorkPage de institutionalPages.js (mesma assinatura).
 *
 * Como funciona:
 * - A seção .pf-reel é alta ((N-1) passos + 1 tela) e o palco dentro dela é sticky.
 *   O scroll nativo da página move a roleta.
 * - A cada frame só mudamos transform e opacity (nada de medidas), então o
 *   navegador não recalcula layout durante o scroll.
 * - A posição exibida persegue o scroll com suavização exponencial; o loop para
 *   sozinho quando a roleta assenta. Snap (CSS proximity) encaixa em cada projeto.
 * - Imagem de fundo, resumo e botão trocam quando a roleta para no projeto.
 */

import { HARPOON_ARROW_SVG } from '../design-system/components.js';
import { prefersReducedMotion } from '../design-system/tokens.js';
import { getProjects } from '../assets/js/modules/portfolio.js';

const STEP_VH = 0.62;   // scroll (em telas) de um projeto ao próximo
const SMOOTH_S = 0.085; // constante de tempo da suavização (s)

const pad = (n) => String(n).padStart(2, '0');
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const localeOf = (lang) => (lang === 'en' ? 'en' : 'pt');

/* ---------- Dados: cache por idioma, pré-carregado na importação do módulo ---------- */
const cache = {};
export function loadProjects(lang) {
  const loc = localeOf(lang);
  if (!cache[loc]) {
    cache[loc] = getProjects({ publishedOnly: true, locale: loc }).catch((err) => {
      console.warn('[work] falha ao carregar projetos', err);
      delete cache[loc];
      return [];
    });
  }
  return cache[loc];
}

// Imagens do Squarespace aceitam ?format=; pedimos uma versão do tamanho da tela
export function sizedImage(url, width = 2500) {
  if (!url) return '';
  if (!/squarespace-cdn\.com/.test(url)) return url;
  if (/[?&]format=\d+w/.test(url)) return url.replace(/([?&])format=\d+w/, `$1format=${width}w`);
  return `${url}${url.includes('?') ? '&' : '?'}format=${width}w`;
}

export function renderWorkPage({ container, router, i18n }) {
  const reduceMotion = prefersReducedMotion();
  const root = document.documentElement;
  root.classList.add('pf-on');

  const wrap = document.createElement('div');
  wrap.className = 'pf';
  wrap.innerHTML = `
    <section class="pf-reel" aria-labelledby="pfTitle">
      <div class="pf-reel__sticky">
        <div class="pf-reel__media" aria-hidden="true"></div>
        <div class="pf-reel__shade" aria-hidden="true"></div>
        <div class="pf-reel__col">
          <h1 class="pf-visually-hidden" id="pfTitle" data-i18n="work.title"></h1>
          <span class="ds-eyebrow pf-reel__count"></span>
          <div class="pf-wheel" role="list"></div>
          <p class="ds-body-editorial pf-reel__excerpt" aria-live="polite"></p>
          <a class="ds-btn-circle pf-reel__cta" href="#">
            <span class="ds-btn-circle__icon">${HARPOON_ARROW_SVG}</span>
            <span class="ds-btn-circle__label" data-i18n="work.viewCase"></span>
          </a>
        </div>
      </div>
      <div class="pf-reel__snaps" aria-hidden="true"></div>
    </section>
  `;
  container.appendChild(wrap);

  const els = {
    reel: wrap.querySelector('.pf-reel'),
    media: wrap.querySelector('.pf-reel__media'),
    wheel: wrap.querySelector('.pf-wheel'),
    count: wrap.querySelector('.pf-reel__count'),
    excerpt: wrap.querySelector('.pf-reel__excerpt'),
    cta: wrap.querySelector('.pf-reel__cta'),
    snaps: wrap.querySelector('.pf-reel__snaps'),
  };

  /* ---------- Estado ---------- */
  let alive = true;
  let projects = [];
  let items = [];
  let imgs = [];
  let fit = [];
  let fs = 64;
  let stepPx = 1;
  let reelTop = 0;
  let target = 0;
  let pos = 0;
  let active = -1;
  let shown = -1;
  let raf = 0;
  let lastT = 0;
  let swapTimer = 0;
  let resizeT = 0;

  const caseHref = (p) => router.resolveHref(`/work/${encodeURIComponent(p.slug)}`);
  const openCase = (p) => router.navigate(`/work/${encodeURIComponent(p.slug)}`);

  /* ---------- Montagem ---------- */
  function build() {
    els.wheel.innerHTML = '';
    els.media.innerHTML = '';
    els.snaps.innerHTML = '';

    items = projects.map((p, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'pf-wheel__item';
      b.setAttribute('role', 'listitem');
      b.dataset.i = i;
      const label = document.createElement('span');
      label.textContent = p.title;
      b.appendChild(label);
      els.wheel.appendChild(b);
      return b;
    });

    imgs = projects.map((p) => {
      const img = document.createElement('img');
      img.className = 'pf-reel__img';
      img.alt = '';
      img.decoding = 'async';
      // anonymous: o snapshot das transições do Fred desenha as imagens num canvas WebGL
      img.crossOrigin = 'anonymous';
      img.dataset.src = sizedImage(p.cover_image);
      els.media.appendChild(img);
      return img;
    });

    projects.forEach(() => els.snaps.appendChild(document.createElement('i')));
    shown = -1;
  }

  /* ---------- Medidas (só no load e no resize) ---------- */
  function measure() {
    const vh = window.innerHeight;
    stepPx = Math.round(vh * STEP_VH);
    els.reel.style.height = `${(Math.max(projects.length, 1) - 1) * stepPx + vh}px`;
    [...els.snaps.children].forEach((s, i) => { s.style.top = `${i * stepPx}px`; });
    reelTop = els.reel.getBoundingClientRect().top + window.scrollY;

    if (!items.length) return;
    fs = parseFloat(getComputedStyle(items[0]).fontSize) || 64;
    const colW = els.wheel.clientWidth * 0.98;
    fit = items.map((b) => {
      const w = b.firstChild.offsetWidth;
      return w > colW ? colW / w : 1;
    });
  }

  /* ---------- Geometria ---------- */
  function offsetFor(a) {
    const k1 = Math.min(a, 1);
    const k2 = clamp(a - 1, 0, 1);
    const k3 = Math.max(a - 2, 0);
    return fs * (1.22 * k1 + 0.86 * k2 + 0.72 * k3);
  }

  function render() {
    for (let i = 0; i < items.length; i++) {
      const d = i - pos;
      const a = Math.abs(d);
      const el = items[i];
      if (a > 3.4) {
        if (el.style.visibility !== 'hidden') el.style.visibility = 'hidden';
        continue;
      }
      if (el.style.visibility) el.style.visibility = '';
      const s = fit[i] * (0.42 + 0.58 * Math.exp(-0.9 * a));
      const y = Math.sign(d) * offsetFor(a) - fs / 2;
      const o = a < 1 ? 1 - 0.58 * a : a < 2 ? 0.42 - 0.22 * (a - 1) : Math.max(0, 0.2 - 0.14 * (a - 2));
      el.style.transform = `translate3d(0, ${y.toFixed(2)}px, 0) scale(${s.toFixed(4)})`;
      el.style.opacity = o.toFixed(3);
    }
    const idx = clamp(Math.round(pos), 0, items.length - 1);
    if (idx !== active) setActive(idx);
  }

  /* ---------- Projeto ativo ---------- */
  function loadImg(i) {
    const img = imgs[i];
    if (img && !img.src && img.dataset.src) img.src = img.dataset.src;
  }

  function showImage(i) {
    if (i === shown) return;
    if (imgs[shown]) imgs[shown].classList.remove('is-on');
    imgs[i]?.classList.add('is-on');
    shown = i;
  }

  function setActive(i, instant = false) {
    active = i;
    const p = projects[i];
    if (!p) return;

    els.count.textContent = `${pad(i + 1)} / ${pad(projects.length)}`;
    items.forEach((b, k) => b.toggleAttribute('aria-current', k === i));
    for (let k = i - 1; k <= i + 2; k++) loadImg(k);

    clearTimeout(swapTimer);
    const apply = () => {
      if (!alive) return;
      const cur = projects[active];
      showImage(active);
      els.excerpt.textContent = cur.excerpt || '';
      els.cta.href = caseHref(cur);
      els.cta.setAttribute('aria-label', `${i18n.t('work.viewCase')}: ${cur.title}`);
      els.excerpt.classList.remove('is-out');
      els.cta.classList.remove('is-out');
    };
    if (instant || reduceMotion) { apply(); return; }
    els.excerpt.classList.add('is-out');
    els.cta.classList.add('is-out');
    swapTimer = setTimeout(apply, 170);
  }

  /* ---------- Loop ---------- */
  function targetFromScroll() {
    return clamp((window.scrollY - reelTop) / stepPx, 0, Math.max(projects.length - 1, 0));
  }

  function frame(t) {
    raf = 0;
    if (!alive) return;
    const dt = lastT ? Math.min((t - lastT) / 1000, 0.05) : 1 / 60;
    lastT = t;
    if (reduceMotion) pos = target;
    else pos += (target - pos) * (1 - Math.exp(-dt / SMOOTH_S));
    if (Math.abs(target - pos) < 0.0006) pos = target;
    render();
    if (pos !== target) raf = requestAnimationFrame(frame);
    else lastT = 0;
  }

  function kick() {
    if (!raf && alive) raf = requestAnimationFrame(frame);
  }

  function goTo(i) {
    window.scrollTo({
      top: reelTop + clamp(i, 0, projects.length - 1) * stepPx,
      behavior: reduceMotion ? 'auto' : 'smooth',
    });
  }

  /* ---------- Eventos ---------- */
  const onScroll = () => { target = targetFromScroll(); kick(); };
  const onResize = () => {
    clearTimeout(resizeT);
    resizeT = setTimeout(() => {
      if (!alive) return;
      measure();
      target = pos = targetFromScroll();
      render();
    }, 120);
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onResize);

  els.wheel.addEventListener('click', (e) => {
    const b = e.target.closest('.pf-wheel__item');
    if (!b) return;
    const i = Number(b.dataset.i);
    if (i === active) openCase(projects[i]);
    else goTo(i);
  });

  els.wheel.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); goTo(active + 1); items[active + 1]?.focus({ preventScroll: true }); }
    if (e.key === 'ArrowUp') { e.preventDefault(); goTo(active - 1); items[active - 1]?.focus({ preventScroll: true }); }
  });

  els.cta.addEventListener('click', (e) => {
    e.preventDefault();
    if (projects[active]) openCase(projects[active]);
  });

  async function hydrate(lang, keepIndex) {
    const list = await loadProjects(lang);
    if (!alive) return;
    projects = list;
    build();
    try { await document.fonts.ready; } catch (_) {}
    if (!alive) return;
    measure();
    if (!projects.length) { els.cta.hidden = true; return; }
    els.cta.hidden = false;
    if (keepIndex != null) {
      // troca de idioma: mantém o projeto atual na tela
      window.scrollTo({ top: reelTop + clamp(keepIndex, 0, projects.length - 1) * stepPx, behavior: 'auto' });
    }
    target = pos = targetFromScroll();
    active = -1;
    setActive(clamp(Math.round(pos), 0, projects.length - 1), true);
    render();
    requestAnimationFrame(() => { if (alive) root.classList.add('pf-snap'); });
  }

  const offLang = i18n.onChange((lang) => hydrate(lang, active < 0 ? 0 : active));
  hydrate(i18n.lang, null);

  /* ---------- Limpeza ao sair da rota ---------- */
  return () => {
    alive = false;
    offLang();
    cancelAnimationFrame(raf);
    clearTimeout(swapTimer);
    clearTimeout(resizeT);
    window.removeEventListener('scroll', onScroll);
    window.removeEventListener('resize', onResize);
    root.classList.remove('pf-on', 'pf-snap');
  };
}

// Pré-carrega os projetos assim que o app sobe, para o /work abrir já preenchido
// (o app monta a rota de forma síncrona durante a transição óptica).
try {
  const saved = localStorage.getItem('ojo_studio_lang');
  loadProjects(saved === 'en' ? 'en' : 'pt');
} catch (_) {
  loadProjects('pt');
}
