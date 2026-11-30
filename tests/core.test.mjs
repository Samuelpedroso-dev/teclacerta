import test from 'node:test';
import assert from 'node:assert/strict';
import { calibrate, PressDetector } from '../extension/lib/vision.js';
import { detectPitches, OnsetTracker, NoiseGate, NoteProbe } from '../extension/lib/pitch.js';
import { Scorer } from '../extension/lib/scorer.js';
import { noteName, formatTime } from '../extension/lib/notes.js';
import { keyboardImage, pianoSpectrum } from './fixtures.mjs';

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, i) => a + i);

for (const [name, low, high] of [['88 teclas', 21, 108], ['76 teclas', 28, 103], ['61 teclas', 36, 96], ['49 teclas', 36, 84]]) {
  for (const [width, height] of [[1280, 720], [854, 480]]) {
    test(`calibra ${name} em ${width}x${height}`, () => {
      const geometry = calibrate(keyboardImage({ low, high, width, height }));
      assert.ok(geometry, 'teclado não encontrado');
      assert.deepEqual(geometry.keys.map((k) => k.midi), range(low, high));
    });

    test(`lê cada tecla acesa, ${name} em ${width}x${height}`, () => {
      const geometry = calibrate(keyboardImage({ low, high, width, height }));
      const colors = [[70, 160, 255], [90, 220, 90], [240, 150, 40]];
      const idle = keyboardImage({ low, high, width, height });
      for (let midi = low; midi <= high; midi++) {
        const detector = new PressDetector(geometry);
        const on = keyboardImage({ low, high, width, height, color: colors[midi % 3], lit: [midi] });
        detector.process(idle, 0);
        detector.process(on, 33);
        assert.deepEqual(detector.process(on, 66).onsets, [{ midi, time: 33 }], `tecla ${midi}`);
      }
    });
  }
}

test('calibra mesmo com teclas acesas e aceita clique na altura', () => {
  const img = keyboardImage({ lit: [60, 64, 67] });
  const geometry = calibrate(img);
  assert.equal(geometry.keys.length, 88);
  const detector = new PressDetector(geometry);
  detector.process(keyboardImage(), 0);
  detector.process(img, 33);
  assert.deepEqual(detector.process(img, 66).onsets.map((o) => o.midi), [60, 64, 67]);
  assert.ok(calibrate(img, 720 * 0.8));
  assert.equal(calibrate(img, 100), null);
});

test('não inventa teclado em tela vazia', () => {
  const img = { width: 640, height: 360, data: new Uint8ClampedArray(640 * 360 * 4) };
  assert.equal(calibrate(img), null);
});

test('reconhece notas isoladas do piano', () => {
  const wrong = [];
  for (let midi = 36; midi <= 96; midi++) {
    const found = detectPitches(pianoSpectrum([midi]), 48000, 8192).map((n) => n.midi);
    if (found.length !== 1 || found[0] !== midi) wrong.push([midi, found]);
  }
  assert.deepEqual(wrong, []);
});

test('reconhece acordes', () => {
  for (const chord of [[60, 64, 67], [57, 60, 64], [48, 64, 67], [62, 65, 69, 72], [55, 59, 62]]) {
    const found = detectPitches(pianoSpectrum(chord), 48000, 8192).map((n) => n.midi).sort((a, b) => a - b);
    assert.deepEqual(found, chord);
  }
});

test('silêncio não vira nota', () => {
  assert.deepEqual(detectPitches(pianoSpectrum([]), 48000, 8192), []);
});

test('um toque gera um ataque e o repique gera outro', () => {
  const tracker = new OnsetTracker();
  const onsets = [];
  // Sobe, decai e é tocada de novo.
  const levels = [0.2, 0.5, 0.9, 1, 1, 1, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.4, 0.3, 0.3, 1, 1, 0.9];
  levels.forEach((strength, i) => onsets.push(...tracker.process([{ midi: 60, strength }], i * 25)));
  assert.deepEqual(onsets.map((o) => o.time), [0, 375]);
});

test('conta 50 de 100', () => {
  const scorer = new Scorer({ offset: 0, autoOffset: false });
  for (let i = 0; i < 100; i++) {
    const t = i * 1000;
    scorer.addExpected(60 + (i % 12), t, i);
    if (i % 2 === 0) scorer.addPlayed(60 + (i % 12), t + 40);
    scorer.tick(t + 900);
  }
  assert.equal(scorer.hits, 50);
  assert.equal(scorer.total, 100);
  assert.equal(scorer.extras, 0);
});

test('aceita tocar um pouco antes, marca erro e nota sobrando', () => {
  const scorer = new Scorer({ offset: 0, autoOffset: false });
  scorer.addPlayed(60, 800);
  assert.equal(scorer.addExpected(60, 1000, 1).result, 'hit');
  scorer.addExpected(62, 2000, 2);
  scorer.addPlayed(63, 2000);
  scorer.tick(5000);
  assert.deepEqual([scorer.hits, scorer.misses, scorer.extras], [1, 1, 1]);
});

