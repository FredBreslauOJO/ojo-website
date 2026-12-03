export const HARPOON_ARROW_SVG = `
  <svg class="ds-btn-circle__svg ojo-arrow-svg" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <path d="M5.5 13.5H18.5L14.2 9.5" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>
`;

/**
 * Botão Circular Oficial OJO (Círculo + Seta Arpão + Rótulo Azo Mono)
 */
export function createCircleCTA({ label = '', i18nKey = null, size = 'md', onClick = null, className = '' }) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `ds-btn-circle ${size === 'sm' ? 'ds-btn-circle--sm' : ''} ${className}`.trim();

  const icon = document.createElement('span');
  icon.className = 'ds-btn-circle__icon';
  icon.innerHTML = HARPOON_ARROW_SVG;

  const text = document.createElement('span');
  text.className = 'ds-btn-circle__label';
  text.textContent = label;
  if (i18nKey) text.dataset.i18n = i18nKey;

  btn.append(icon, text);
  if (onClick) btn.addEventListener('click', onClick);
  return btn;
}

/**
 * Seletor Discreto Global de Idioma (PT | EN) sincronizado em tempo real
 */
export function createLanguageSelector({ i18n }) {
  const wrap = document.createElement('div');
  wrap.className = 'ds-lang-switch';
  wrap.setAttribute('role', 'group');
  wrap.setAttribute('aria-label', 'Language selector');

  const btnPt = document.createElement('button');
  btnPt.type = 'button';
  btnPt.className = 'ds-lang-switch__btn';
  btnPt.textContent = 'PT';

  const sep = document.createElement('span');
  sep.className = 'ds-lang-switch__sep';
  sep.textContent = '/';

  const btnEn = document.createElement('button');
  btnEn.type = 'button';
  btnEn.className = 'ds-lang-switch__btn';
  btnEn.textContent = 'EN';

  function syncActiveState(lang) {
    btnPt.setAttribute('aria-pressed', String(lang === 'pt-BR'));
    btnEn.setAttribute('aria-pressed', String(lang === 'en'));
  }

  btnPt.addEventListener('click', () => i18n.setLanguage('pt-BR'));
  btnEn.addEventListener('click', () => i18n.setLanguage('en'));

  syncActiveState(i18n.lang);
  i18n.onChange((lang) => syncActiveState(lang));

  wrap.append(btnPt, sep, btnEn);
  return wrap;
}

/**
 * Cabeçalho Institucional Compartilhado (Index, About, Work, Case Detail, Contact)
 */
export function createGlobalHeader({ router, i18n }) {
  const header = document.createElement('header');
  header.className = 'ds-global-header';

  const brand = document.createElement('a');
  brand.href = router.resolveHref('/');
  brand.className = 'ds-brand-link';
  brand.setAttribute('aria-label', 'OJO Studio');
  brand.innerHTML = `<img src="./assets/logoOJO.svg" alt="OJO Studio" class="ds-brand-img" />`;
  brand.addEventListener('click', (e) => {
    e.preventDefault();
    router.navigate('/');
  });

  const nav = document.createElement('nav');
  nav.className = 'ds-global-nav';
  nav.setAttribute('aria-label', 'Global Navigation');

  const navItems = [
    { path: '/',           i18nKey: 'nav.home',       desktopOnly: true },
    { path: '/experience', i18nKey: 'nav.experience', desktopOnly: true },
    { path: '/work',       i18nKey: 'nav.work',       desktopOnly: false },
    { path: '/about',      i18nKey: 'nav.about',      desktopOnly: false },
    { path: '/contact',    i18nKey: 'nav.contact',    desktopOnly: false },
  ];

  const linkEls = navItems.map((item) => {
    const a = document.createElement('a');
    a.href = router.resolveHref(item.path);
    a.className = 'ds-global-nav__link';
    a.dataset.routePath = item.path;
    a.dataset.i18n = item.i18nKey;
    if (item.desktopOnly) a.dataset.desktopOnly = 'true';
    a.textContent = i18n.t(item.i18nKey);

    a.addEventListener('click', (e) => {
      e.preventDefault();
      router.navigate(item.path);
    });
    nav.appendChild(a);
    return a;
  });

  const rightBox = document.createElement('div');
  rightBox.className = 'ds-header-right';
  rightBox.appendChild(createLanguageSelector({ i18n }));

  header.append(brand, nav, rightBox);

  function updateCurrentHighlight(routePath) {
    linkEls.forEach((a) => {
      const target = a.dataset.routePath;
      const isCurrent = target === '/'
        ? routePath === '/'
        : routePath === target || routePath.startsWith(`${target}/`);
      a.classList.toggle('is-current', isCurrent);
    });
  }

  router.onChange(({ path }) => updateCurrentHighlight(path));
  updateCurrentHighlight(router.current.path);

  return header;
}

