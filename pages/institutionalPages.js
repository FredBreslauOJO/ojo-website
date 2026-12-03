import { createCircleCTA } from '../design-system/components.js';
import { isMobileExperienceBypass } from '../design-system/tokens.js';
import { PORTFOLIO_CASES, findCaseBySlug } from './casesData.js';

const PLACEHOLDER_CLIENTS = [
  'CLIENT 01', 'CLIENT 02', 'CLIENT 03', 'CLIENT 04',
  'CLIENT 05', 'CLIENT 06', 'CLIENT 07', 'CLIENT 08',
];

/**
 * ROTA: /about (Também ponto de entrada direto da versão Mobile)
 */
export function renderAboutPage({ container, router, i18n }) {
  const wrap = document.createElement('div');
  wrap.className = 'inst-page';

  function buildContent() {
    const pillars = i18n.t('about.pillars');
    const pillarsList = Array.isArray(pillars)
      ? pillars.map((p) => `<li class="inst-pillar-item">${p}</li>`).join('')
      : '';

    const mobileBanner = isMobileExperienceBypass()
      ? `<div class="inst-mobile-banner">${i18n.t('about.mobileNote')}</div>`
      : '';

    wrap.innerHTML = `
      <div class="inst-hero">
        <span class="ds-eyebrow">${i18n.t('about.eyebrow')}</span>
        <h1 class="ds-display-xl inst-title">${i18n.t('about.title')}</h1>
        <p class="ds-body-editorial inst-lead">${i18n.t('about.lead')}</p>
        ${mobileBanner}
      </div>

      <div class="inst-grid-2col">
        <div class="inst-block">
          <span class="ds-body-mono inst-kicker">${i18n.t('about.pillarsTitle')}</span>
          <ul class="inst-pillar-list">${pillarsList}</ul>
        </div>

        <div class="inst-block">
          <span class="ds-body-mono inst-kicker">${i18n.t('about.recognitionTitle')}</span>
          <p class="ds-body-editorial">${i18n.t('about.recognitionBody')}</p>
        </div>
      </div>

      <div class="inst-block inst-clients-section">
        <span class="ds-body-mono inst-kicker">${i18n.t('about.clientsTitle')}</span>
        <div class="inst-clients-grid">
          ${PLACEHOLDER_CLIENTS.map((c) => `<div class="inst-client-cell">${c}</div>`).join('')}
        </div>
      </div>

      <div class="inst-bottom-ctas" id="aboutBottomCtas"></div>
    `;

    const ctas = wrap.querySelector('#aboutBottomCtas');
    ctas.append(
      createCircleCTA({
        label: i18n.t('about.workCta'),
        onClick: () => router.navigate('/work'),
      }),
      createCircleCTA({
        label: i18n.t('about.contactCta'),
        onClick: () => router.navigate('/contact'),
      })
    );
  }

  buildContent();
  container.appendChild(wrap);
  const offLang = i18n.onChange(buildContent);
  return () => offLang();
}

/**
 * ROTA: /work (Portfólio Editorial de Cases)
 */
export function renderWorkPage({ container, router, i18n }) {
  const wrap = document.createElement('div');
  wrap.className = 'inst-page';

  function buildContent() {
    wrap.innerHTML = `
      <div class="inst-hero">
        <span class="ds-eyebrow">${i18n.t('work.eyebrow')}</span>
        <h1 class="ds-display-xl inst-title">${i18n.t('work.title')}</h1>
        <p class="ds-body-editorial inst-lead">${i18n.t('work.lead')}</p>
      </div>
      <div class="inst-cases-grid" id="workCasesGrid"></div>
    `;

    const grid = wrap.querySelector('#workCasesGrid');
    PORTFOLIO_CASES.forEach((item) => {
      const card = document.createElement('a');
      card.href = router.resolveHref(`/work/${item.slug}`);
      card.className = 'ds-card';

      const mediaHtml = item.thumbVideo
        ? `<video src="${item.thumbVideo}" poster="${item.posterImage || ''}" muted loop playsinline autoplay preload="metadata"></video>`
        : `<img src="${item.posterImage || './assets/PlaceholderHero.png'}" alt="${i18n.resolve(item.title)}" loading="lazy" />`;

      card.innerHTML = `
        <div class="ds-card__media">${mediaHtml}</div>
        <div class="ds-card__body">
          <span class="ds-body-mono" style="font-size:9px;opacity:0.6;">
            ${item.year} · ${i18n.resolve(item.category)}
          </span>
          <h2 class="ds-heading-md">${i18n.resolve(item.title)}</h2>
          <p class="ds-body-editorial" style="font-size:14px;">${i18n.resolve(item.summary)}</p>
          <span class="ds-body-mono" style="margin-top:8px;color:var(--ds-accent-primary);">
            ${i18n.t('work.viewCase')} →
          </span>
        </div>
      `;

      card.addEventListener('click', (e) => {
        e.preventDefault();
        router.navigate(`/work/${item.slug}`);
      });

      grid.appendChild(card);
    });
  }

  buildContent();
  container.appendChild(wrap);
  const offLang = i18n.onChange(buildContent);
  return () => offLang();
}

/**
 * ROTA: /work/[slug] (Detalhe Individual do Case, pronto para CMS)
 */
