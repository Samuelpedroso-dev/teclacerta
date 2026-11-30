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
