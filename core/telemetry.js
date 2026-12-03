class TelemetryStore {
  constructor() {
    this.sessionStart = performance.now();
    this.listeners = new Set();
    this.reset();
  }

  reset() {
    this.sessionStart = performance.now();
    this.stageTimeSec = {
      hero: 0,
      hand: 0,
      face: 0,
      marionette: 0,
      token: 0,
    };
    this.metrics = {
      // Ato 1: Mão / Pinch
      handCompleted: false,
      pinchCount: 0,
      handAvgSpeed: 0.35,
      handSpatialEntropy: 0.4,

      // Ato 2: Rosto / Expressão
      faceCompleted: false,
      headYawRange: 0.4,
      headPitchRange: 0.3,
      expressionPeak: 0.35,

      // Ato 3: Marionete (4 Rupturas)
      marionetteCompleted: false,
      ruptureCount: 0,
      peakAggression: 0.45,
      defensiveYanks: 0,
    };
    this.notify();
  }

  addStageTime(stageId, dtSeconds) {
    if (stageId in this.stageTimeSec) {
      this.stageTimeSec[stageId] += dtSeconds;
    }
  }

  updateMetrics(partial) {
    Object.assign(this.metrics, partial);
    this.notify();
  }

  onChange(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  notify() {
    const dna = this.computeCrystalDNA();
    this.listeners.forEach((fn) => fn(dna, this));
  }

  // Converte toda a história da sessão em parâmetros geométricos únicos para o Cristal 3D
  computeCrystalDNA() {
    const tHero = this.stageTimeSec.hero;
    const tHand = this.stageTimeSec.hand;
    const tFace = this.stageTimeSec.face;
    const tMar  = this.stageTimeSec.marionette;
    const totalActiveSec = Math.max(1, tHero + tHand + tFace + tMar);

    const m = this.metrics;

    // 1. Número de facetas radiais (5 a 11) guiado pela interação de mão e entropia na câmera
    const rawFacets = 5 + Math.round((m.handSpatialEntropy * 3.5) + Math.min(2.5, m.pinchCount * 0.25));
    const facets = Math.max(5, Math.min(11, rawFacets));

    // 2. Altura do cristal guiada pela duração da jornada (1.8 a 3.3 unidades -> ~45mm a 75mm no STL)
    const height = 1.95 + Math.min(1.30, Math.log1p(totalActiveSec / 15) * 0.58);

    // 3. Torção helicoidal (Twist) guiada pela força/agressividade na Marionete
    const twistRad = (m.peakAggression * 1.45) + (m.defensiveYanks * 0.08);

    // 4. Cristas/Ondulações orgânicas guiadas pela expressividade facial e amplitude de pescoço
    const ribAmplitude = 0.06 + Math.min(0.26, (m.expressionPeak * 0.16) + (m.headYawRange * 0.08));
    const ribFrequency = 2 + Math.round(m.headPitchRange * 4);

    // 5. Assimetria e agudeza do ápice guiadas pela proporção de tempo entre os atos
    const marRatio = tMar / totalActiveSec;
    const asymmetry = 0.04 + Math.min(0.22, m.peakAggression * 0.14 + marRatio * 0.12);
    const crownRatio = 0.22 + Math.min(0.22, (m.ruptureCount / 4) * 0.16);

    // 6. Cor digital (GLB / Web) baseada no temperamento da sessão (Calmo = Ciano/Safira, Intenso = Âmbar/Rubi)
    const hue = Math.round(205 - (m.peakAggression * 175));

    // Hash curto determinístico da sessão para batizar o arquivo
    const hashInput = [
      facets,
      height.toFixed(2),
      twistRad.toFixed(2),
      ribAmplitude.toFixed(2),
      m.pinchCount,
      m.ruptureCount,
      Math.round(totalActiveSec),
    ].join('|');

    let hash = 2166136261;
    for (let i = 0; i < hashInput.length; i++) {
      hash ^= hashInput.charCodeAt(i);
      hash = Math.imul(hash, 16777619);
    }
    const tokenCode = (hash >>> 0).toString(16).toUpperCase().padStart(8, '0').slice(0, 6);

    return {
      tokenCode,
      totalActiveSec: Math.round(totalActiveSec),
      facets,
      height,
      twistRad,
      ribAmplitude,
      ribFrequency,
      asymmetry,
      crownRatio,
      hue,
      stageTimes: { ...this.stageTimeSec },
      raw: { ...m },
    };
  }
}

export const telemetry = new TelemetryStore();