import * as THREE from 'three';

export function createArchiveExperience({ container }) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0d0e12);

  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
  camera.position.set(0, 0.5, 9);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  container.appendChild(renderer.domElement);

  const group = new THREE.Group();
  for (let i = 0; i < 3; i++) {
    const cyl = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 0.55, 2.6 - i * 0.5, 32, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xd6b48c, wireframe: true, transparent: true, opacity: 0.14 })
    );
    cyl.position.x = (i - 1) * 2.2;
    group.add(cyl);
  }
  scene.add(group);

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
    const t = clock.getElapsedTime();
    group.rotation.y = Math.sin(t * 0.3) * 0.25;
    renderer.render(scene, camera);
  }

  return {
    resume() { if (!running) { running = true; resize(); loop(); } },
    pause() { running = false; },
  };
}