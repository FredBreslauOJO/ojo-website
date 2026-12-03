import { i18n } from '../i18n/index.js';

export const UI_CHAPTERS = [
  {
    index: 0,
    num: '01',
    id: 'hero',
    i18nPrefix: 'chapters.c01',
    theme: 'light',
    ctaAction: 'next',
    ringScale: 1.0,
    featuredCase: {
      slug: 'devenir',
      thumbVideo: './assets/videos/thumbsHome/thumbDevenir.webm',
      thumbImage: null,
    },
  },
  {
    index: 1,
    num: '02',
    id: 'concept',
    i18nPrefix: 'chapters.c02',
    theme: 'dark',
    ctaAction: 'next',
    ringScale: 0.88,
    featuredCase: {
      slug: 'devenir',
      thumbVideo: null,
      thumbImage: null,
    },
  },
  {
    index: 2,
    num: '03',
    id: 'hand',
    i18nPrefix: 'chapters.c03',
    theme: 'dark',
    ctaAction: 'proxy:#btnHandCam',
    secondaryActions: [
      { i18nKey: 'chapters.c03.secCalib', proxy: '#btnHandCalib' },
      { i18nKey: 'chapters.c03.secSkip', proxy: '#btnHandSkip' },
    ],
    liveMetricSelector: '#handAlignedCount',
    liveMetricKey: 'chapters.c03.metric',
    ringScale: 1.08,
    featuredCase: {
      slug: 'kinetic-calibration',
      thumbVideo: null,
      thumbImage: null,
    },
  },
  {
    index: 3,
    num: '04',
    id: 'face',
    i18nPrefix: 'chapters.c04',
    theme: 'dark',
    ctaAction: 'proxy:#btnFaceCam',
    secondaryActions: [
      { i18nKey: 'chapters.c04.secCalib', proxy: '#btnFaceCalib' },
      { i18nKey: 'chapters.c04.secSkip', proxy: '#btnFaceSkip' },
    ],
    liveMetricSelector: '#faceSyncPct',
    liveMetricKey: 'chapters.c04.metric',
    ringScale: 0.94,
    featuredCase: {
      slug: 'cervical-resonance',
      thumbVideo: null,
      thumbImage: null,
    },
  },
  {
    index: 4,
    num: '05',
    id: 'marionette',
    i18nPrefix: 'chapters.c05',
    theme: 'dark',
    ctaAction: 'proxy:#btnMarAudio',
    secondaryActions: [
      { i18nKey: 'chapters.c05.secForce', proxy: '#btnMarForce' },
      { i18nKey: 'chapters.c05.secReset', proxy: '#btnMarReset' },
    ],
    liveMetricSelector: '#marRuptureNum',
    liveMetricKey: 'chapters.c05.metric',
    ringScale: 1.04,
    featuredCase: {
      slug: 'the-body-fights-back',
      thumbVideo: null,
      thumbImage: null,
    },
  },
  {
    index: 5,
    num: '06',
    id: 'archive',
    i18nPrefix: 'chapters.c06',
    theme: 'dark',
    ctaAction: 'next',
    ringScale: 0.80,
    featuredCase: {
      slug: 'devenir',
      thumbVideo: null,
      thumbImage: null,
    },
  },
  {
    index: 6,
    num: '07',
    id: 'token',
    i18nPrefix: 'chapters.c07',
    theme: 'dark',
    ctaAction: 'proxy:#btnExportSTL',
    secondaryActions: [
      { i18nKey: 'chapters.c07.secGlb', proxy: '#btnExportGLB' },
      { i18nKey: 'chapters.c07.secSim', proxy: '#btnRandomizeDNA' },
    ],
    liveMetricSelector: '#uiTokenCode',
    liveMetricKey: 'chapters.c07.metric',
    ringScale: 0.96,
    featuredCase: {
      slug: 'devenir',
      thumbVideo: null,
      thumbImage: null,
    },
  },
  {
    index: 7,
    num: '08',
    id: 'footer',
    i18nPrefix: 'chapters.c08',
    theme: 'dark',
    hideEditorialHud: true,
    ctaAction: 'next',
    ringScale: 0.64,
    featuredCase: null,
  },
];

export function resolveLocalizedChapter(rawCh) {
  const p = rawCh.i18nPrefix;
  return {
    ...rawCh,
    hoverLabel: i18n.t(`${p}.hoverLabel`),
    eyebrow: i18n.t(`${p}.eyebrow`),
    title: i18n.t(`${p}.title`),
    body: rawCh.hideEditorialHud ? '' : i18n.t(`${p}.body`),
    ctaLabel: rawCh.hideEditorialHud ? '' : i18n.t(`${p}.ctaLabel`),
    secondaryActions: (rawCh.secondaryActions || []).map((a) => ({
      ...a,
      label: i18n.t(a.i18nKey),
    })),
    liveMetricTemplate: rawCh.liveMetricKey ? i18n.t(rawCh.liveMetricKey) : '',
    featuredCase: rawCh.featuredCase
      ? {
          ...rawCh.featuredCase,
          title: i18n.t(`${p}.caseTitle`),
          body: i18n.t(`${p}.caseBody`),
          cta: i18n.t(`${p}.caseCta`),
        }
      : null,
  };
}

export const UI_FOOTER_CONFIG = {
  headline: 'DESIGNING INTERFACES FOR AUGMENTED SENSES.',
  email: 'hello@ojo.studio',
  columns: [
    {
      title: 'HYPERBODY CHAPTERS',
      links: [
        { label: '01 · A Hyper Body', navIndex: 0 },
        { label: '03 · Spatial Touch', navIndex: 2 },
        { label: '04 · Neural Mirror', navIndex: 3 },
        { label: '05 · Autonomy', navIndex: 4 },
        { label: '07 · Memory Crystal', navIndex: 6 },
      ],
    },
    {
      title: 'OJO STUDIO',
      links: [
        { route: '/', i18nKey: 'nav.home' },
        { route: '/about', i18nKey: 'nav.about' },
        { route: '/work', i18nKey: 'nav.work' },
        { route: '/contact', i18nKey: 'nav.contact' },
      ],
    },
    {
      title: 'CONNECT',
      links: [
        { label: 'Instagram ↗', href: 'https://instagram.com' },
        { label: 'LinkedIn ↗', href: 'https://linkedin.com' },
        { label: 'Vimeo ↗', href: 'https://vimeo.com' },
        { label: 'GitHub ↗', href: 'https://github.com/FredBreslauOJO/OJOwebsite-HOME' },
      ],
    },
  ],
  copyright: '© 2026 OJO STUDIO · ALL RIGHTS RESERVED',
};