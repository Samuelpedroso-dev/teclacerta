// Leitura do teclado desenhado em tutoriais de notas caindo.
// Todas as funções recebem um objeto no formato ImageData { data, width, height }.

const BLACK_PCS = [1, 3, 6, 8, 10];
// Posição de cada tecla preta medida em larguras de tecla branca a partir do Dó.
const BLACK_OFFSET = { 1: 0.92, 3: 2.08, 6: 3.9, 8: 5.0, 10: 6.1 };
// Distância entre pretas vizinhas, curta (S) ou longa (B), começando no Dó#.
const GAP_CYCLE = ['S', 'B', 'S', 'S', 'B'];
const WHITE_SEMITONES = [0, 2, 4, 5, 7, 9, 11];

const lumAt = (img, x, y) => {
  const i = (y * img.width + x) * 4;
  return 0.299 * img.data[i] + 0.587 * img.data[i + 1] + 0.114 * img.data[i + 2];
};

const median = (list) => {
  const sorted = [...list].sort((a, b) => a - b);
  return sorted.length ? sorted[Math.floor(sorted.length / 2)] : 0;
};

export function analyzeRow(img, y) {
  const { width } = img;
  const lum = new Float32Array(width);
  for (let x = 0; x < width; x++) lum[x] = lumAt(img, x, y);
  const sorted = Float32Array.from(lum).sort();
  const low = sorted[Math.floor(width * 0.05)];
  const high = sorted[Math.floor(width * 0.9)];
  if (high - low < 80 || high < 120) return null;
  const darkLimit = low + (high - low) * 0.35;
  const brightLimit = low + (high - low) * 0.6;

  const runs = [];
  let start = -1;
  for (let x = 0; x <= width; x++) {
    const dark = x < width && lum[x] < darkLimit;
    if (dark && start < 0) start = x;
    if (!dark && start >= 0) {
      const size = x - start;
      if (size >= Math.max(3, width * 0.004) && size <= width * 0.065) {
        runs.push({ start, end: x - 1, size, center: (start + x - 1) / 2 });
      }
      start = -1;
    }
  }
  if (runs.length < 5) return null;
  const typical = median(runs.map((r) => r.size));
  const keys = runs.filter((r) => r.size > typical * 0.7 && r.size < typical * 1.35);

  const brightBetween = (a, b) => {
    let bright = 0;
    for (let x = a.end + 1; x < b.start; x++) if (lum[x] > brightLimit) bright++;
    return bright / Math.max(1, b.start - a.end - 1) > 0.75;
  };

  let best = [];
  let chain = [];
  for (const key of keys) {
    const prev = chain[chain.length - 1];
    if (prev && !(brightBetween(prev, key) && key.center - prev.center < typical * 5)) chain = [];
    chain.push(key);
    if (chain.length > best.length) best = [...chain];
  }
  if (best.length < 5) return null;

  const gaps = best.slice(1).map((k, i) => k.center - best[i].center);
  const unit = [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length * 0.25)];
  if (gaps.some((g) => g > unit * 2.7 || g < unit * 0.7)) return null;
  const types = gaps.map((g) => (g > unit * 1.45 ? 'B' : 'S'));

  let rotation = -1;
  for (let r = 0; r < 5; r++) {
    if (types.every((t, i) => t === GAP_CYCLE[(r + i) % 5])) {
      rotation = r;
      break;
    }
  }
  if (rotation < 0) return null;
  return { y, runs: best, rotation, darkLimit, brightLimit };
}

// Ajuste linear x = a * u + b entre a posição no teclado e o pixel.
function fitLine(points) {
  const n = points.length;
  const mu = points.reduce((s, p) => s + p.u, 0) / n;
  const mx = points.reduce((s, p) => s + p.x, 0) / n;
  let num = 0;
  let den = 0;
  for (const p of points) {
    num += (p.u - mu) * (p.x - mx);
    den += (p.u - mu) ** 2;
  }
  const a = num / den;
  return { a, b: mx - a * mu };
}

function buildGeometry(img, row) {
  const { width, height } = img;
  const points = row.runs.map((run, i) => {
    const index = row.rotation + i;
    const pc = BLACK_PCS[index % 5];
    return { x: run.center, u: Math.floor(index / 5) * 7 + BLACK_OFFSET[pc] };
  });
  const { a, b } = fitLine(points);

  const bottoms = row.runs.map((run) => {
    const x = Math.round(run.center);
    let y = row.y;
    while (y < height - 1 && lumAt(img, x, y + 1) < row.darkLimit) y++;
    return y;
  });
  const blackBottom = median(bottoms);
  const whiteBottoms = row.runs.map((run) => {
    const x = Math.round(run.center + run.size * 0.2);
    let y = Math.min(height - 1, blackBottom + 3);
    while (y < height - 1 && lumAt(img, x, y + 1) > row.brightLimit) y++;
    return y;
  });
  const keyboardBottom = median(whiteBottoms);
  const whitePart = keyboardBottom - blackBottom;
  if (whitePart < 5) return null;

  const whiteY = Math.round(blackBottom + whitePart * 0.55);
  const blackY = Math.round(blackBottom - Math.max(4, Math.min(whitePart * 0.35, (blackBottom - row.y) * 0.9 + 4)));

  let left = 0;
  while (left < width - 1 && lumAt(img, left, whiteY) <= row.brightLimit) left++;
  let right = width - 1;
  while (right > left && lumAt(img, right, whiteY) <= row.brightLimit) right--;

  const raw = [];
  const first = Math.floor((left - b) / a) - 1;
  const last = Math.ceil((right - b) / a) + 1;
  const inside = (x) => x >= left && x <= right;
  for (let i = first; i <= last; i++) {
    const octave = Math.floor(i / 7);
    const degree = i - octave * 7;
    const relative = octave * 12 + WHITE_SEMITONES[degree];
    const x = a * (i + 0.5) + b;
    if (inside(x)) raw.push({ relative, black: false, x, y: whiteY });
    const pc = WHITE_SEMITONES[degree] + 1;
    if (BLACK_PCS.includes(pc)) {
      const bx = a * (octave * 7 + BLACK_OFFSET[pc]) + b;
      if (inside(bx - a * 0.2) && inside(bx + a * 0.2)) raw.push({ relative: relative + 1, black: true, x: bx, y: blackY });
    }
  }
  if (raw.filter((k) => !k.black).length < 7) return null;

  raw.sort((p, q) => p.relative - q.relative);
  const center = (raw[0].relative + raw[raw.length - 1].relative) / 2;
  const base = Math.round((64.5 - center) / 12) * 12;
  return {
    width,
    height,
    whiteWidth: a,
    top: Math.max(0, row.y - Math.round(a)),
    bottom: keyboardBottom,
    keys: raw.map((k) => ({ midi: base + k.relative, black: k.black, x: k.x, y: k.y })),
  };
}