export function renderCaseDetailPage({ container, slug, router, i18n }) {
  const wrap = document.createElement('div');
  wrap.className = 'inst-page';
  const caseItem = findCaseBySlug(slug) || PORTFOLIO_CASES[0];

  function buildContent() {
    const deliverables = i18n.resolve(caseItem.deliverables);
    const delivHtml = Array.isArray(deliverables)
      ? deliverables.map((d) => `<span class="ds-btn-pill" style="pointer-events:none;">${d}</span>`).join('')
      : '';

    const heroMedia = caseItem.thumbVideo
      ? `<video src="${caseItem.thumbVideo}" poster="${caseItem.posterImage || ''}" muted loop playsinline autoplay controls class="inst-case-hero-media"></video>`
      : `<img src="${caseItem.posterImage || './assets/PlaceholderHero.png'}" alt="${i18n.resolve(caseItem.title)}" class="inst-case-hero-media" />`;

    wrap.innerHTML = `
      <div class="inst-back-row">
        <button type="button" class="ds-btn-pill" id="btnBackToWork">${i18n.t('work.backToWork')}</button>
      </div>

      <div class="inst-hero">
        <span class="ds-eyebrow">${caseItem.year} · ${i18n.resolve(caseItem.category)}</span>
        <h1 class="ds-display-xl inst-title">${i18n.resolve(caseItem.title)}</h1>
        <p class="ds-body-editorial inst-lead">${i18n.resolve(caseItem.summary)}</p>
      </div>

      <div class="inst-case-stage">${heroMedia}</div>

      <div class="inst-grid-2col">
        <div class="inst-block">
          <span class="ds-body-mono inst-kicker">OVERVIEW</span>
          <p class="ds-body-editorial">${i18n.resolve(caseItem.overview)}</p>
        </div>

        <div class="inst-block">
          <span class="ds-body-mono inst-kicker">SCOPE & DELIVERABLES</span>
          <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:18px;">${delivHtml}</div>
          <p class="ds-body-mono" style="opacity:0.5;">${i18n.t('work.cmsNotice')}</p>
        </div>
      </div>
    `;

    wrap.querySelector('#btnBackToWork').addEventListener('click', () => router.navigate('/work'));
  }

  buildContent();
  container.appendChild(wrap);
  const offLang = i18n.onChange(buildContent);
  return () => offLang();
}

/**
 * ROTA: /contact (Contato Direto + Formulário Minimalista)
 */
export function renderContactPage({ container, i18n }) {
  const wrap = document.createElement('div');
  wrap.className = 'inst-page';

  function buildContent() {
    wrap.innerHTML = `
      <div class="inst-hero">
        <span class="ds-eyebrow">${i18n.t('contact.eyebrow')}</span>
        <h1 class="ds-display-xl inst-title">${i18n.t('contact.title')}</h1>
        <p class="ds-body-editorial inst-lead">${i18n.t('contact.lead')}</p>
      </div>

      <div class="inst-grid-2col">
        <form class="ds-form" id="ojoContactForm">
          <label class="ds-field">
            <span class="ds-field__label">${i18n.t('contact.nameLabel')}</span>
            <input type="text" name="name" class="ds-input" required />
          </label>

          <label class="ds-field">
            <span class="ds-field__label">${i18n.t('contact.emailLabel')}</span>
            <input type="email" name="email" class="ds-input" required />
          </label>

          <label class="ds-field">
            <span class="ds-field__label">${i18n.t('contact.messageLabel')}</span>
            <textarea name="message" class="ds-textarea" required></textarea>
          </label>

          <div id="contactSubmitSlot"></div>
          <p class="ds-body-mono" id="contactFeedback" style="display:none;color:var(--ds-accent-primary);"></p>
        </form>

        <div class="inst-block">
          <span class="ds-body-mono inst-kicker">${i18n.t('contact.directLabel')}</span>
          <a href="mailto:hello@ojo.studio" class="ds-heading-md" style="text-decoration:none;display:inline-block;margin-bottom:28px;">
            hello@ojo.studio ↗
          </a>

          <span class="ds-body-mono inst-kicker">${i18n.t('contact.locationLabel')}</span>
          <p class="ds-body-mono" style="margin-bottom:28px;">${i18n.t('contact.locationValue')}</p>

          <div style="display:flex;gap:10px;flex-wrap:wrap;">
            <a href="https://instagram.com" target="_blank" rel="noopener" class="ds-btn-pill">Instagram ↗</a>
            <a href="https://linkedin.com" target="_blank" rel="noopener" class="ds-btn-pill">LinkedIn ↗</a>
            <a href="https://vimeo.com" target="_blank" rel="noopener" class="ds-btn-pill">Vimeo ↗</a>
          </div>
        </div>
      </div>
    `;

    const form = wrap.querySelector('#ojoContactForm');
    const feedback = wrap.querySelector('#contactFeedback');
    const submitBtn = createCircleCTA({ label: i18n.t('contact.sendCta') });
    submitBtn.type = 'submit';
    wrap.querySelector('#contactSubmitSlot').appendChild(submitBtn);

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      feedback.style.display = 'block';
      feedback.textContent = i18n.t('contact.sentFeedback');
      form.reset();
    });
  }

  buildContent();
  container.appendChild(wrap);
  const offLang = i18n.onChange(buildContent);
  return () => offLang();
}