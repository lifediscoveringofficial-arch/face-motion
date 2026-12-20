// Enregistrement de la scène (le canevas affiché) en vidéo.

const TYPES = [
  'video/mp4;codecs=avc1.42E01E',
  'video/mp4;codecs=avc1',
  'video/mp4',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
];

export function recordingSupported(canvas) {
  return typeof MediaRecorder !== 'undefined' && typeof canvas.captureStream === 'function';
}

export class Recorder {
  constructor(canvas) {
    this.canvas = canvas;
    this.rec = null;
    this.chunks = [];
    this.startedAt = 0;
  }

  get active() {
    return !!this.rec && this.rec.state === 'recording';
  }

  start() {
    const stream = this.canvas.captureStream(30);
    const mimeType = TYPES.find((t) => MediaRecorder.isTypeSupported?.(t)) || '';
    this.chunks = [];
    this.rec = new MediaRecorder(stream, mimeType ? { mimeType, videoBitsPerSecond: 8_000_000 } : undefined);
    this.rec.ondataavailable = (e) => e.data && e.data.size && this.chunks.push(e.data);
    this.rec.start(250);
    this.startedAt = performance.now();
  }

  stop() {
    return new Promise((resolve) => {
      if (!this.rec) return resolve(null);
      const rec = this.rec;
      rec.onstop = () => {
        rec.stream.getTracks().forEach((t) => t.stop());
        const type = rec.mimeType || this.chunks[0]?.type || 'video/webm';
        const blob = new Blob(this.chunks, { type });
        this.rec = null;
        resolve(blob);
      };
      rec.stop();
    });
  }

  elapsed() {
    return this.active ? (performance.now() - this.startedAt) / 1000 : 0;
  }
}

export function extensionFor(blob) {
  return blob.type.includes('mp4') ? 'mp4' : 'webm';
}
