import * as THREE from 'three-raw';

function drawCoverMedia(ctx, mediaEl, mediaW, mediaH, dx, dy, dw, dh) {
  if (!mediaW || !mediaH || !dw || !dh) return;
  const mediaRatio = mediaW / mediaH;
  const boxRatio = dw / dh;

  let sx = 0;
  let sy = 0;
  let sw = mediaW;
  let sh = mediaH;

  if (mediaRatio > boxRatio) {
    sw = mediaH * boxRatio;
    sx = (mediaW - sw) * 0.5;
  } else {
    sh = mediaW / boxRatio;
    sy = (mediaH - sh) * 0.5;
  }

  ctx.drawImage(mediaEl, sx, sy, sw, sh, dx, dy, dw, dh);
}

function parseRadiusPx(borderRadiusStr, w, h) {
  const raw = parseFloat(borderRadiusStr) || 0;
  if (String(borderRadiusStr).includes('%')) {
    return (Math.min(w, h) * raw) / 100;
  }
  return Math.min(raw, Math.min(w, h) * 0.5);
}

function traceRoundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  if (r > 0 && ctx.roundRect) {
    ctx.roundRect(x, y, w, h, r);
  } else {
    ctx.rect(x, y, w, h);
  }
}

const imageCache = new Map();
export function preloadSnapshotImage(src) {
  if (!src || imageCache.has(src)) return;
  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.src = src;
  imageCache.set(src, img);
}

// Pré-aquece o poster padrão da Intro para captura instantânea
preloadSnapshotImage('./assets/PlaceholderHero.png');

/**
 * Converte a tela institucional atual em uma THREE.CanvasTexture em espaço sRGB
 * para ser deformada pelo shader Warp & Release + Chromatic Aberration.
 */
