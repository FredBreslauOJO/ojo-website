import { createCircleCTA } from '../design-system/components.js';

// Quando tiver o vídeo definitivo de abertura do Index, basta apontar o caminho aqui:
const WELCOME_VIDEO_SRC = './assets/videos/thumbsHome/thumbDevenir.webm';
const WELCOME_POSTER_SRC = './assets/PlaceholderHero.png';

export function renderWelcomeIndex({
  container,
  router,
  i18n,
  eventBus,
  getPreloadState,
  onVideoSettled,
}) {
  const section = document.createElement('section');
  section.className = 'ojo-welcome';

  section.innerHTML = `
    <div class="ojo-welcome__media" aria-hidden="true">
      <div class="ojo-welcome__fallback" style="background-image: url('${WELCOME_POSTER_SRC}')"></div>
      <video
        class="ojo-welcome__video"
        id="welcomeBgVideo"
        poster="${WELCOME_POSTER_SRC}"
        muted
        loop
        playsinline
        autoplay
        preload="metadata"
      >
        <source src="${WELCOME_VIDEO_SRC}" type="video/webm" />
      </video>
      <div class="ojo-welcome__overlay"></div>
    </div>

    <div class="ojo-welcome__content">
      <span class="ds-eyebrow" data-i18n="welcome.eyebrow">${i18n.t('welcome.eyebrow')}</span>

      <h1 class="ds-display-hero ojo-welcome__headline" data-i18n="welcome.headline">${i18n.t('welcome.headline')}</h1>

      <p class="ds-body-editorial ojo-welcome__intro" data-i18n="welcome.intro">${i18n.t('welcome.intro')}</p>

      <div class="ojo-welcome__actions" id="welcomeActions"></div>

      <div class="ojo-welcome__status">
        <span class="ojo-welcome__status-dot" id="welcomeStatusDot"></span>
        <span class="ojo-welcome__status-text" id="welcomeStatusText"></span>
      </div>
    </div>
  `;

  container.appendChild(section);

  const actionsBox = section.querySelector('#welcomeActions');
  const primaryBtn = createCircleCTA({
    label: i18n.t('welcome.enterExperience'),
    i18nKey: 'welcome.enterExperience',
    onClick: () => router.navigate('/experience'),
  });

  const secondaryRow = document.createElement('div');
  secondaryRow.className = 'ojo-welcome__secondary-links';

  const btnAbout = document.createElement('a');
  btnAbout.href = router.resolveHref('/about');
  btnAbout.className = 'ds-btn-pill';
  btnAbout.dataset.i18n = 'welcome.aboutCta';
  btnAbout.textContent = i18n.t('welcome.aboutCta');
  btnAbout.addEventListener('click', (e) => {
    e.preventDefault();
    router.navigate('/about');
  });

  const btnWork = document.createElement('a');
  btnWork.href = router.resolveHref('/work');
  btnWork.className = 'ds-btn-pill';
  btnWork.dataset.i18n = 'welcome.workCta';
  btnWork.textContent = i18n.t('welcome.workCta');
  btnWork.addEventListener('click', (e) => {
    e.preventDefault();
    router.navigate('/work');
  });

  secondaryRow.append(btnAbout, btnWork);
  actionsBox.append(primaryBtn, secondaryRow);

  // Vídeo progressivo com fallback automático caso bloqueado ou ausente
  const videoEl = section.querySelector('#welcomeBgVideo');
  let settledTriggered = false;
  const notifySettled = () => {
    if (settledTriggered) return;
    settledTriggered = true;
    onVideoSettled?.();
  };

  videoEl.muted = true;
  videoEl.addEventListener('loadeddata', () => {
    videoEl.classList.add('is-ready');
    notifySettled();
  });
  videoEl.addEventListener('error', () => {
    videoEl.style.display = 'none';
    notifySettled();
  });
  videoEl.play().catch(() => notifySettled());

  // Garante que o pré-carregamento Prioridade 1 inicie mesmo se o vídeo demorar na rede
  const fallbackWarmupTimer = setTimeout(notifySettled, 1100);

  // Indicador sutil de prontidão da Scene 01 (nunca bloqueia o botão de entrada)
  const statusDot = section.querySelector('#welcomeStatusDot');
  const statusText = section.querySelector('#welcomeStatusText');

  function syncPreloadBadge(state) {
    const isReady = state === 'ready';
    statusDot.classList.toggle('is-ready', isReady);
    statusText.textContent = isReady
      ? i18n.t('welcome.preloadReady')
      : i18n.t('welcome.preloadWarming');
  }

  syncPreloadBadge(getPreloadState());

  const offPreload = eventBus.on('preload:scene01-status', ({ status }) => {
    syncPreloadBadge(status);
  });
  const offLang = i18n.onChange(() => {
    syncPreloadBadge(getPreloadState());
  });

  return () => {
    clearTimeout(fallbackWarmupTimer);
    offPreload();
    offLang();
    videoEl.pause();
  };
}