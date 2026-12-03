/**
 * OJO STUDIO · Portfólio em roleta
 *
 * Como funciona:
 * - A seção #pf-reel é alta ((N-1) passos + 1 tela) e o palco dentro dela é sticky.
 *   O scroll nativo da página move a roleta: nada de position:fixed trocando de estado.
 * - A cada frame só mudamos transform e opacity (nada de font-size ou medidas),
 *   então o navegador não recalcula layout durante o scroll.
 * - A posição exibida persegue a posição do scroll com suavização exponencial,
 *   e o loop de animação para sozinho quando a roleta assenta.
 * - Pontos de snap (CSS scroll-snap proximity) fazem o scroll assentar em um projeto.
 */

import { syncMasterGridVars, prefersReducedMotion } from '../../../design-system/tokens.js'
import { createGlobalHeader, HARPOON_ARROW_SVG } from '../../../design-system/components.js'
import { i18n } from '../../../i18n/index.js'
import { getProjects } from '../modules/portfolio.js'
import { createStaticRouter } from '../core/staticRouter.js'

const $ = (id) => document.getElementById(id)
const pad = (n) => String(n).padStart(2, '0')
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)

const STEP_VH = 0.62     // quanto de scroll (em telas) leva de um projeto ao próximo
const SMOOTH_S = 0.085   // constante de tempo da suavização (s)
const reduceMotion = prefersReducedMotion()

const els = {
  reel: $('pf-reel'),
  media: $('pf-media'),
  wheel: $('pf-wheel'),
  count: $('pf-count'),
  excerpt: $('pf-excerpt'),
  cta: $('pf-cta'),
  snaps: $('pf-snaps'),
}

/* ---------- Design system: grade, header, textos ---------- */
syncMasterGridVars()
const header = createGlobalHeader({ router: createStaticRouter('/work'), i18n })
$('pf-header').replaceWith(header)
$('pf-cta-icon').innerHTML = HARPOON_ARROW_SVG
$('pf-year').textContent = new Date().getFullYear()
i18n.translateDOM(document.body)

/* ---------- Dados ---------- */
const cache = {}
const localeOf = (lang) => (lang === 'en' ? 'en' : 'pt')

async function loadProjects(lang) {
  const loc = localeOf(lang)
  if (!cache[loc]) {
    try {
      cache[loc] = await getProjects({ publishedOnly: true, locale: loc })
    } catch (err) {
      console.warn('[portfolio] falha ao carregar projetos', err)
      cache[loc] = []
    }
  }
  return cache[loc]
}

// Imagens do Squarespace aceitam ?format=; pedimos uma versão do tamanho da tela
function sizedImage(url) {
  if (!url) return ''
  if (!/squarespace-cdn\.com/.test(url)) return url
  if (/[?&]format=\d+w/.test(url)) return url.replace(/([?&])format=\d+w/, '$1format=2500w')
  return url + (url.includes('?') ? '&' : '?') + 'format=2500w'
}

const caseHref = (p) => `portfolio/${encodeURIComponent(p.slug)}.html`

/* ---------- Estado ---------- */
let projects = []
let items = []
let imgs = []
let fit = []         // escala para caber na coluna, por item
let fs = 64          // tamanho do título ativo, em px
let stepPx = 1
let reelTop = 0
let target = 0
let pos = 0
let active = -1
let raf = 0
let lastT = 0
let swapTimer = 0

/* ---------- Montagem ---------- */
function build() {
  els.wheel.innerHTML = ''
  els.media.innerHTML = ''
  els.snaps.innerHTML = ''

  items = projects.map((p, i) => {
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'pf-wheel__item'
    b.setAttribute('role', 'listitem')
    b.dataset.i = i
    const label = document.createElement('span')
    label.textContent = p.title
    b.appendChild(label)
    els.wheel.appendChild(b)
    return b
  })

  imgs = projects.map((p) => {
    const img = document.createElement('img')
    img.className = 'pf-reel__img'
    img.alt = ''
    img.decoding = 'async'
    img.dataset.src = sizedImage(p.cover_image)
    els.media.appendChild(img)
    return img
  })

  projects.forEach(() => els.snaps.appendChild(document.createElement('i')))
}

function retitle() {
  items.forEach((b, i) => { b.firstChild.textContent = projects[i].title })
}

/* ---------- Medidas (só no load e no resize, nunca durante o scroll) ---------- */
function measure() {
  const vh = window.innerHeight
  stepPx = Math.round(vh * STEP_VH)
  els.reel.style.height = `${(Math.max(projects.length, 1) - 1) * stepPx + vh}px`
  ;[...els.snaps.children].forEach((s, i) => { s.style.top = `${i * stepPx}px` })
  reelTop = els.reel.getBoundingClientRect().top + window.scrollY

  if (!items.length) return
  fs = parseFloat(getComputedStyle(items[0]).fontSize) || 64
  const colW = els.wheel.clientWidth * 0.98
  // largura real do texto (o span interno), não da caixa do botão
  fit = items.map((b) => {
    const w = b.firstChild.offsetWidth
    return w > colW ? colW / w : 1
  })
}

