// Compara as notas que o vídeo pede com as notas tocadas.
import { pitchClass } from './notes.js';

export class Scorer {
  constructor(options = {}) {
    this.early = options.early ?? 350;
    this.late = options.late ?? 500;
    this.perfect = options.perfect ?? 140;
    this.offset = options.offset ?? 80;
    this.autoOffset = options.autoOffset ?? true;
    this.ignoreOctave = options.ignoreOctave ?? false;
    // No microfone um ruído vira nota sobrando, então ela não zera a sequência.
    this.extrasBreakCombo = options.extrasBreakCombo ?? true;
    this.reset();
  }

  reset() {
    this.history = [];
    this.pendingExpected = [];
    this.pendingPlayed = [];
    this.recentHits = [];
    this.recentDeltas = [];
    this.recount();
  }

  recount() {
    this.hits = 0;
    this.misses = 0;
    this.extras = 0;
    this.points = 0;
    this.combo = 0;
    this.bestCombo = 0;
    for (const entry of this.history) this.count(entry);
  }

  count(entry) {
    if (entry.result === 'hit') {
      this.hits++;
      this.combo++;
      this.bestCombo = Math.max(this.bestCombo, this.combo);
      this.points += entry.points;
    } else {
      if (entry.result === 'miss') {
        this.misses++;
        this.combo = 0;
      } else {
        this.extras++;
        if (this.extrasBreakCombo) this.combo = 0;
      }
    }
  }

  get total() {
    return this.hits + this.misses;
  }

  get multiplier() {
    return Math.min(4, 1 + Math.floor(this.combo / 10));
  }

  get accuracy() {
    return this.total ? this.hits / this.total : 0;
  }

  // Estrelas descontam notas sobrando para não premiar quem aperta tudo.
  get stars() {
    if (!this.total) return 0;
    const value = this.hits / (this.total + this.extras * 0.5);
    return [0.25, 0.45, 0.65, 0.8, 0.93].filter((limit) => value >= limit).length;
  }

  matches(a, b) {
    return this.ignoreOctave ? pitchClass(a) === pitchClass(b) : a === b;
  }

  findPartner(list, midi, deltaOf) {
    let best = -1;
    let bestScore = Infinity;
    list.forEach((item, i) => {
      if (!this.matches(item.midi, midi)) return;
      const delta = deltaOf(item);
      if (delta < -this.early || delta > this.late) return;
      const score = Math.abs(delta) + (item.midi === midi ? 0 : 1000);
      if (score < bestScore) {
        best = i;
        bestScore = score;
      }
    });
    return best;
  }

  addExpected(midi, time, videoTime = 0, rate = 1) {
    const expected = { midi, time, videoTime, rate };
    const i = this.findPartner(this.pendingPlayed, midi, (p) => p.time - this.offset - time);
    if (i < 0) {
      this.pendingExpected.push(expected);
      return null;
    }
    const [played] = this.pendingPlayed.splice(i, 1);
    return this.hit(expected, played.time - this.offset - time);
  }

  addPlayed(midi, time, videoTime = 0) {
    const i = this.findPartner(this.pendingExpected, midi, (e) => time - this.offset - e.time);
    if (i < 0) {
      // O mesmo toque pode chegar pelos dois detectores.
      const repeated = this.recentHits.some((h) => this.matches(h.midi, midi) && Math.abs(h.time - time) < 300);
      if (!repeated) this.pendingPlayed.push({ midi, time, videoTime });
      return null;
    }
    const [expected] = this.pendingExpected.splice(i, 1);
    return this.hit(expected, time - this.offset - expected.time);
  }

  hit(expected, delta) {
    const grade = Math.abs(delta) <= this.perfect ? 'perfect' : 'good';
    const multiplier = Math.min(4, 1 + Math.floor((this.combo + 1) / 10));
    const points = Math.round((grade === 'perfect' ? 100 : 60) * multiplier * expected.rate);
    const entry = { result: 'hit', midi: expected.midi, videoTime: expected.videoTime, delta, grade, points };
    this.push(entry);
    this.recentHits.push({ midi: expected.midi, time: expected.time + this.offset + delta });
    if (this.recentHits.length > 12) this.recentHits.shift();
    if (this.autoOffset) this.learnOffset(delta);
    return entry;
  }

  // Corrige aos poucos o atraso fixo do microfone e da leitura do vídeo.
  learnOffset(delta) {
    this.recentDeltas.push(delta);
    if (this.recentDeltas.length < 8) return;
    const sorted = [...this.recentDeltas].sort((a, b) => a - b);
    this.offset = Math.max(-150, Math.min(400, this.offset + sorted[4] * 0.5));
    this.recentDeltas = [];
  }

  push(entry) {
    this.history.push(entry);
    this.count(entry);
  }

  tick(now) {
    const resolved = [];
    this.pendingExpected = this.pendingExpected.filter((e) => {
      if (now <= e.time + this.late + Math.max(this.offset, 0)) return true;
      const entry = { result: 'miss', midi: e.midi, videoTime: e.videoTime };
      this.push(entry);
      resolved.push(entry);
      return false;
    });
    this.pendingPlayed = this.pendingPlayed.filter((p) => {
      if (now <= p.time + this.early + Math.max(-this.offset, 0) + 100) return true;
      const entry = { result: 'extra', midi: p.midi, videoTime: p.videoTime };
      this.push(entry);
      resolved.push(entry);
      return false;
    });
    return resolved;
  }

  // Descarta o que ainda aguardava resposta (pausa ou salto no vídeo).
  suspend() {
    this.pendingExpected = [];
    this.pendingPlayed = [];
    this.recentHits = [];
  }

  finish() {
    return this.tick(Infinity);
  }

  // Voltar o vídeo refaz a contagem daquele ponto em diante.
  rewind(videoTime) {
    this.suspend();
    this.history = this.history.filter((e) => e.videoTime < videoTime - 0.05);
    this.recount();
  }
}