/**
 * Tela de Carregamento e Recuperação de Falhas para Entrada em HYPERBODY (Cenários B e C)
 * Sem porcentagens artificiais — feedback semântico real integrado à direção de arte.
 */
export function createExperienceLoadingScreen({ i18n, onRetry, onNavigateInstitutional }) {
  const root = document.createElement('div');
  root.className = 'ds-loader';
  root.setAttribute('aria-live', 'polite');

  root.innerHTML = `
    <div class="ds-loader__inner">
      <div class="ds-loader__lens" id="dsLoaderSpinner">
        <div class="ds-loader__ring-outer"></div>
        <div class="ds-loader__ring-inner"></div>
      </div>

      <span class="ds-eyebrow" id="dsLoaderKicker"></span>
      <h2 class="ds-heading-md" id="dsLoaderTitle"></h2>
      <p class="ds-body-mono" id="dsLoaderDesc"></p>

      <div class="ds-loader__actions" id="dsLoaderActions" style="display:none"></div>
    </div>
  `;

  const spinnerEl = root.querySelector('#dsLoaderSpinner');
  const kickerEl = root.querySelector('#dsLoaderKicker');
  const titleEl = root.querySelector('#dsLoaderTitle');
  const descEl = root.querySelector('#dsLoaderDesc');
  const actionsEl = root.querySelector('#dsLoaderActions');

  let currentMode = 'hidden';

  function renderCopy() {
    if (currentMode === 'loading') {
      spinnerEl.style.display = 'grid';
      actionsEl.style.display = 'none';
      kickerEl.textContent = i18n.t('loader.kicker');
      titleEl.textContent = i18n.t('loader.title');
      descEl.textContent = i18n.t('loader.statusScene01');
    } else if (currentMode === 'error') {
      spinnerEl.style.display = 'none';
      actionsEl.style.display = 'flex';
      kickerEl.textContent = i18n.t('loader.errorKicker');
      titleEl.textContent = i18n.t('loader.errorTitle');
      descEl.textContent = i18n.t('loader.errorBody');

      actionsEl.innerHTML = '';
      const btnRetry = document.createElement('button');
      btnRetry.type = 'button';
      btnRetry.className = 'ds-btn-pill is-active';
      btnRetry.textContent = i18n.t('loader.retry');
      btnRetry.addEventListener('click', () => onRetry?.());

      const btnAbout = document.createElement('button');
      btnAbout.type = 'button';
      btnAbout.className = 'ds-btn-pill';
      btnAbout.textContent = i18n.t('nav.about');
      btnAbout.addEventListener('click', () => {
        hide();
        onNavigateInstitutional?.('/about');
      });

      const btnWork = document.createElement('button');
      btnWork.type = 'button';
      btnWork.className = 'ds-btn-pill';
      btnWork.textContent = i18n.t('nav.work');
      btnWork.addEventListener('click', () => {
        hide();
        onNavigateInstitutional?.('/work');
      });

      actionsEl.append(btnRetry, btnAbout, btnWork);
    }
  }

  function showLoading() {
    currentMode = 'loading';
    renderCopy();
    root.classList.add('is-visible');
  }

  function showError() {
    currentMode = 'error';
    renderCopy();
    root.classList.add('is-visible');
  }

  function hide() {
    currentMode = 'hidden';
    root.classList.remove('is-visible');
  }

  i18n.onChange(() => {
    if (currentMode !== 'hidden') renderCopy();
  });

  return { el: root, showLoading, showError, hide };
}