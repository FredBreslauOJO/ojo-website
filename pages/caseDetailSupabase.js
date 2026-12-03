/**
 * ROTA: /work/[slug] · Case individual com dados do Supabase (geridos no admin)
 *
 * Substitui o renderCaseDetailPage de institutionalPages.js (mesma assinatura).
 * Usa as mesmas classes do Fred (inst-page, inst-hero, inst-case-stage, inst-grid-2col)
 * para manter o visual e as transições ópticas do app.
 */

import { getProjectBySlug } from '../assets/js/modules/portfolio.js';
import { sizedImage } from './workRoulette.js';

const COPY = {
  'pt-BR': { overview: 'SOBRE O PROJETO', scope: 'ESCOPO', client: 'CLIENTE', notFound: 'Projeto não encontrado.' },
  en: { overview: 'OVERVIEW', scope: 'SCOPE', client: 'CLIENT', notFound: 'Project not found.' },
};

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const cache = {};

function fetchCase(slug, lang) {
  const loc = lang === 'en' ? 'en' : 'pt';
  const key = `${loc}:${slug}`;
  if (!cache[key]) {
    cache[key] = getProjectBySlug(slug, loc).catch((err) => {
      console.warn('[case] falha ao carregar', slug, err);
      delete cache[key];
      return null;
    });
  }
  return cache[key];
}

export function renderCaseDetailPage({ container, slug, router, i18n }) {
  let alive = true;
  const wrap = document.createElement('div');
  wrap.className = 'inst-page pf-case';
  container.appendChild(wrap);

  function backRow() {
    return `
      <div class="inst-back-row">
        <button type="button" class="ds-btn-pill" data-back>${esc(i18n.t('work.backToWork'))}</button>
      </div>`;
  }

  function bindBack() {
    wrap.querySelector('[data-back]')?.addEventListener('click', () => router.navigate('/work'));
  }

  async function build() {
    const lang = i18n.lang;
    const t = COPY[lang] || COPY.en;
    const p = await fetchCase(slug, lang);
    if (!alive) return;

    if (!p) {
      wrap.innerHTML = `${backRow()}
        <div class="inst-hero"><h1 class="ds-display-xl inst-title">${esc(t.notFound)}</h1></div>`;
      bindBack();
      return;
    }

    const cats = Array.isArray(p.category) ? p.category : p.category ? [p.category] : [];
    const meta = [p.year, cats[0]].filter(Boolean).map(esc).join(' · ');
    const gallery = (Array.isArray(p.images) ? p.images : []).filter((src) => src && src !== p.cover_image);
    const paragraphs = String(p.description || '')
      .split(/\n{2,}/)
      .map((x) => x.trim())
      .filter(Boolean)
      .map((x) => `<p class="ds-body-editorial">${esc(x)}</p>`)
      .join('');

    document.title = `OJO STUDIO · ${String(p.title).toUpperCase()}`;

    wrap.innerHTML = `
      ${backRow()}

      <div class="inst-hero">
        ${meta ? `<span class="ds-eyebrow">${meta}</span>` : ''}
        <h1 class="ds-display-xl inst-title">${esc(p.title)}</h1>
        ${p.excerpt ? `<p class="ds-body-editorial inst-lead">${esc(p.excerpt)}</p>` : ''}
      </div>

      ${p.cover_image ? `
      <div class="inst-case-stage">
        <img class="inst-case-hero-media" src="${esc(sizedImage(p.cover_image))}" alt="${esc(p.title)}" crossorigin="anonymous" decoding="async" />
      </div>` : ''}

      <div class="inst-grid-2col">
        <div class="inst-block">
          <span class="ds-body-mono inst-kicker">${t.overview}</span>
          ${paragraphs}
        </div>
        <div class="inst-block">
          ${p.client ? `
          <span class="ds-body-mono inst-kicker">${t.client}</span>
          <p class="ds-body-editorial pf-case__client">${esc(p.client)}</p>` : ''}
          ${cats.length ? `
          <span class="ds-body-mono inst-kicker">${t.scope}</span>
          <div class="pf-case__tags">${cats.map((c) => `<span class="ds-btn-pill" style="pointer-events:none;">${esc(c)}</span>`).join('')}</div>` : ''}
        </div>
      </div>

      ${gallery.length ? `
      <div class="pf-case__gallery">
        ${gallery.map((src) => `<img src="${esc(sizedImage(src, 1500))}" alt="" loading="lazy" decoding="async" crossorigin="anonymous" />`).join('')}
      </div>` : ''}
    `;
    bindBack();
  }

  // Estrutura mínima imediata (o app fotografa a página durante a transição)
  wrap.innerHTML = backRow();
  bindBack();
  build();

  const offLang = i18n.onChange(() => build());
  return () => {
    alive = false;
    offLang();
  };
}
