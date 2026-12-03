import { OPTICAL_CONFIG } from '../core/opticalPostFX.js';
import { SCROLLBAR_PARAMS } from './curvedScrollbar.js';
import { AUDIO_CONFIG } from './uiAudio.js';

export const UI_DYNAMICS = {
  globalSceneSpeed: 1.0,
  cursorFollowSpeed: 0.42,
  ringParallaxAmount: 14,
};

const customGroupsRegistry = [];
let dynamicMountContainer = null;

export function registerDebugGroup(groupDef) {
  customGroupsRegistry.push(groupDef);
  if (dynamicMountContainer) {
    renderCustomGroup(groupDef, dynamicMountContainer);
  }
}

function injectDebugStyles() {
  if (document.getElementById('ojo-debug-panel-styles')) return;
  const style = document.createElement('style');
  style.id = 'ojo-debug-panel-styles';
  style.textContent = `
    #ojoDebugModal {
      --dbg-mono: 'azo-mono-web', 'azo-mono', ui-monospace, SFMono-Regular, Menlo, monospace;
      --dbg-display: 'Gloock', Georgia, serif;
      position: fixed;
      inset: 0;
      z-index: 9500;
      display: none;
      place-items: center;
      padding: 24px;
      background: rgba(6, 8, 12, 0.68);
      backdrop-filter: blur(12px);
      -webkit-backdrop-filter: blur(12px);
      pointer-events: auto;
      box-sizing: border-box;
    }

    #ojoDebugModal.is-open {
      display: grid;
    }

    body.ojo-debug-open,
    body.ojo-debug-open #ojoDebugModal,
    body.ojo-debug-open #ojoDebugModal * {
      cursor: default !important;
    }

    body.ojo-debug-open #ojoDebugModal button,
    body.ojo-debug-open #ojoDebugModal select,
    body.ojo-debug-open #ojoDebugModal input[type="range"],
    body.ojo-debug-open #ojoDebugModal label {
      cursor: pointer !important;
    }

    #ojoDebugModal .ojo-debug-card {
      width: min(780px, 94vw);
      max-height: 88vh;
      overflow-y: auto;
      background: rgba(13, 15, 20, 0.96);
      border: 1px solid rgba(243, 240, 234, 0.18);
      border-radius: 12px;
      padding: 22px 26px 26px;
      color: #f3f0ea;
      box-shadow: 0 28px 80px rgba(0, 0, 0, 0.72);
      box-sizing: border-box;
      scrollbar-width: thin;
    }

    #ojoDebugModal .ojo-debug-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 16px;
      border-bottom: 1px solid rgba(255, 255, 255, 0.10);
      padding-bottom: 16px;
      margin-bottom: 20px;
    }

    #ojoDebugModal .ojo-m-badge {
      display: block;
      font-family: var(--dbg-mono);
      font-size: 9px;
      letter-spacing: 0.22em;
      color: #e5a970;
      margin-bottom: 4px;
    }

    #ojoDebugModal .ojo-debug-title {
      font-family: var(--dbg-display);
      font-weight: 400;
      font-size: 22px;
      letter-spacing: 0.04em;
      margin: 0;
      color: #f3f0ea;
    }

    #ojoDebugModal .ojo-debug-header-actions {
      display: flex;
      align-items: center;
      gap: 10px;
    }

    #ojoDebugModal .ojo-debug-close {
      width: 34px;
      height: 34px;
      border-radius: 50%;
      border: 1px solid rgba(243, 240, 234, 0.32);
      background: rgba(255, 255, 255, 0.04);
      color: #f3f0ea;
      font-size: 13px;
      display: grid;
      place-items: center;
      padding: 0;
      transition: all 0.2s ease;
    }

    #ojoDebugModal .ojo-debug-close:hover {
      background: #f3f0ea;
      color: #0d0f13;
      border-color: #f3f0ea;
    }

    #ojoDebugModal .ojo-debug-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 22px;
    }

    #ojoDebugModal .ojo-debug-col {
      display: flex;
      flex-direction: column;
      gap: 16px;
    }

    #ojoDebugModal .ojo-m-section {
      background: rgba(255, 255, 255, 0.03);
      border: 1px solid rgba(255, 255, 255, 0.08);
      border-radius: 8px;
      padding: 14px 16px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    #ojoDebugModal .ojo-m-kicker {
      display: block;
      font-family: var(--dbg-mono);
      font-size: 9px;
      letter-spacing: 0.2em;
      color: rgba(255, 255, 255, 0.48);
      margin-bottom: 2px;
    }

    #ojoDebugModal .ojo-cam-row {
      display: grid;
      grid-template-columns: 1fr auto;
      gap: 8px;
      align-items: center;
    }

    #ojoDebugModal .ojo-dbg-select {
      display: block !important;
      width: 100%;
      height: 32px;
      padding: 0 10px;
      border-radius: 6px;
      border: 1px solid rgba(243, 240, 234, 0.26);
      background: #141720;
      color: #f3f0ea;
      font-family: var(--dbg-mono);
      font-size: 9.5px;
      letter-spacing: 0.06em;
      outline: none;
    }

    #ojoDebugModal .ojo-dbg-btn-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 8px;
    }

    #ojoDebugModal .ojo-dbg-ctrl {
      display: flex;
      flex-direction: column;
      gap: 5px;
      font-family: var(--dbg-mono);
      font-size: 9px;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      color: rgba(243, 240, 234, 0.82);
    }

    #ojoDebugModal .ojo-dbg-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }

    #ojoDebugModal .ojo-dbg-row strong {
      color: #e5a970;
      font-weight: 500;
    }

    #ojoDebugModal .ojo-dbg-ctrl input[type="range"] {
      -webkit-appearance: none;
      appearance: none;
      width: 100%;
      height: 2px;
      background: rgba(255, 255, 255, 0.18);
      border-radius: 99px;
      outline: none;
      margin: 4px 0;
    }

    #ojoDebugModal .ojo-dbg-ctrl input[type="range"]::-webkit-slider-thumb {
      -webkit-appearance: none;
      appearance: none;
      width: 12px;
      height: 12px;
      border-radius: 50%;
      background: #f3f0ea;
      border: none;
    }

    #ojoDebugModal .ojo-dbg-btn {
      width: 100%;
      min-height: 32px;
      padding: 7px 12px;
      background: rgba(255, 255, 255, 0.05);
      border: 1px solid rgba(243, 240, 234, 0.28);
      color: #f3f0ea;
      border-radius: 99px;
      font-family: var(--dbg-mono);
      font-size: 8.5px;
      letter-spacing: 0.13em;
      text-transform: uppercase;
      text-align: center;
      transition: all 0.2s ease;
    }

    #ojoDebugModal .ojo-dbg-btn.ojo-btn-inline {
      width: auto;
      white-space: nowrap;
      padding: 7px 14px;
    }

    #ojoDebugModal .ojo-dbg-btn:hover {
      background: rgba(255, 255, 255, 0.14);
      border-color: #ffffff;
    }

    #ojoDebugModal .ojo-dbg-btn.is-active {
      border-color: #38bdf8;
      color: #38bdf8;
      background: rgba(56, 189, 248, 0.14);
    }

    @media (max-width: 780px) {
      #ojoDebugModal .ojo-debug-grid {
        grid-template-columns: 1fr;
      }
    }
  `;
  document.head.appendChild(style);
}

