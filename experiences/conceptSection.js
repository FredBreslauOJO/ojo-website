import * as THREE from 'three';

export function createConceptExperience({ container }) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x111215);

  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
  camera.position.set(0, 0, 8);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  container.appendChild(renderer.domElement);

  const geo = new THREE.IcosahedronGeometry(1.85, 2);
  const wire = new THREE.LineSegments(
    new THREE.WireframeGeometry(geo),
    new THREE.LineBasicMaterial({ color: 0xc8b294, transparent: true, opacity: 0.22 })
  );
  scene.add(wire);

  function resize() {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  }
  window.addEventListener('resize', resize);
  resize();

  let running = false;
  const clock = new THREE.Clock();
  function loop() {
    if (!running) return;
    requestAnimationFrame(loop);
    const dt = clock.getDelta();
    wire.rotation.y += dt * 0.12;
    wire.rotation.x += dt * 0.05;
    renderer.render(scene, camera);
  }

  return {
    resume() { if (!running) { running = true; resize(); clock.getDelta(); loop(); } },
    pause() { running = false; },
  };
}