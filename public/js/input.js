// Entradas do jogador (piano MIDI, microfone e teclado do computador).
import { midiToFreq } from './notes.js';
import { detectPitches, OnsetTracker } from './pitch.js';

export async function startMidi(onNote, onStatus) {
  if (!navigator.requestMIDIAccess) throw new Error('Este navegador não tem suporte a MIDI. Use Chrome ou Edge.');
  const access = await navigator.requestMIDIAccess();
  const bind = () => {
    const names = [];
    for (const input of access.inputs.values()) {
      names.push(input.name);
      input.onmidimessage = ({ data }) => {
        if ((data[0] & 0xf0) === 0x90 && data[2] > 0) onNote(data[1], performance.now());
      };
    }
    onStatus(names.length ? `Piano conectado (${names.join(', ')})` : 'Nenhum piano MIDI encontrado. Ligue o cabo USB.');
  };
  access.onstatechange = bind;
  bind();
  return () => {
    access.onstatechange = null;
    for (const input of access.inputs.values()) input.onmidimessage = null;
  };
}

export async function startMicrophone(onNote, onStatus, getMinDb) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
  const context = new AudioContext();
  await context.resume();
  const analyser = context.createAnalyser();
  analyser.fftSize = 8192;
  analyser.smoothingTimeConstant = 0;
  context.createMediaStreamSource(stream).connect(analyser);
  const db = new Float32Array(analyser.frequencyBinCount);
  const tracker = new OnsetTracker();
  const timer = setInterval(() => {
    analyser.getFloatFrequencyData(db);
    const found = detectPitches(db, context.sampleRate, analyser.fftSize, { minDb: getMinDb() });
    for (const { midi, time } of tracker.process(found, performance.now())) onNote(midi, time);
  }, 25);
  onStatus('Microfone ligado. Use fone de ouvido ou deixe o vídeo sem som.');
  return () => {
    clearInterval(timer);
    stream.getTracks().forEach((t) => t.stop());
    context.close();
  };
}

const KEY_MAP = {
  KeyA: 0, KeyW: 1, KeyS: 2, KeyE: 3, KeyD: 4, KeyF: 5, KeyT: 6, KeyG: 7, KeyY: 8,
  KeyH: 9, KeyU: 10, KeyJ: 11, KeyK: 12, KeyO: 13, KeyL: 14, KeyP: 15, Semicolon: 16,
};

export function bindComputerKeyboard(onNote, onOctave) {
  let base = 60;
  window.addEventListener('keydown', (event) => {
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target.closest?.('input[type="text"], input[type="url"], select, textarea')) return;
    if (event.code === 'KeyZ' || event.code === 'KeyX') {
      base = Math.max(24, Math.min(96, base + (event.code === 'KeyZ' ? -12 : 12)));
      onOctave(base);
    } else if (event.code in KEY_MAP) {
      event.preventDefault();
      onNote(base + KEY_MAP[event.code], performance.now());
    }
  });
}

let synth;
export function playTone(midi) {
  synth ||= new AudioContext();
  synth.resume();
  const now = synth.currentTime;
  const gain = synth.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.18, now + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.9);
  gain.connect(synth.destination);
  for (const [ratio, type] of [[1, 'triangle'], [2, 'sine']]) {
    const osc = synth.createOscillator();
    osc.type = type;
    osc.frequency.value = midiToFreq(midi) * ratio;
    osc.connect(gain);
    osc.start(now);
    osc.stop(now + 0.95);
  }
}
