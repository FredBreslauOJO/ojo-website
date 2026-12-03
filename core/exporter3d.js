import * as THREE from 'three';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Exporta malha fechada (Watertight) em STL Binário pronta para Cura / Bambu Studio / PrusaSlicer.
 * Converte de Y-up (Three.js) para Z-up (mesa de impressão Z=0) e escala para milímetros reais.
 */
export function downloadPrintableSTL(sourceMesh, filename = 'token_cristal.stl', scaleMm = 24) {
  const geoClone = sourceMesh.geometry.clone();
  geoClone.scale(scaleMm, scaleMm, scaleMm);
  // Rotaciona +90° em X: a base plana Y=0 vira Z=0 (colada na mesa de impressão) e o topo aponta para +Z!
  geoClone.rotateX(Math.PI / 2);
  geoClone.computeVertexNormals();

  const tempMesh = new THREE.Mesh(geoClone);
  const exporter = new STLExporter();
  const stlBuffer = exporter.parse(tempMesh, { binary: true });
  const blob = new Blob([stlBuffer], { type: 'application/octet-stream' });
  triggerDownload(blob, filename);
  geoClone.dispose();
}

export function downloadDigitalGLB(object3D, filename = 'token_cristal.glb') {
  const exporter = new GLTFExporter();
  exporter.parse(
    object3D,
    (glbBuffer) => {
      const blob = new Blob([glbBuffer], { type: 'model/gltf-binary' });
      triggerDownload(blob, filename);
    },
    (err) => console.error('Erro ao exportar GLB:', err),
    { binary: true }
  );
}