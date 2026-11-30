// Lê os quadros direto do vídeo da página. Nada é gravado nem enviado.

export class VideoReader {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.context = this.canvas.getContext('2d', { willReadFrequently: true });
  }

  frame(video) {
    const { videoWidth: vw, videoHeight: vh } = video;
    if (!vw || !vh) return null;
    // Em qualidade baixa o quadro é ampliado, o que ajuda a separar as teclas.
    const width = Math.max(960, Math.min(1280, vw));
    const height = Math.round((vh * width) / vw);
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    this.context.drawImage(video, 0, 0, width, height);
    return this.context.getImageData(0, 0, width, height);
  }
}
