// Escuta o teclado de verdade pelo microfone.
import { detectPitches, OnsetTracker, NoiseGate, NoteProbe } from './pitch.js';

export async function startMicrophone({ onNote, onFrame, onEnd }) {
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
  const gate = new NoiseGate();
  const probe = new NoteProbe(context.sampleRate, analyser.fftSize);

  const timer = setInterval(() => {
    // A tela cheia ou a troca de aba podem suspender o áudio.
    if (context.state === 'suspended') context.resume();
    analyser.getFloatFrequencyData(db);
    const now = performance.now();
    const minDb = gate.update(db);
    probe.update(db, now, minDb);
    const found = detectPitches(db, context.sampleRate, analyser.fftSize, { minDb });
    for (const { midi, time } of tracker.process(found, now)) {
      onNote(midi, time, probe.consume(midi, time));
    }
    onFrame({ now, probe, loud: Math.max(0, Math.min(1, (gate.level - minDb) / 30)) });
  }, 25);

  stream.getAudioTracks()[0].addEventListener('ended', () => onEnd?.());
  return () => {
    clearInterval(timer);
    stream.getTracks().forEach((t) => t.stop());
    context.close();
  };
}
