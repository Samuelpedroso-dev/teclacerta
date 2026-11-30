const NAMES = ['Dó', 'Dó#', 'Ré', 'Ré#', 'Mi', 'Fá', 'Fá#', 'Sol', 'Sol#', 'Lá', 'Lá#', 'Si'];

export const pitchClass = (midi) => ((midi % 12) + 12) % 12;
export const isBlack = (midi) => [1, 3, 6, 8, 10].includes(pitchClass(midi));
export const noteName = (midi) => `${NAMES[pitchClass(midi)]} ${Math.floor(midi / 12) - 1}`;
export const midiToFreq = (midi) => 440 * 2 ** ((midi - 69) / 12);

export function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds || 0));
  return `${Math.floor(s / 60)}min${String(s % 60).padStart(2, '0')}s`;
}