function renderCustomGroup(groupDef, parentEl) {
  const block = document.createElement('div');
  block.className = 'ojo-m-section';
  block.innerHTML = `<span class="ojo-m-kicker">${groupDef.title}</span>`;

  (groupDef.controls || []).forEach((ctrl) => {
    const wrap = document.createElement('label');
    wrap.className = 'ojo-dbg-ctrl';
    const valFormatted = ctrl.format ? ctrl.format(ctrl.target[ctrl.key]) : ctrl.target[ctrl.key];

    wrap.innerHTML = `
      <div class="ojo-dbg-row">
        <span>${ctrl.label}</span>
        <strong>${valFormatted}</strong>
      </div>
      <input
        type="range"
        min="${ctrl.min}"
        max="${ctrl.max}"
        step="${ctrl.step}"
        value="${ctrl.target[ctrl.key]}"
      />
    `;

    const inp = wrap.querySelector('input');
    const strong = wrap.querySelector('strong');
    inp.addEventListener('input', () => {
      const v = Number(inp.value);
      ctrl.target[ctrl.key] = v;
      strong.textContent = ctrl.format ? ctrl.format(v) : String(v);
      ctrl.onChange?.(v);
    });

    block.appendChild(wrap);
  });

  parentEl.appendChild(block);
}

