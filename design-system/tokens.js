export const DS_TOKENS = {
  breakpoints: {
    mobileMax: 860,
    tabletMax: 1080,
  },
  grid: {
    desktopColumns: 80,
    tabletColumns: 40,
    mobileColumns: 12,
  },
  colors: {
    obsidian: '#090a0d',
    charcoal: '#12141a',
    taupe: '#cbc4ba',
    ivory: '#f3f0ea',
    amber: '#e5a970',
    cyan: '#38bdf8',
    crimson: '#fb7185',
  },
  motion: {
    fastSec: 0.18,
    baseSec: 0.30,
    slowSec: 0.56,
    cinematicSec: 0.85,
    easeOutExpo: 'expo.out',
    easeInOut: 'power2.inOut',
  },
};

/**
 * Sincroniza as variáveis mestras --u (1/80 da largura) e --vh-rows no :root
 */
export function syncMasterGridVars() {
  const vw = document.documentElement.clientWidth || window.innerWidth;
  const vh = window.innerHeight;
  const u = vw / DS_TOKENS.grid.desktopColumns;
  const vhRows = Math.max(20, Math.floor(vh / u));

  const rootStyle = document.documentElement.style;
  rootStyle.setProperty('--u', `${u}px`);
  rootStyle.setProperty('--vh-rows', String(vhRows));
}

/**
 * Regra Mobile OJO: dispositivos móveis pulam o Index/HYPERBODY e vão direto para /about.
 * Preserva notebooks com tela touch (que possuem trackpad/mouse any-pointer: fine e largura desktop).
 */
export function isMobileExperienceBypass() {
  const params = new URLSearchParams(window.location.search);
  if (params.get('forceDesktop') === '1') return false;
  if (params.get('forceMobile') === '1') return true;

  const vw = window.innerWidth;
  if (vw <= DS_TOKENS.breakpoints.mobileMax) return true;

  const hasFinePointer = window.matchMedia?.('(any-pointer: fine)').matches ?? true;
  const isMobileUA = /Android|iPhone|iPod|IEMobile|Opera Mini/i.test(navigator.userAgent || '');
  return isMobileUA && !hasFinePointer;
}

export function prefersReducedMotion() {
  return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}