export function calibrate(img, onlyY = null) {
  const rows = [];
  if (onlyY !== null) {
    for (let d = -6; d <= 6; d++) {
      const y = Math.round(onlyY) + d;
      if (y < 0 || y >= img.height) continue;
      const row = analyzeRow(img, y);
      if (row) rows.push(row);
    }
  } else {
    for (let y = Math.floor(img.height * 0.35); y < img.height - 4; y += 2) {
      const row = analyzeRow(img, y);
      if (row) rows.push(row);
    }
  }
  if (!rows.length) return null;
  const most = Math.max(...rows.map((r) => r.runs.length));
  const best = rows.filter((r) => r.runs.length === most);
  const geometry = buildGeometry(img, best[Math.floor(best.length / 2)]);
  if (!geometry) return null;
  geometry.baseline = cleanBaseline(geometry.keys, sampleKeys(img, geometry));
  return geometry;
}

export function sampleKeys(img, geometry) {
  const { keys, whiteWidth } = geometry;
  return keys.map((key) => {
    const rx = Math.max(1, Math.round(whiteWidth * (key.black ? 0.1 : 0.16)));
    const channels = [[], [], []];
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -rx; dx <= rx; dx++) {
        const x = Math.min(img.width - 1, Math.max(0, Math.round(key.x) + dx));
        const y = Math.min(img.height - 1, Math.max(0, key.y + dy));
        const i = (y * img.width + x) * 4;
        for (let c = 0; c < 3; c++) channels[c].push(img.data[i + c]);
      }
    }
    return channels.map(median);
  });
}

const chroma = (c) => Math.max(...c) - Math.min(...c);
const brightness = (c) => (c[0] + c[1] + c[2]) / 3;

// Se alguma tecla estava acesa na calibração, usa a cor típica do grupo.
function cleanBaseline(keys, colors) {
  const typical = (black) => {
    const group = colors.filter((_, i) => keys[i].black === black);
    return [0, 1, 2].map((c) => median(group.map((g) => g[c])));
  };
  const white = typical(false);
  const black = typical(true);
  return colors.map((color, i) => {
    const bad = keys[i].black
      ? chroma(color) > 45 || brightness(color) > 100
      : chroma(color) > 45 || brightness(color) < 140;
    return bad ? (keys[i].black ? black : white) : color;
  });
}

export class PressDetector {
  constructor(geometry, sensitivity = 1) {
    this.geometry = geometry;
    this.sensitivity = sensitivity;
    this.reset();
  }

  reset() {
    this.state = this.geometry.keys.map(() => ({ on: false, count: 0, since: 0 }));
    this.primed = false;
  }

  isLit(color, base, wasOn) {
    const distance = Math.hypot(color[0] - base[0], color[1] - base[1], color[2] - base[2]);
    const limit = (wasOn ? 48 : 75) / this.sensitivity;
    const minChroma = (wasOn ? 30 : 48) / this.sensitivity;
    return distance > limit && chroma(color) > minChroma;
  }

  // Devolve as notas que acabaram de acender e a lista de teclas acesas.
  process(img, time) {
    const colors = sampleKeys(img, this.geometry);
    const lit = colors.map((c, i) => this.isLit(c, this.geometry.baseline[i], this.state[i].on));
    const active = [];
    const onsets = [];
    // Muitas teclas acesas juntas indicam transição de cena.
    if (lit.filter(Boolean).length > Math.max(14, lit.length * 0.35)) return { onsets, active, valid: false };

    lit.forEach((isLit, i) => {
      const s = this.state[i];
      const midi = this.geometry.keys[i].midi;
      if (!this.primed) {
        s.on = isLit;
        s.count = 0;
      } else if (!isLit) {
        s.on = false;
        s.count = 0;
      } else if (!s.on) {
        if (s.count === 0) s.since = time;
        s.count++;
        if (s.count >= 2) {
          s.on = true;
          onsets.push({ midi, time: s.since });
        }
      }
      if (s.on) active.push(midi);
    });
    this.primed = true;
    return { onsets, active, valid: true };
  }
}