export function captureElementToTexture(rootEl) {
  const w = Math.max(2, window.innerWidth);
  const h = Math.max(2, window.innerHeight);
  const dpr = Math.min(window.devicePixelRatio || 1, 1.5);

  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(w * dpr);
  canvas.height = Math.floor(h * dpr);

  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  // 1. Fundo base da página
  const bgColor = getComputedStyle(document.body).backgroundColor || '#090a0d';
  ctx.fillStyle = bgColor;
  ctx.fillRect(0, 0, w, h);

  if (!rootEl) {
    const emptyTex = new THREE.CanvasTexture(canvas);
    emptyTex.colorSpace = THREE.SRGBColorSpace;
    return emptyTex;
  }

  // 2. Mídias de fundo (vídeo da Intro, posters ou imagens de cases)
  rootEl.querySelectorAll('video, img, .ojo-welcome__fallback').forEach((el) => {
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) <= 0.02) return;

    const rect = el.getBoundingClientRect();
    if (rect.width <= 1 || rect.height <= 1 || rect.bottom < 0 || rect.top > h) return;

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, parseFloat(style.opacity) || 1));

    if (el.tagName === 'VIDEO' && el.readyState >= 2 && el.videoWidth > 0) {
      drawCoverMedia(ctx, el, el.videoWidth, el.videoHeight, rect.left, rect.top, rect.width, rect.height);
    } else if (el.tagName === 'IMG' && el.complete && el.naturalWidth > 0) {
      drawCoverMedia(ctx, el, el.naturalWidth, el.naturalHeight, rect.left, rect.top, rect.width, rect.height);
    } else if (el.classList.contains('ojo-welcome__fallback')) {
      const match = style.backgroundImage?.match(/url\(["']?([^"')]+)["']?\)/);
      const url = match?.[1];
      if (url) {
        preloadSnapshotImage(url);
        const cached = imageCache.get(url);
        if (cached && cached.complete && cached.naturalWidth > 0) {
          ctx.filter = 'saturate(0.85) brightness(0.65)';
          drawCoverMedia(ctx, cached, cached.naturalWidth, cached.naturalHeight, rect.left, rect.top, rect.width, rect.height);
        }
      }
    }
    ctx.restore();
  });

  // 3. Overlay escuro da Intro para contraste editorial
  const overlayEl = rootEl.querySelector('.ojo-welcome__overlay');
  if (overlayEl) {
    const r = overlayEl.getBoundingClientRect();
    const grad = ctx.createLinearGradient(0, r.top, 0, r.bottom);
    grad.addColorStop(0, 'rgba(8, 9, 12, 0.68)');
    grad.addColorStop(0.48, 'rgba(8, 9, 12, 0.48)');
    grad.addColorStop(1, 'rgba(8, 9, 12, 0.82)');
    ctx.fillStyle = grad;
    ctx.fillRect(r.left, r.top, r.width, r.height);
  }

  // 4. Superfícies, cards, divisores e botões
  const boxSelectors = [
    '.ds-card',
    '.inst-client-cell',
    '.inst-mobile-banner',
    '.inst-case-stage',
    '.ds-btn-pill',
    '.ds-btn-circle__icon',
  ].join(',');

  rootEl.querySelectorAll(boxSelectors).forEach((el) => {
    const style = getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden') return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 1 || rect.height <= 1 || rect.bottom < 0 || rect.top > h) return;

    const r = parseRadiusPx(style.borderRadius, rect.width, rect.height);
    ctx.save();
    traceRoundedRect(ctx, rect.left, rect.top, rect.width, rect.height, r);

    if (style.backgroundColor && style.backgroundColor !== 'rgba(0, 0, 0, 0)' && style.backgroundColor !== 'transparent') {
      ctx.fillStyle = style.backgroundColor;
      ctx.fill();
    }

    const bw = parseFloat(style.borderTopWidth) || parseFloat(style.borderLeftWidth) || 0;
    if (bw > 0) {
      ctx.strokeStyle = style.borderTopColor || style.borderLeftColor || 'rgba(243,240,234,0.3)';
      ctx.lineWidth = bw;
      ctx.stroke();
    }

    // Ícone de seta arpão dentro dos botões circulares
    if (el.classList.contains('ds-btn-circle__icon')) {
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      const s = rect.width * 0.24;
      ctx.strokeStyle = style.color || '#f3f0ea';
      ctx.lineWidth = 1.35;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - s, cy + s * 0.22);
      ctx.lineTo(cx + s, cy + s * 0.22);
      ctx.lineTo(cx + s * 0.35, cy - s * 0.42);
      ctx.stroke();
    }

    ctx.restore();
  });

  // 5. Linha decorativa dos eyebrows (.ds-eyebrow)
  rootEl.querySelectorAll('.ds-eyebrow').forEach((el) => {
    const rect = el.getBoundingClientRect();
    if (rect.width <= 1 || rect.bottom < 0 || rect.top > h) return;
    const style = getComputedStyle(el);
    ctx.save();
    ctx.strokeStyle = style.color || 'rgba(243, 240, 234, 0.72)';
    ctx.lineWidth = 1;
    const lineW = Math.min(36, Math.max(22, w * 0.025));
    const yMid = rect.top + rect.height * 0.5;
    ctx.beginPath();
    ctx.moveTo(rect.left, yMid);
    ctx.lineTo(rect.left + lineW, yMid);
    ctx.stroke();
    ctx.restore();
  });

  // 6. Tipografia visível nas coordenadas exatas de cada linha renderizada
  const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT, null);
  let node;
  while ((node = walker.nextNode())) {
    const rawStr = node.nodeValue;
    if (!rawStr || !rawStr.trim()) continue;

    const parent = node.parentElement;
    if (!parent) continue;
    const style = getComputedStyle(parent);
    if (style.display === 'none' || style.visibility === 'hidden' || parseFloat(style.opacity) <= 0.02) continue;

    const parentRect = parent.getBoundingClientRect();
    if (parentRect.bottom < 0 || parentRect.top > h || parentRect.width <= 0) continue;

    const transform = style.textTransform;
    const renderStr =
      transform === 'uppercase'
        ? rawStr.toUpperCase()
        : transform === 'lowercase'
          ? rawStr.toLowerCase()
          : rawStr;

    ctx.save();
    ctx.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    ctx.fillStyle = style.color || '#f3f0ea';
    if ('letterSpacing' in ctx && style.letterSpacing && style.letterSpacing !== 'normal') {
      ctx.letterSpacing = style.letterSpacing;
    }

    const range = document.createRange();
    range.selectNodeContents(node);
    const lineRects = range.getClientRects();

    if (lineRects.length <= 1) {
      const r = lineRects[0] || parentRect;
      const cleanLine = renderStr.replace(/\s+/g, ' ').trim();
      if (cleanLine) {
        ctx.fillText(cleanLine, r.left, r.top + r.height * 0.78);
      }
    } else {
      // Mapeia cada linha quebrada pelo browser individualmente
      let startIdx = 0;
      const len = renderStr.length;
      for (let i = 0; i < lineRects.length && startIdx < len; i++) {
        const lr = lineRects[i];
        let endIdx = startIdx + 1;
        while (endIdx <= len) {
          range.setStart(node, startIdx);
          range.setEnd(node, endIdx);
          if (range.getClientRects().length > 1) {
            endIdx--;
            break;
          }
          endIdx++;
        }
        const sliceText = renderStr.slice(startIdx, Math.min(len, endIdx)).replace(/\s+/g, ' ').trim();
        if (sliceText) {
          ctx.fillText(sliceText, lr.left, lr.top + lr.height * 0.78);
        }
        startIdx = Math.max(startIdx + 1, endIdx);
      }
    }

    ctx.restore();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;
  texture.needsUpdate = true;
  return texture;
}