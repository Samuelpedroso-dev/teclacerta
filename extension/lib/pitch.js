// Detecção de várias notas ao mesmo tempo a partir do espectro do microfone.
import { midiToFreq } from './notes.js';

const LOWEST = 33;
const HIGHEST = 100;

function findPeaks(db, binHz, floorDb) {
  const peaks = [];
  const last = Math.min(db.length - 2, Math.ceil(6000 / binHz));
  for (let i = 2; i <= last; i++) {
    const v = db[i];
    if (v < floorDb || v <= db[i - 1] || v < db[i + 1]) continue;
    const l = db[i - 1];
    const r = db[i + 1];
    const shift = (0.5 * (l - r)) / (l - 2 * v + r || 1);
    peaks.push({ freq: (i + shift) * binHz, mag: 10 ** (v / 20) });
  }
  return peaks;
}

export function detectPitches(db, sampleRate, fftSize, { minDb = -65, maxNotes = 6 } = {}) {
  const binHz = sampleRate / fftSize;
  let top = -Infinity;
  for (let i = 4; i < db.length; i++) if (db[i] > top) top = db[i];
  if (top < minDb) return [];
  // Ignora o que está muito abaixo do pico mais forte (vazamento e ruído).
  const peaks = findPeaks(db, binHz, Math.max(minDb - 10, top - 38));

  const nearest = (freq) => {
    const tolerance = Math.max(freq * 0.022, binHz * 0.8);
    let found = null;
    for (const p of peaks) {
      if (Math.abs(p.freq - freq) <= tolerance && (!found || p.mag > found.mag)) found = p;
    }
    return found;
  };

  const results = [];
  let reference = 0;
  while (results.length < maxNotes) {
    let best = null;
    for (let midi = LOWEST; midi <= HIGHEST; midi++) {
      if (results.some((r) => r.midi === midi)) continue;
      const f0 = midiToFreq(midi);
      const harmonics = [];
      for (let h = 1; h <= 8; h++) harmonics.push(nearest(f0 * h));
      const fundamental = harmonics[0];
      const strongest = Math.max(0, ...harmonics.map((p) => p?.mag || 0));
      // Sem a fundamental a candidata costuma ser a oitava de baixo, falsa.
      const lowNote = f0 < 90 && harmonics[1] && harmonics[2];
      if (!lowNote && (!fundamental || fundamental.mag < strongest * 0.18)) continue;
      // A fundamental precisa cair perto da nota exata.
      if (fundamental && Math.abs(1200 * Math.log2(fundamental.freq / f0)) > 60) continue;
      let salience = 0;
      harmonics.forEach((p, i) => {
        if (p) salience += p.mag / (1 + 0.35 * i);
      });
      if (!best || salience > best.salience) {
        best = { midi, salience, harmonics, strength: fundamental?.mag || strongest };
      }
    }
    if (!best || best.salience <= 0) break;
    if (!reference) reference = best.salience;
    else if (best.salience < reference * 0.22) break;
    results.push({ midi: best.midi, strength: best.strength });
    // Remove só o que combina com um timbre suave. O que sobra num harmônico
    // pode ser outra nota tocada junto, como a quinta uma oitava acima.
    const mags = best.harmonics.map((p) => p?.mag || 0);
    best.harmonics.forEach((p, i) => {
      if (!p) return;
      const smooth = i === 0 ? mags[0] : (mags[i - 1] + (mags[i + 1] ?? mags[i - 1])) / 2;
      p.mag = Math.max(mags[i] * 0.08, mags[i] - smooth * 1.15);
    });
  }
  return results;
}

// Transforma detecções quadro a quadro em ataques de nota.
export class OnsetTracker {
  constructor() {
    this.notes = new Map();
  }

  process(detected, time) {
    const onsets = [];
    const seen = new Set();
    for (const { midi, strength } of detected) {
      seen.add(midi);
      let n = this.notes.get(midi);
      if (!n) {
        n = { frames: 0, since: time, trough: strength, emitted: -Infinity, missing: 0 };
        this.notes.set(midi, n);
      }
      n.frames++;
      n.missing = 0;
      if (n.frames === 2) {
        onsets.push({ midi, time: n.since });
        n.emitted = time;
        n.trough = strength;
      } else if (n.frames > 2) {
        if (time - n.emitted < 260) n.trough = strength;
        else if (strength > n.trough * 1.8) {
          onsets.push({ midi, time });
          n.emitted = time;
          n.trough = strength;
        } else n.trough = Math.min(n.trough, strength);
      }
    }
    for (const [midi, n] of this.notes) {
      if (!seen.has(midi) && ++n.missing > 3) this.notes.delete(midi);
    }
    return onsets;
  }
}

// Acompanha o ruído da sala para o limite de volume se ajustar sozinho.
export class NoiseGate {
  constructor() {
    this.floor = null;
  }