test('combo aumenta o multiplicador e velocidade pesa nos pontos', () => {
  const fast = new Scorer({ offset: 0, autoOffset: false });
  const slow = new Scorer({ offset: 0, autoOffset: false });
  for (let i = 0; i < 12; i++) {
    for (const [s, rate] of [[fast, 1], [slow, 0.5]]) {
      s.addExpected(60, i * 1000, i, rate);
      s.addPlayed(60, i * 1000);
    }
  }
  assert.equal(fast.multiplier, 2);
  assert.equal(fast.points, 9 * 100 + 3 * 200);
  assert.equal(slow.points, fast.points / 2);
});

test('voltar o vídeo refaz a contagem do trecho', () => {
  const scorer = new Scorer({ offset: 0, autoOffset: false });
  for (let i = 0; i < 4; i++) scorer.addExpected(60, i * 1000, i);
  scorer.finish();
  scorer.rewind(2);
  assert.equal(scorer.total, 2);
});

test('qualquer oitava e ajuste automático de atraso', () => {
  const scorer = new Scorer({ offset: 0, ignoreOctave: true });
  for (let i = 0; i < 40; i++) {
    scorer.addExpected(60, i * 1000, i);
    scorer.addPlayed(72, i * 1000 + 200);
  }
  assert.equal(scorer.hits, 40);
  assert.ok(scorer.offset > 150 && scorer.offset <= 210, `atraso ${scorer.offset}`);
});

test('apertar tudo não dá cinco estrelas', () => {
  const scorer = new Scorer({ offset: 0, autoOffset: false });
  scorer.addExpected(60, 0, 0);
  for (let midi = 48; midi < 72; midi++) scorer.addPlayed(midi, 0);
  scorer.finish();
  assert.equal(scorer.hits, 1);
  assert.ok(scorer.stars <= 1);
});

test('nomeia notas e tempos', () => {
  assert.equal(noteName(60), 'Dó 4');
  assert.equal(formatTime(83), '1min23s');
});

// Reproduz quadros de microfone: silêncio, ataque que cresce e nota sustentada.
function strike(probe, midis, start = 0) {
  const silence = pianoSpectrum([]);
  const sound = pianoSpectrum(midis);
  for (let i = 0; i < 8; i++) probe.update(silence, start + i * 25, -65);
  for (let i = 8; i < 20; i++) probe.update(sound, start + i * 25, -65);
}

test('confirma pelo som as notas de um acorde, uma vez cada', () => {
  const probe = new NoteProbe(48000, 8192);
  strike(probe, [48, 64, 67]);
  for (const midi of [48, 64, 67]) {
    assert.equal(probe.claim(midi, 0, 1000), 200, `nota ${midi}`);
    assert.equal(probe.claim(midi, 0, 1000, false), null);
  }
});

test('não confirma nota que não foi tocada', () => {
  const probe = new NoteProbe(48000, 8192);
  strike(probe, [48]);
  for (const midi of [50, 53, 55, 57, 62, 66, 67]) assert.equal(probe.claim(midi, 0, 1000), null, `nota ${midi}`);
});

test('harmônicos de uma nota grave não viram acertos agudos', () => {
  const probe = new NoteProbe(48000, 8192);
  strike(probe, [36]);
  for (const midi of [55, 64, 67]) assert.equal(probe.claim(midi, 0, 1000), null, `nota ${midi}`);
});

test('um toque já contado pela confirmação não conta de novo', () => {
  const probe = new NoteProbe(48000, 8192);
  strike(probe, [60]);
  assert.equal(probe.claim(60, 0, 1000), 200);
  assert.equal(probe.consume(60, 225), false);
});

test('tocar a mesma tecla outra vez conta de novo', () => {
  const probe = new NoteProbe(48000, 8192);
  strike(probe, [60]);
  strike(probe, [60], 800);
  assert.equal(probe.claim(60, 0, 2000, false), 200);
  assert.equal(probe.claim(60, 0, 2000, false), 1000);
  assert.equal(probe.claim(60, 0, 2000, false), null);
});

test('o espalhamento do ataque não confirma a nota vizinha', () => {
  const probe = new NoteProbe(48000, 8192);
  const silence = pianoSpectrum([]);
  for (let i = 0; i < 8; i++) probe.update(silence, i * 25, -65);
  probe.update(pianoSpectrum([60]), 200, -65);
  assert.equal(probe.claim(60, 0, 1000), null);
  for (let i = 9; i < 20; i++) probe.update(pianoSpectrum([62]), i * 25, -65);
  assert.equal(probe.claim(60, 0, 1000), null);
  assert.equal(probe.claim(62, 0, 1000), 225);
});

test('silêncio não confirma nada', () => {
  const probe = new NoteProbe(48000, 8192);
  const gate = new NoiseGate();
  const silence = pianoSpectrum([]);
  for (let i = 0; i < 60; i++) probe.update(silence, i * 25, gate.update(silence));
  for (let midi = 33; midi <= 100; midi++) assert.equal(probe.claim(midi, 0, 5000, false), null);
});

test('no microfone o mesmo toque não conta duas vezes nem zera a sequência', () => {
  const scorer = new Scorer({ offset: 0, autoOffset: false, extrasBreakCombo: false });
  scorer.addExpected(60, 1000, 1);
  scorer.addPlayed(60, 1050);
  scorer.addPlayed(60, 1090);
  scorer.addPlayed(61, 1200);
  scorer.finish();
  assert.deepEqual([scorer.hits, scorer.extras, scorer.combo], [1, 1, 1]);
});
