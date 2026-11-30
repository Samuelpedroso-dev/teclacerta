// Gera imagens de teclado no estilo dos tutoriais de notas caindo.
const WHITE = [0, 2, 4, 5, 7, 9, 11];

export function keyboardImage({ low = 21, high = 108, width = 1280, height = 720, lit = [], color = [70, 160, 255] } = {}) {
  const data = new Uint8ClampedArray(width * height * 4);
  const rect = (x0, y0, x1, y1, c) => {
    for (let y = Math.max(0, Math.round(y0)); y < Math.min(height, Math.round(y1)); y++) {
      for (let x = Math.max(0, Math.round(x0)); x < Math.min(width, Math.round(x1)); x++) {
        data.set([c[0], c[1], c[2], 255], (y * width + x) * 4);
      }
    }
  };
  rect(0, 0, width, height, [28, 28, 32]);
  const midis = Array.from({ length: high - low + 1 }, (_, i) => low + i);
  const whites = midis.filter((m) => WHITE.includes(m % 12));
  const w = width / whites.length;
  const top = Math.round(height * 0.76);
  const blackBottom = top + (height - top) * 0.63;
  // Linhas de oitava e notas caindo, que não podem confundir a leitura.
  for (let i = 0; i < whites.length; i++) if (whites[i] % 12 === 0) rect(i * w, 0, i * w + 1, top, [60, 60, 66]);
  rect(width * 0.3, height * 0.2, width * 0.3 + w * 0.8, height * 0.55, color);
  rect(width * 0.62, height * 0.4, width * 0.62 + w * 0.5, height * 0.62, color);
  rect(0, top - 4, width, top, [150, 30, 40]);
  whites.forEach((midi, i) => {
    rect(i * w, top, (i + 1) * w, height, [20, 20, 20]);
    rect(i * w, top, (i + 1) * w - 1.5, height - 2, lit.includes(midi) ? color : [236, 236, 232]);
  });
  const centers = { 1: 0.92, 3: 2.08, 6: 3.9, 8: 5.0, 10: 6.1 };
  const degreeOf = (m) => Math.floor(m / 12) * 7 + WHITE.indexOf(m % 12);
  const origin = degreeOf(whites[0]);
  for (const midi of midis.filter((m) => !WHITE.includes(m % 12))) {
    const x = (Math.floor(midi / 12) * 7 + centers[midi % 12] - origin) * w;
    rect(x - w * 0.29, top, x + w * 0.29, blackBottom, lit.includes(midi) ? color.map((c) => c * 0.75) : [22, 22, 24]);
  }
  return { data, width, height };
}

// Espectro em decibéis de um som parecido com piano, calculado por FFT.
export function pianoSpectrum(midis, { sampleRate = 48000, size = 8192, noise = 0.0005 } = {}) {
  const re = new Float64Array(size);
  const im = new Float64Array(size);
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
  for (let n = 0; n < size; n++) {
    let v = random() * noise;
    for (const midi of midis) {
      const f = 440 * 2 ** ((midi - 69) / 12);
      for (let h = 1; h <= 8 && f * h < sampleRate / 2; h++) {
        v += (0.25 / h ** 1.4) * Math.sin((2 * Math.PI * f * h * n) / sampleRate + h * midi);
      }
    }
    // Janela de Blackman, a mesma usada pelo AnalyserNode do navegador.
    const a = (2 * Math.PI * n) / size;
    re[n] = v * (0.42 - 0.5 * Math.cos(a) + 0.08 * Math.cos(2 * a));
  }
  fft(re, im);
  const db = new Float32Array(size / 2);
  for (let i = 0; i < db.length; i++) db[i] = 20 * Math.log10(Math.hypot(re[i], im[i]) / size + 1e-12);
  return db;
}

function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const angle = (-2 * Math.PI) / len;
    for (let i = 0; i < n; i += len) {
      for (let k = 0; k < len / 2; k++) {
        const cos = Math.cos(angle * k);
        const sin = Math.sin(angle * k);
        const a = i + k;
        const b = a + len / 2;
        const tr = re[b] * cos - im[b] * sin;
        const ti = re[b] * sin + im[b] * cos;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
      }
    }
  }
}