  update(db) {
    let top = -Infinity;
    for (let i = 4; i < db.length; i++) if (db[i] > top) top = db[i];
    if (!Number.isFinite(top)) top = -120;
    // Desce na hora e sobe bem devagar, então segue os momentos de silêncio.
    this.floor = this.floor === null || top < this.floor ? top : this.floor + 0.02;
    this.level = top;
    return Math.max(-85, Math.min(-45, this.floor + 14));
  }
}

// Distância em semitons até a fundamental e quantos dB ela precisa sobrar.
const HARMONICS = [[19, 3], [28, 10], [31, 10]];

// Confirma uma nota que o vídeo está pedindo. Procura uma subida de volume
// justamente na frequência dela, o que funciona melhor em acordes.
export class NoteProbe {
  constructor(sampleRate, fftSize) {
    this.binHz = sampleRate / fftSize;
    this.history = new Map();
    this.rises = new Map();
    // Nível mais alto de cada nota desde o último toque, até ela começar a cair.
    this.climbing = new Map();
  }

  peak(db, midi) {
    const freq = midiToFreq(midi);
    const reach = Math.max(freq * 0.022, this.binHz * 0.8);
    const from = Math.max(2, Math.floor((freq - reach) / this.binHz));
    const to = Math.min(db.length - 3, Math.ceil((freq + reach) / this.binHz));
    let best = -Infinity;
    for (let i = from; i <= to; i++) {
      if (db[i] >= db[i - 1] && db[i] >= db[i + 1] && db[i] > best) best = db[i];
    }
    return best;
  }

  // Falso quando o volume ali é só a borda de um pico vizinho muito maior.
  standsOut(db, midi, level) {
    const from = Math.max(0, Math.floor(midiToFreq(midi - 3) / this.binHz));
    const to = Math.min(db.length - 1, Math.ceil(midiToFreq(midi + 3) / this.binHz));
    for (let i = from; i <= to; i++) if (db[i] > level + 15) return false;
    return true;
  }

  update(db, time, minDb) {
    let top = -Infinity;
    for (let i = 4; i < db.length; i++) if (db[i] > top) top = db[i];
    for (let midi = LOWEST; midi <= HIGHEST; midi++) {
      let level = this.peak(db, midi);
      // Pico fraco perto do restante é vazamento ou harmônico distante.
      if (level < minDb || level < top - 30) level = -Infinity;
      // Se uma nota bem mais grave está mais forte, isto é harmônico dela.
      else if (HARMONICS.some(([below, margin]) => midi - below >= LOWEST && this.peak(db, midi - below) > level + margin)) level = -Infinity;
      // No instante do ataque o som se espalha pelas notas vizinhas, então o
      // toque só vale se a nota continuar de pé alguns quadros depois.
      for (const rise of this.rises.get(midi) || []) {
        if (rise.ready || --rise.wait > 0) continue;
        if (Number.isFinite(level) && this.standsOut(db, midi, level)) rise.ready = true;
        else rise.dropped = true;
      }
      if (this.rises.get(midi)?.some((r) => r.dropped)) {
        this.rises.set(midi, this.rises.get(midi).filter((r) => !r.dropped));
        this.climbing.delete(midi);
      }
      const value = Math.max(level, minDb - 12);
      const past = this.history.get(midi) || [value];
      const rose = Number.isFinite(level) && value - Math.min(...past) > 10;
      past.push(value);
      if (past.length > 10) past.shift();
      this.history.set(midi, past);
      const highest = this.climbing.get(midi);
      if (highest !== undefined) {
        // O mesmo toque continua crescendo por alguns quadros e vale uma vez só.
        if (value < highest - 2) this.climbing.delete(midi);
        else this.climbing.set(midi, Math.max(highest, value));
      } else if (rose) {
        const list = this.rises.get(midi) || [];
        list.push({ time, used: false, ready: false, wait: 4 });
        if (list.length > 6) list.shift();
        this.rises.set(midi, list);
        this.climbing.set(midi, value);
      }
    }
  }

  // Marca como usado um toque que o outro detector entregou. Devolve falso
  // se esse mesmo toque já tinha sido contado.
  consume(midi, time) {
    const near = (this.rises.get(midi) || []).filter((r) => Math.abs(r.time - time) < 200);
    const fresh = !near.some((r) => r.used);
    for (const shift of [-12, 0, 12]) {
      for (const rise of this.rises.get(midi + shift) || []) if (Math.abs(rise.time - time) < 200) rise.used = true;
    }
    return fresh;
  }

  // Devolve o momento do toque e marca como usado, para não contar duas vezes.
  claim(midi, since, until, anyOctave = true) {
    const options = anyOctave ? [0, -12, 12] : [0];
    for (const shift of options) {
      const rise = this.rises.get(midi + shift)?.find((r) => r.ready && !r.used && r.time >= since && r.time <= until);
      if (rise) {
        rise.used = true;
        return rise.time;
      }
    }
    return null;
  }
}
