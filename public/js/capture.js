// Captura a própria aba para enxergar o vídeo do YouTube.
// Nada é gravado nem enviado, os quadros ficam apenas na memória.

export class ScreenReader {
  constructor(stage) {
    this.stage = stage;
    this.canvas = document.createElement('canvas');
    this.context = this.canvas.getContext('2d', { willReadFrequently: true });
    this.video = document.createElement('video');
    this.video.muted = true;
    this.video.playsInline = true;
    this.stream = null;
  }

  static get supported() {
    return Boolean(navigator.mediaDevices?.getDisplayMedia);
  }

  get active() {
    return Boolean(this.stream);
  }

  async start(onEnd) {
    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: { frameRate: 30, displaySurface: 'browser' },
      audio: false,
      preferCurrentTab: true,
      selfBrowserSurface: 'include',
    });
    const [track] = stream.getVideoTracks();
    const surface = track.getSettings().displaySurface;
    if (surface && surface !== 'browser') {
      track.stop();
      throw new Error('Escolha a opção desta aba na janela de compartilhamento.');
    }
    this.cropped = false;
    if (window.CropTarget && track.cropTo) {
      try {
        await track.cropTo(await window.CropTarget.fromElement(this.stage));
        this.cropped = true;
      } catch {
        track.stop();
        throw new Error('Escolha a opção desta aba na janela de compartilhamento.');
      }
    }
    track.addEventListener('ended', () => {
      this.stop();
      onEnd?.();
    });
    this.stream = stream;
    this.video.srcObject = stream;
    await this.video.play();
  }

  stop() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.video.srcObject = null;
  }

  frame() {
    const { videoWidth: vw, videoHeight: vh } = this.video;
    if (!this.stream || !vw || !vh) return null;
    let sx = 0;
    let sy = 0;
    let sw = vw;
    let sh = vh;
    if (!this.cropped) {
      const rect = this.stage.getBoundingClientRect();
      const scale = vw / window.innerWidth;
      sx = Math.max(0, rect.left * scale);
      sy = Math.max(0, rect.top * scale);
      sw = Math.min(vw - sx, rect.width * scale);
      sh = Math.min(vh - sy, rect.height * scale);
      if (sw < 100 || sh < 60) return null;
    }
    const width = Math.min(1280, Math.round(sw));
    const height = Math.round((sh * width) / sw);
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    this.context.drawImage(this.video, sx, sy, sw, sh, 0, 0, width, height);
    return this.context.getImageData(0, 0, width, height);
  }
}
