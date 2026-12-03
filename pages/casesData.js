/**
 * Estrutura de Cases preparada para futuro gerenciamento via CMS Headless.
 * Todos os campos textuais aceitam objeto bilíngue { 'pt-BR', 'en' }.
 */
export const PORTFOLIO_CASES = [
  {
    slug: 'devenir',
    year: '2026',
    client: 'OJO Originals',
    category: {
      'pt-BR': 'Instalação Imersiva & WebGL',
      en: 'Immersive Installation & WebGL',
    },
    title: {
      'pt-BR': 'Devenir · Matéria em Mutação',
      en: 'Devenir · Shifting Matter',
    },
    summary: {
      'pt-BR': 'Um estudo audiovisual sobre forma, percepção e interfaces sensoriais em ambientes reativos.',
      en: 'An audiovisual study of form, perception, and sensory interfaces within reactive environments.',
    },
    thumbVideo: './assets/videos/thumbsHome/thumbDevenir.webm',
    posterImage: './assets/PlaceholderHero.png',
    overview: {
      'pt-BR': 'Devenir investiga o limiar entre escultura física, simulação óptica e presença humana. O sistema responde em tempo real a gestos e variações espaciais para transformar luz e refração.',
      en: 'Devenir investigates the threshold between physical sculpture, optical simulation, and human presence. The system responds in real time to gestures and spatial shifts to transform light and refraction.',
    },
    deliverables: {
      'pt-BR': ['Direção Criativa', 'Shaders GLSL Customizados', 'Design Sonoro Reativo', 'Cenografia Digital'],
      en: ['Creative Direction', 'Custom GLSL Shaders', 'Reactive Sound Design', 'Digital Scenography'],
    },
  },
  {
    slug: 'kinetic-calibration',
    year: '2026',
    client: 'OJO Research Lab',
    category: {
      'pt-BR': 'Visão Computacional & Interação',
      en: 'Computer Vision & Interaction',
    },
    title: {
      'pt-BR': 'Calibração Cinética · Spatial Touch',
      en: 'Kinetic Calibration · Spatial Touch',
    },
    summary: {
      'pt-BR': 'Manipulação tridimensional sem controles físicos utilizando rastreamento óptico de mão em 60 FPS.',
      en: 'Controller-free 3D manipulation powered by 60 FPS optical hand tracking in the browser.',
    },
    thumbVideo: null,
    posterImage: './assets/PlaceholderHero.png',
    overview: {
      'pt-BR': 'Pesquisa aplicada da OJO Studio sobre filtragem adaptativa One-Euro e acoplamento de rotação palmar para manipulação intuitiva de objetos virtuais.',
      en: 'Applied OJO Studio research on adaptive One-Euro filtering and palmar rotation coupling for intuitive manipulation of virtual objects.',
    },
    deliverables: {
      'pt-BR': ['Engenharia de Visão Computacional', 'Design de Interação Espacial', 'WebGL'],
      en: ['Computer Vision Engineering', 'Spatial Interaction Design', 'WebGL'],
    },
  },
  {
    slug: 'cervical-resonance',
    year: '2025',
    client: 'Exhibition Study',
    category: {
      'pt-BR': 'Espelho Neural & Avatar',
      en: 'Neural Mirror & Avatar',
    },
    title: {
      'pt-BR': 'Ressonância Cervical',
      en: 'Cervical Resonance',
    },
    summary: {
      'pt-BR': 'Acoplamento facial e cervical em tempo real que converte microexpressões em topologia paramétrica.',
      en: 'Real-time facial and cervical coupling translating micro-expressions into parametric topology.',
    },
    thumbVideo: null,
    posterImage: './assets/PlaceholderHero.png',
    overview: {
      'pt-BR': 'Exploração de presença digital onde o olhar e a inclinação da cabeça do visitante modulam diretamente uma escultura pós-humana.',
      en: 'Exploration of digital presence where visitor gaze and head inclination directly modulate a post-human sculpture.',
    },
    deliverables: {
      'pt-BR': ['Rigging Procedural', 'Mapeamento Blendshapes', 'Direção de Arte'],
      en: ['Procedural Rigging', 'Blendshape Mapping', 'Art Direction'],
    },
  },
  {
    slug: 'the-body-fights-back',
    year: '2025',
    client: 'OJO Interactive',
    category: {
      'pt-BR': 'Física Biomecânica & Som',
      en: 'Biomechanical Physics & Sound',
    },
    title: {
      'pt-BR': 'Autonomia · O Corpo Reage',
      en: 'Autonomy · The Body Fights Back',
    },
    summary: {
      'pt-BR': 'Simulação vertebral XPBD onde uma figura suspensa resiste ativamente ao controle externo.',
      en: 'XPBD vertebral simulation in which a suspended vessel actively resists external control.',
    },
    thumbVideo: null,
    posterImage: './assets/PlaceholderHero.png',
    overview: {
      'pt-BR': 'Estudo dramático sobre agência e controle: molas críticas, limites anatômicos e síntese acústica em tempo real.',
      en: 'Dramatic study on agency and control: critically damped springs, anatomical ROM limits, and real-time acoustic synthesis.',
    },
    deliverables: {
      'pt-BR': ['Física XPBD Customizada', 'Web Audio Acústico', 'Narrativa Interativa'],
      en: ['Custom XPBD Physics', 'Acoustic Web Audio', 'Interactive Narrative'],
    },
  },
];

export function findCaseBySlug(slug) {
  return PORTFOLIO_CASES.find((c) => c.slug === slug) || null;
}