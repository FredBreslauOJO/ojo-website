import {
  FilesetResolver,
  HandLandmarker,
  FaceLandmarker,
} from 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/vision_bundle.mjs';

class CameraManager {
  constructor() {
    this.stream = null;
    this.visionFileset = null;
    this.handLandmarker = null;
    this.faceLandmarker = null;
    this.videoEl = null;
    this.overlayEl = null;
    this.previewBox = null;
    this.selectEl = null;
    this.ownerBadge = null;
  }

  bindDOM({ videoEl, overlayEl, previewBox, selectEl, ownerBadge }) {
    this.videoEl = videoEl;
    this.overlayEl = overlayEl;
    this.previewBox = previewBox;
    this.selectEl = selectEl;
    this.ownerBadge = ownerBadge;

    this.selectEl?.addEventListener('change', (e) => {
      if (e.target.value) this.startStream(e.target.value);
    });
  }

  async ensureVisionWasm() {
    if (!this.visionFileset) {
      this.visionFileset = await FilesetResolver.forVisionTasks(
        'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm'
      );
    }
    return this.visionFileset;
  }

  async getHandLandmarker() {
    if (this.handLandmarker) return this.handLandmarker;
    const vision = await this.ensureVisionWasm();
    const modelAssetPath = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
    const opts = {
      baseOptions: { modelAssetPath, delegate: 'GPU' },
      runningMode: 'VIDEO',
      numHands: 1,
      minHandDetectionConfidence: 0.5,
      minHandPresenceConfidence: 0.25,
      minTrackingConfidence: 0.25,
    };
    try {
      this.handLandmarker = await HandLandmarker.createFromOptions(vision, opts);
    } catch {
      opts.baseOptions.delegate = 'CPU';
      this.handLandmarker = await HandLandmarker.createFromOptions(vision, opts);
    }
    return this.handLandmarker;
  }

  async getFaceLandmarker() {
    if (this.faceLandmarker) return this.faceLandmarker;
    const vision = await this.ensureVisionWasm();
    const modelAssetPath = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';
    const opts = {
      baseOptions: { modelAssetPath, delegate: 'GPU' },
      runningMode: 'VIDEO',
      numFaces: 1,
      outputFacialTransformationMatrixes: true,
      outputFaceBlendshapes: true,
      minFaceDetectionConfidence: 0.5,
      minFacePresenceConfidence: 0.35,
      minTrackingConfidence: 0.35,
    };
    try {
      this.faceLandmarker = await FaceLandmarker.createFromOptions(vision, opts);
    } catch {
      opts.baseOptions.delegate = 'CPU';
      this.faceLandmarker = await FaceLandmarker.createFromOptions(vision, opts);
    }
    return this.faceLandmarker;
  }

  async startStream(deviceId = null) {
    if (this.stream && !deviceId) return this.videoEl;

    const videoConstraints = {
      width: { ideal: 1280 },
      height: { ideal: 720 },
      frameRate: { ideal: 60, min: 30 },
    };
    if (deviceId) videoConstraints.deviceId = { exact: deviceId };

    let nextStream;
    try {
      nextStream = await navigator.mediaDevices.getUserMedia({ video: videoConstraints, audio: false });
    } catch {
      delete videoConstraints.frameRate;
      nextStream = await navigator.mediaDevices.getUserMedia({ video: videoConstraints, audio: false });
    }

    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = nextStream;
    this.videoEl.srcObject = nextStream;
    await this.videoEl.play();
    await this.refreshDeviceList();
    return this.videoEl;
  }

  async refreshDeviceList() {
    if (!this.selectEl) return;
    const devices = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput');
    const activeId = this.stream?.getVideoTracks()[0]?.getSettings().deviceId || '';
    this.selectEl.innerHTML = '';
    devices.forEach((d, idx) => {
      const opt = document.createElement('option');
      opt.value = d.deviceId;
      opt.textContent = d.label || `Câmera ${idx + 1}`;
      opt.selected = d.deviceId === activeId;
      this.selectEl.appendChild(opt);
    });
    this.selectEl.style.display = devices.length > 0 ? 'inline-block' : 'none';
  }

  showPreview(label = 'Captura Ativa') {
    if (this.ownerBadge) this.ownerBadge.textContent = label;
    if (this.previewBox && this.stream) this.previewBox.classList.add('visible');
  }

  hidePreview() {
    requestAnimationFrame(() => {
      const camStageActive =
        document.getElementById('sec-hand')?.classList.contains('is-running') ||
        document.getElementById('sec-face')?.classList.contains('is-running');
      if (!camStageActive) {
        if (this.previewBox) this.previewBox.classList.remove('visible');
        const ctx = this.overlayEl?.getContext('2d');
        if (ctx && this.overlayEl) ctx.clearRect(0, 0, this.overlayEl.width, this.overlayEl.height);
      }
    });
  }
}

export const cameraManager = new CameraManager();