export function mountDebugPanel({ host, eventBus, cameraManager, devGridEl }) {
  injectDebugStyles();
  document.getElementById('ojoDebugModal')?.remove();

  const overlay = document.createElement('aside');
  overlay.id = 'ojoDebugModal';
  overlay.hidden = true;
  overlay.style.display = 'none';
  overlay.setAttribute('aria-hidden', 'true');

  overlay.innerHTML = `
    <div class="ojo-debug-card" role="dialog" aria-label="Painel Técnico OJO">
      <header class="ojo-debug-header">
        <div>
          <span class="ojo-m-badge">DEV CONSOLE · PRESSIONE [M] OU [ESC] PARA FECHAR</span>
          <h2 class="ojo-debug-title">System & Calibration</h2>
        </div>
        <div class="ojo-debug-header-actions">
          <button type="button" class="ojo-dbg-btn ojo-btn-inline" id="btnCopyDebugPreset">
            Copiar Preset JSON
          </button>
          <button type="button" class="ojo-debug-close" id="btnCloseDebugModal" title="Fechar [M / Esc]">
            ✕
          </button>
        </div>
      </header>

      <div class="ojo-debug-grid">
        <!-- COLUNA 1: CÂMERA, ÁUDIO & VELOCIDADE -->
        <div class="ojo-debug-col">
          <div class="ojo-m-section">
            <span class="ojo-m-kicker">CAMERA & INPUT STREAM</span>
            <div class="ojo-cam-row">
              <select id="uiCameraSelect" class="ojo-dbg-select" title="Selecionar câmera">
                <option value="">Câmera inativa (clique em Conectar)</option>
              </select>
              <button type="button" class="ojo-dbg-btn ojo-btn-inline" id="btnInitCamDebug">
                Conectar
              </button>
            </div>
            <div class="ojo-dbg-btn-grid">
              <button type="button" class="ojo-dbg-btn" id="btnToggleCamPip">
                Janela PiP: Auto
              </button>
              <button type="button" class="ojo-dbg-btn" id="btnToggleGrid80">
                Grid Guia (80u): Oculta [G]
              </button>
              <button type="button" class="ojo-dbg-btn" id="btnToggleLegacyHud">
                HUD Interno Cenas: Oculto
              </button>
              <button type="button" class="ojo-dbg-btn ${OPTICAL_CONFIG.fallbackFadeOnly ? 'is-active' : ''}" id="btnToggleFallback">
                Fallback Fade: ${OPTICAL_CONFIG.fallbackFadeOnly ? 'Ativo' : 'Off'}
              </button>
            </div>
          </div>

          <div class="ojo-m-section">
            <span class="ojo-m-kicker">AUDIO · UI & TRANSITIONS</span>

            <label class="ojo-dbg-ctrl">
              <div class="ojo-dbg-row">
                <span>Volume Transição (Rotas & Cenas)</span>
                <strong id="valAudioTrans">${Math.round(AUDIO_CONFIG.transitionVolume * 100)}%</strong>
              </div>
              <input type="range" id="rngAudioTrans" min="0" max="1.5" step="0.05" value="${AUDIO_CONFIG.transitionVolume}" />
            </label>

            <label class="ojo-dbg-ctrl">
              <div class="ojo-dbg-row">
                <span>Volume Slider (Hover/Click)</span>
                <strong id="valAudioHover">${Math.round(AUDIO_CONFIG.sliderHoverVolume * 100)}%</strong>
              </div>
              <input type="range" id="rngAudioHover" min="0" max="1.5" step="0.05" value="${AUDIO_CONFIG.sliderHoverVolume}" />
            </label>
          </div>

          <div class="ojo-m-section">
            <span class="ojo-m-kicker">VELOCIDADE & FÍSICA DOS ELEMENTOS</span>

            <label class="ojo-dbg-ctrl">
              <div class="ojo-dbg-row">
                <span>Velocidade Global Cenas</span>
                <strong id="valSceneSpeed">${UI_DYNAMICS.globalSceneSpeed.toFixed(2)}x</strong>
              </div>
              <input type="range" id="rngSceneSpeed" min="0.1" max="2.5" step="0.05" value="${UI_DYNAMICS.globalSceneSpeed}" />
            </label>

            <label class="ojo-dbg-ctrl">
              <div class="ojo-dbg-row">
                <span>Resposta do Cursor</span>
                <strong id="valCursorSpeed">${UI_DYNAMICS.cursorFollowSpeed.toFixed(2)}</strong>
              </div>
              <input type="range" id="rngCursorSpeed" min="0.08" max="1.0" step="0.02" value="${UI_DYNAMICS.cursorFollowSpeed}" />
            </label>

            <label class="ojo-dbg-ctrl">
              <div class="ojo-dbg-row">
                <span>Paralaxe dos Anéis</span>
                <strong id="valRingParallax">${UI_DYNAMICS.ringParallaxAmount}px</strong>
              </div>
              <input type="range" id="rngRingParallax" min="0" max="48" step="1" value="${UI_DYNAMICS.ringParallaxAmount}" />
            </label>

            <label class="ojo-dbg-ctrl">
              <div class="ojo-dbg-row">
                <span>Mola Principal Scrollbar</span>
                <strong id="valScrollOmega">${SCROLLBAR_PARAMS.mainOmega.toFixed(1)}</strong>
              </div>
              <input type="range" id="rngScrollOmega" min="3.0" max="24.0" step="0.5" value="${SCROLLBAR_PARAMS.mainOmega}" />
            </label>

            <label class="ojo-dbg-ctrl">
              <div class="ojo-dbg-row">
                <span>Mola de Eco Scrollbar</span>
                <strong id="valScrollEcho">${SCROLLBAR_PARAMS.echoOmega.toFixed(1)}</strong>
              </div>
              <input type="range" id="rngScrollEcho" min="1.5" max="16.0" step="0.5" value="${SCROLLBAR_PARAMS.echoOmega}" />
            </label>
          </div>

          <div id="ojoCustomDebugSlot"></div>
        </div>

        <!-- COLUNA 2: WARP & RELEASE (GLOBAL) + CURSOR RIPPLE -->
        <div class="ojo-debug-col">
          <div class="ojo-m-section">
            <span class="ojo-m-kicker">WARP & RELEASE · PÁGINAS & CENAS</span>

            <label class="ojo-dbg-ctrl">
              <div class="ojo-dbg-row">
                <span>Duração</span>
                <strong id="valTransDuration">${OPTICAL_CONFIG.durationMs}ms</strong>
              </div>
              <input type="range" id="rngTransDuration" min="320" max="950" step="10" value="${OPTICAL_CONFIG.durationMs}" />
            </label>

            <label class="ojo-dbg-ctrl">
              <div class="ojo-dbg-row">
                <span>Intensidade Warp</span>
                <strong id="valWarpInt">${OPTICAL_CONFIG.warpIntensity.toFixed(2)}</strong>
              </div>
              <input type="range" id="rngWarpInt" min="0" max="1.4" step="0.02" value="${OPTICAL_CONFIG.warpIntensity}" />
            </label>

            <label class="ojo-dbg-ctrl">
              <div class="ojo-dbg-row">
                <span>Curvatura Lente</span>
                <strong id="valCurvature">${OPTICAL_CONFIG.curvature.toFixed(2)}</strong>
              </div>
              <input type="range" id="rngCurvature" min="0.2" max="2.0" step="0.05" value="${OPTICAL_CONFIG.curvature}" />
            </label>

            <label class="ojo-dbg-ctrl">
              <div class="ojo-dbg-row">
                <span>Zoom Óptico</span>
                <strong id="valZoomAmt">${OPTICAL_CONFIG.zoomAmount.toFixed(2)}</strong>
              </div>
              <input type="range" id="rngZoomAmt" min="0" max="0.24" step="0.01" value="${OPTICAL_CONFIG.zoomAmount}" />
            </label>

            <label class="ojo-dbg-ctrl">
              <div class="ojo-dbg-row">
                <span>Aberração Cromática</span>
                <strong id="valChromaAmt">${OPTICAL_CONFIG.chromaAmount.toFixed(2)}</strong>
              </div>
              <input type="range" id="rngChromaAmt" min="0" max="1.5" step="0.02" value="${OPTICAL_CONFIG.chromaAmount}" />
            </label>

            <label class="ojo-dbg-ctrl">
              <div class="ojo-dbg-row">
                <span>Profundidade Texto Z</span>
                <strong id="valTextDepthZ">${OPTICAL_CONFIG.textDepthZ}px</strong>
              </div>
              <input type="range" id="rngTextDepthZ" min="0" max="300" step="5" value="${OPTICAL_CONFIG.textDepthZ}" />
            </label>

            <button type="button" class="ojo-dbg-btn" id="btnTestWarpNow" style="margin-top:4px;">
              Testar Transição Agora ↻
            </button>
          </div>

          <div class="ojo-m-section">
            <span class="ojo-m-kicker">CURSOR RIPPLE · INTERFERÊNCIA</span>

            <label class="ojo-dbg-ctrl">
              <div class="ojo-dbg-row">
                <span>Área de Efeito</span>
                <strong id="valRippleRadius">${OPTICAL_CONFIG.rippleRadiusPx}px</strong>
              </div>
              <input type="range" id="rngRippleRadius" min="20" max="200" step="2" value="${OPTICAL_CONFIG.rippleRadiusPx}" />
            </label>

            <label class="ojo-dbg-ctrl">
              <div class="ojo-dbg-row">
                <span>Qtd. de Distorção</span>
                <strong id="valRippleStrength">${OPTICAL_CONFIG.rippleStrength.toFixed(2)}</strong>
              </div>
              <input type="range" id="rngRippleStrength" min="0" max="1.5" step="0.02" value="${OPTICAL_CONFIG.rippleStrength}" />
            </label>

            <label class="ojo-dbg-ctrl">
              <div class="ojo-dbg-row">
                <span>Reverberação</span>
                <strong id="valRippleReverb">${OPTICAL_CONFIG.rippleReverb.toFixed(2)}</strong>
              </div>
              <input type="range" id="rngRippleReverb" min="0" max="0.98" step="0.02" value="${OPTICAL_CONFIG.rippleReverb}" />
            </label>
          </div>
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(overlay);
  dynamicMountContainer = overlay.querySelector('#ojoCustomDebugSlot');
  customGroupsRegistry.forEach((g) => renderCustomGroup(g, dynamicMountContainer));

  let isOpen = false;

  function setOpen(nextState) {
    isOpen = Boolean(nextState);
    overlay.hidden = !isOpen;
    overlay.style.display = isOpen ? 'grid' : 'none';
    overlay.classList.toggle('is-open', isOpen);
    overlay.setAttribute('aria-hidden', String(!isOpen));
    document.body.classList.toggle('ojo-debug-open', isOpen);
    host?.classList.toggle('is-debug-open', isOpen);
  }

  function toggleOpen() {
    setOpen(!isOpen);
  }

  function bindSlider(inputId, labelId, targetObj, key, formatFn, onChange) {
    const inp = overlay.querySelector(`#${inputId}`);
    const lbl = overlay.querySelector(`#${labelId}`);
    if (!inp || !lbl) return;
    inp.addEventListener('input', () => {
      const v = Number(inp.value);
      targetObj[key] = v;
      lbl.textContent = formatFn(v);
      onChange?.(v);
    });
  }

  bindSlider('rngAudioTrans', 'valAudioTrans', AUDIO_CONFIG, 'transitionVolume', (v) => `${Math.round(v * 100)}%`);
  bindSlider('rngAudioHover', 'valAudioHover', AUDIO_CONFIG, 'sliderHoverVolume', (v) => `${Math.round(v * 100)}%`);

  bindSlider('rngSceneSpeed', 'valSceneSpeed', UI_DYNAMICS, 'globalSceneSpeed', (v) => `${v.toFixed(2)}x`, (v) => {
    eventBus.emit('debug:speedChange', { speed: v });
  });
  bindSlider('rngCursorSpeed',  'valCursorSpeed',  UI_DYNAMICS,      'cursorFollowSpeed',  (v) => v.toFixed(2));
  bindSlider('rngRingParallax', 'valRingParallax', UI_DYNAMICS,      'ringParallaxAmount', (v) => `${v}px`);
  bindSlider('rngScrollOmega',  'valScrollOmega',  SCROLLBAR_PARAMS, 'mainOmega',          (v) => v.toFixed(1));
  bindSlider('rngScrollEcho',   'valScrollEcho',   SCROLLBAR_PARAMS, 'echoOmega',          (v) => v.toFixed(1));

  bindSlider('rngTransDuration',  'valTransDuration',  OPTICAL_CONFIG, 'durationMs',     (v) => `${v}ms`);
  bindSlider('rngWarpInt',        'valWarpInt',        OPTICAL_CONFIG, 'warpIntensity',  (v) => v.toFixed(2));
  bindSlider('rngCurvature',      'valCurvature',      OPTICAL_CONFIG, 'curvature',      (v) => v.toFixed(2));
  bindSlider('rngZoomAmt',        'valZoomAmt',        OPTICAL_CONFIG, 'zoomAmount',     (v) => v.toFixed(2));
  bindSlider('rngChromaAmt',      'valChromaAmt',      OPTICAL_CONFIG, 'chromaAmount',   (v) => v.toFixed(2));
  bindSlider('rngTextDepthZ',     'valTextDepthZ',     OPTICAL_CONFIG, 'textDepthZ',     (v) => `${v}px`);
  bindSlider('rngRippleRadius',   'valRippleRadius',   OPTICAL_CONFIG, 'rippleRadiusPx', (v) => `${v}px`);
  bindSlider('rngRippleStrength', 'valRippleStrength', OPTICAL_CONFIG, 'rippleStrength', (v) => v.toFixed(2));
  bindSlider('rngRippleReverb',   'valRippleReverb',   OPTICAL_CONFIG, 'rippleReverb',   (v) => v.toFixed(2));

  const btnInitCam = overlay.querySelector('#btnInitCamDebug');
  btnInitCam.addEventListener('click', async () => {
    if (!cameraManager) return;
    btnInitCam.textContent = 'Abrindo...';
    try {
      await cameraManager.startStream();
      cameraManager.showPreview('CALIBRAÇÃO · CAM');
      btnInitCam.textContent = 'Ativa ✓';
      btnInitCam.classList.add('is-active');
    } catch (err) {
      btnInitCam.textContent = 'Erro';
      console.error('Erro ao iniciar câmera pelo painel [M]:', err);
    }
  });

  let forcePipVisible = false;
  overlay.querySelector('#btnToggleCamPip').addEventListener('click', (e) => {
    forcePipVisible = !forcePipVisible;
    const pipEl = document.getElementById('sharedCamBox');
    if (pipEl) pipEl.classList.toggle('visible', forcePipVisible);
    e.currentTarget.classList.toggle('is-active', forcePipVisible);
    e.currentTarget.textContent = forcePipVisible ? 'Janela PiP: Visível' : 'Janela PiP: Auto';
  });

  const btnGrid80 = overlay.querySelector('#btnToggleGrid80');
  function toggleDebugGrid() {
    if (!devGridEl) return;
    const visible = devGridEl.classList.toggle('visible');
    btnGrid80.classList.toggle('is-active', visible);
    btnGrid80.textContent = visible ? 'Grid Guia (80u): Visível [G]' : 'Grid Guia (80u): Oculta [G]';
  }
  btnGrid80.addEventListener('click', toggleDebugGrid);

  overlay.querySelector('#btnToggleLegacyHud').addEventListener('click', (e) => {
    const active = document.body.classList.toggle('show-legacy-hud');
    e.currentTarget.classList.toggle('is-active', active);
    e.currentTarget.textContent = active ? 'HUD Interno Cenas: Visível' : 'HUD Interno Cenas: Oculto';
  });

  overlay.querySelector('#btnToggleFallback').addEventListener('click', (e) => {
    OPTICAL_CONFIG.fallbackFadeOnly = !OPTICAL_CONFIG.fallbackFadeOnly;
    e.currentTarget.classList.toggle('is-active', OPTICAL_CONFIG.fallbackFadeOnly);
    e.currentTarget.textContent = `Fallback Fade: ${OPTICAL_CONFIG.fallbackFadeOnly ? 'Ativo' : 'Off'}`;
  });

  overlay.querySelector('#btnTestWarpNow').addEventListener('click', () => {
    setOpen(false);
    setTimeout(() => eventBus.emit('ui:testTransition'), 60);
  });

  overlay.querySelector('#btnCopyDebugPreset').addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    const snapshot = {
      OPTICAL_CONFIG: { ...OPTICAL_CONFIG },
      UI_DYNAMICS: { ...UI_DYNAMICS },
      AUDIO_CONFIG: { ...AUDIO_CONFIG },
      SCROLLBAR_PARAMS: {
        mainOmega: SCROLLBAR_PARAMS.mainOmega,
        echoOmega: SCROLLBAR_PARAMS.echoOmega,
      },
    };
    try {
      await navigator.clipboard.writeText(JSON.stringify(snapshot, null, 2));
      btn.textContent = 'Copiado ✓';
      setTimeout(() => { btn.textContent = 'Copiar Preset JSON'; }, 1400);
    } catch {
      console.log('OJO Preset Snapshot:', snapshot);
    }
  });

  overlay.querySelector('#btnCloseDebugModal').addEventListener('click', () => setOpen(false));
  overlay.addEventListener('pointerdown', (e) => {
    if (e.target === overlay) setOpen(false);
  });

  window.addEventListener('keydown', (e) => {
    const el = e.target;
    const isTypingText =
      el?.tagName === 'TEXTAREA' ||
      el?.isContentEditable ||
      (el?.tagName === 'INPUT' && !['range', 'button', 'checkbox', 'radio'].includes(el.type));

    if (isTypingText) {
      if (e.key === 'Escape' && isOpen) setOpen(false);
      return;
    }

    if (e.code === 'KeyM' || e.key === 'm' || e.key === 'M') {
      e.preventDefault();
      if (document.activeElement && document.activeElement !== document.body) {
        document.activeElement.blur?.();
      }
      toggleOpen();
    } else if (e.code === 'KeyG' || e.key === 'g' || e.key === 'G') {
      toggleDebugGrid();
    } else if (e.key === 'Escape' && isOpen) {
      e.preventDefault();
      setOpen(false);
    }
  });

  return { toggleOpen, setOpen };
}