/* ---------- Geometria da roleta ---------- */
// distância vertical (em px) do centro, para |d| projetos de distância
function offsetFor(a) {
  const k1 = Math.min(a, 1)
  const k2 = clamp(a - 1, 0, 1)
  const k3 = Math.max(a - 2, 0)
  return fs * (1.22 * k1 + 0.86 * k2 + 0.72 * k3)
}

function render() {
  for (let i = 0; i < items.length; i++) {
    const d = i - pos
    const a = Math.abs(d)
    const el = items[i]
    if (a > 3.4) {
      if (el.style.visibility !== 'hidden') el.style.visibility = 'hidden'
      continue
    }
    if (el.style.visibility) el.style.visibility = ''
    const s = fit[i] * (0.42 + 0.58 * Math.exp(-0.9 * a))
    const y = Math.sign(d) * offsetFor(a) - fs / 2
    const o = a < 1 ? 1 - 0.58 * a : a < 2 ? 0.42 - 0.22 * (a - 1) : Math.max(0, 0.2 - 0.14 * (a - 2))
    el.style.transform = `translate3d(0, ${y.toFixed(2)}px, 0) scale(${s.toFixed(4)})`
    el.style.opacity = o.toFixed(3)
  }

  const idx = clamp(Math.round(pos), 0, items.length - 1)
  if (idx !== active) setActive(idx)
}

/* ---------- Projeto ativo ---------- */
function loadImg(i) {
  const img = imgs[i]
  if (img && !img.src && img.dataset.src) img.src = img.dataset.src
}

let shown = -1   // imagem de fundo visível agora

function showImage(i) {
  if (i === shown) return
  if (imgs[shown]) imgs[shown].classList.remove('is-on')
  imgs[i]?.classList.add('is-on')
  shown = i
}

function setActive(i, instant = false) {
  active = i
  const p = projects[i]
  if (!p) return

  els.count.textContent = `${pad(i + 1)} / ${pad(projects.length)}`
  items.forEach((b, k) => b.toggleAttribute('aria-current', k === i))

  for (let k = i - 1; k <= i + 2; k++) loadImg(k)

  clearTimeout(swapTimer)
  const apply = () => {
    const cur = projects[active]
    // imagem, resumo e botão trocam quando a roleta para no projeto:
    // no scroll rápido, nenhuma imagem de tela cheia anima à toa
    showImage(active)
    els.excerpt.textContent = cur.excerpt || ''
    els.cta.href = caseHref(cur)
    els.cta.setAttribute('aria-label', `${i18n.t('work.viewCase')}: ${cur.title}`)
    els.excerpt.classList.remove('is-out')
    els.cta.classList.remove('is-out')
  }
  if (instant || reduceMotion) { apply(); return }
  els.excerpt.classList.add('is-out')
  els.cta.classList.add('is-out')
  swapTimer = setTimeout(apply, 170)
}

/* ---------- Loop ---------- */
function targetFromScroll() {
  return clamp((window.scrollY - reelTop) / stepPx, 0, Math.max(projects.length - 1, 0))
}

function frame(t) {
  const dt = lastT ? Math.min((t - lastT) / 1000, 0.05) : 1 / 60
  lastT = t
  if (reduceMotion) pos = target
  else pos += (target - pos) * (1 - Math.exp(-dt / SMOOTH_S))

  if (Math.abs(target - pos) < 0.0006) pos = target
  render()

  if (pos !== target) raf = requestAnimationFrame(frame)
  else { raf = 0; lastT = 0 }
}

function kick() {
  if (!raf) raf = requestAnimationFrame(frame)
}

function goTo(i) {
  window.scrollTo({ top: reelTop + clamp(i, 0, projects.length - 1) * stepPx, behavior: reduceMotion ? 'auto' : 'smooth' })
}

/* ---------- Eventos ---------- */
window.addEventListener('scroll', () => { target = targetFromScroll(); kick() }, { passive: true })

let resizeT = 0
window.addEventListener('resize', () => {
  clearTimeout(resizeT)
  resizeT = setTimeout(() => {
    syncMasterGridVars()
    measure()
    target = pos = targetFromScroll()
    render()
  }, 120)
})

els.wheel.addEventListener('click', (e) => {
  const b = e.target.closest('.pf-wheel__item')
  if (!b) return
  const i = Number(b.dataset.i)
  if (i === active) window.location.href = caseHref(projects[i])
  else goTo(i)
})

els.wheel.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') { e.preventDefault(); goTo(active + 1); items[active + 1]?.focus({ preventScroll: true }) }
  if (e.key === 'ArrowUp') { e.preventDefault(); goTo(active - 1); items[active - 1]?.focus({ preventScroll: true }) }
})

i18n.onChange(async (lang) => {
  const keep = active
  projects = await loadProjects(lang)
  if (projects.length !== items.length) { build(); measure() } else { retitle(); measure() }
  active = -1
  setActive(clamp(keep, 0, projects.length - 1), true)
  render()
})

/* ---------- Início ---------- */
projects = await loadProjects(i18n.lang)
build()
try { await document.fonts.ready } catch (_) {}
measure()
if (projects.length) {
  target = pos = targetFromScroll()
  setActive(clamp(Math.round(pos), 0, projects.length - 1), true)
  render()
  requestAnimationFrame(() => document.documentElement.classList.add('pf-snap'))
} else {
  els.cta.hidden = true
}
