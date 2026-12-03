import * as THREE from 'three';

let cachedHeroTexture = null;
let heroPreloadPromise = null;

/**
 * Garante que a textura essencial da Scene 01 esteja 100% baixada antes de marcar sceneReady
 */
export function preloadHeroAssets() {
  if (cachedHeroTexture) return Promise.resolve(cachedHeroTexture);
  if (heroPreloadPromise) return heroPreloadPromise;

  heroPreloadPromise = new Promise((resolve, reject) => {
    const loader = new THREE.TextureLoader();
    loader.load(
      './assets/PlaceholderHero.png',
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.generateMipmaps = false;
        cachedHeroTexture = tex;
        resolve(tex);
      },
      undefined,
      (err) => {
        heroPreloadPromise = null;
        reject(new Error('HERO_ASSET_LOAD_FAILED'));
      }
    );
  });

  return heroPreloadPromise;
}

export function createHeroExperience({ container }) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xc6bfb5);

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.domElement.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;';
  container.appendChild(renderer.domElement);

  let imgAspect = 16 / 9;

  const texture = cachedHeroTexture || new THREE.TextureLoader().load('./assets/PlaceholderHero.png', (tex) => {
    if (tex.image && tex.image.width && tex.image.height) {
      imgAspect = tex.image.width / tex.image.height;
      updateCoverUVs();
      renderer.render(scene, camera);
    }
  });

  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = false;

  if (texture.image && texture.image.width && texture.image.height) {
    imgAspect = texture.image.width / texture.image.height;
  }

  const mat = new THREE.MeshBasicMaterial({ map: texture, depthTest: false, depthWrite: false });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  scene.add(quad);

  function updateCoverUVs() {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    const screenAspect = w / Math.max(1, h);

    let repeatX = 1;
    let repeatY = 1;
    if (screenAspect > imgAspect) {
      repeatY = imgAspect / screenAspect;
    } else {
      repeatX = screenAspect / imgAspect;
    }

    texture.repeat.set(repeatX, repeatY);
    texture.offset.set((1 - repeatX) * 0.5, (1 - repeatY) * 0.5);
  }

  function resize() {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    renderer.setSize(w, h);
    updateCoverUVs();
    renderer.render(scene, camera);
  }

  window.addEventListener('resize', resize);
  resize();

  let running = false;
  function loop() {
    if (!running) return;
    requestAnimationFrame(loop);
    renderer.render(scene, camera);
  }

  return {
    resume() {
      if (!running) {
        running = true;
        resize();
        loop();
      }
    },
    pause() {
      running = false;
    },
  };
}