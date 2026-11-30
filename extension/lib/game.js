import { noteName, formatTime } from './notes.js';
import { calibrate, PressDetector } from './vision.js';
import { Scorer } from './scorer.js';
import { VideoReader } from './reader.js';
import { startMicrophone } from './mic.js';
import { createUI, el } from './ui.js';

const SPEEDS = [1, 0.75, 0.5, 0.25];
const JUDGE = { perfect: 'Perfeito', good: 'Boa', miss: 'Errou' };

// Quem toca de verdade tem mais folga de tempo e vale a nota em qualquer oitava.
const scorer = new Scorer({ early: 450, late: 650, perfect: 170, offset: 80, ignoreOctave: true, extrasBreakCombo: false });
const reader = new VideoReader();

let ui = null;
let player = null;
let video = null;
let launcher = null;
let videoId = null;
let stopMic = null;
let detector = null;
let candidate = null;
let inGame = false;
let finished = false;
let soundOn = false;
let mutedBefore = null;
let lastVideoTime = null;
let lastRate = 1;
let wasPlaying = false;
let frameCount = 0;
let searchingSince = 0;
let chips = [];
let timer = null;
let idleTimer = null;

const currentVideoId = () => (location.pathname === '/watch' ? new URLSearchParams(location.search).get('v') : null);
const adShowing = () => player.classList.contains('ad-showing') || player.classList.contains('ad-interrupting');
const playing = () => Boolean(video) && !video.paused && !video.ended && video.readyState >= 2 && !adShowing();

// Entrada e saída

export function start() {
  launcher = el('button', { id: 'tc-launcher', type: 'button', onclick: () => open() }, 'Tecla Certa');
  document.body.append(launcher);
  chrome.runtime.onMessage.addListener((message) => {
    if (message !== 'tecla-certa') return;
    if (ui) close();
    else open();
  });
  // O YouTube troca de vídeo sem recarregar a página.
  setInterval(paintLauncher, 400);
  paintLauncher();
}

function paintLauncher() {
  launcher.hidden = Boolean(ui) || !currentVideoId() || Boolean(document.fullscreenElement);
}

function open() {
  player = document.getElementById('movie_player');
  video = player?.querySelector('video');
  videoId = currentVideoId();
  if (ui || !player || !video || !videoId) return;
  ui = createUI();
  player.append(ui.host);
  wire();
  showSetup();
  timer = setInterval(step, 33);
  document.addEventListener('pointermove', wakeControls);
  paintLauncher();
  window.scrollTo(0, 0);
}

function close() {
  if (!ui) return;
  clearInterval(timer);
  clearTimeout(idleTimer);
  document.removeEventListener('pointermove', wakeControls);
  leaveGame();
  stopMic?.();
  stopMic = null;
  ui.host.remove();
  ui = null;
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  paintLauncher();
}

function leaveGame() {
  inGame = false;
  player.classList.remove('tc-on');
  if (mutedBefore !== null) video.muted = mutedBefore;
  mutedBefore = null;
}

// Preparação

function setupText(text) {
  if (ui) ui.setupText.textContent = text;
}

function showSetup(message) {
  leaveGame();
  ui.setup.hidden = false;
  ui.result.hidden = true;
  ui.hud.hidden = true;
  ui.controls.hidden = true;
  showNotice('');
  paintSetup();
  setupText(message || (stopMic
    ? 'Toque uma tecla para testar o microfone e comece.'
    : 'Ligue o microfone e aceite o pedido do navegador.'));
}

function paintSetup() {
  ui.micState.classList.toggle('ok', Boolean(stopMic));
  if (!stopMic) ui.micState.textContent = 'Microfone desligado';
  else if (ui.micState.textContent === 'Microfone desligado') ui.micState.textContent = 'Microfone ligado';
  ui.micButton.hidden = Boolean(stopMic);
  ui.play.hidden = !stopMic;
}

async function turnOnMic() {
  const current = ui;
  current.micButton.disabled = true;
  video.pause();
  try {
    const stop = await startMicrophone({
      onNote,
      onFrame,
      onEnd: () => {
        stopMic?.();
        stopMic = null;
        if (ui) showSetup('O microfone desligou. Ligue de novo.');
      },
    });
    // A pessoa pode ter fechado o jogo enquanto decidia.
    if (ui !== current) return stop();
    stopMic = stop;
    showSetup();
  } catch (error) {
    setupText(error.name === 'NotAllowedError'
      ? 'O microfone foi bloqueado. Libere no cadeado ao lado do endereço e tente de novo.'
      : 'Não achei um microfone neste computador.');
  } finally {
    current.micButton.disabled = false;
  }
}

function startGame() {
  // Usa o botão do próprio YouTube para o player se ajustar à tela.
  if (!document.fullscreenElement) {
    const full = player.querySelector('.ytp-fullscreen-button');
    if (full) full.click();
    else player.requestFullscreen?.().catch(() => {});
  }
  if (mutedBefore === null) mutedBefore = video.muted;
  inGame = true;
  detector = null;
  candidate = null;
  searchingSince = 0;
  resetRound();
  ui.setup.hidden = true;
  ui.result.hidden = true;
  ui.hud.hidden = false;
  ui.controls.hidden = false;
  player.classList.add('tc-on');
  // Sem som, senão o microfone ouve o tutorial e conta pontos sozinho.
  video.muted = !soundOn;
  restartVideo();
  wakeControls();
}

function restartVideo() {
  // Durante um anúncio o relógio é dele, e o tutorial já começa do zero depois.
  if (!adShowing()) video.currentTime = 0;
  video.play().catch(() => {});
}

// Microfone

function onNote(midi, time, fresh) {
  if (!ui) return;
  ui.heard.textContent = `Ouvi ${noteName(midi)}`;
  ui.micState.textContent = `Microfone ouviu ${noteName(midi)}`;
  if (fresh && inGame && detector && playing()) react(scorer.addPlayed(midi, time, video.currentTime));
}

function onFrame({ now, probe, loud }) {
  if (!ui) return;
  ui.level.style.opacity = 0.25 + loud * 0.75;
  if (!inGame || !detector || !playing()) return;
  // Confirma direto no som as notas que o vídeo ainda está esperando.
  for (const expected of [...scorer.pendingExpected]) {
    const center = expected.time + scorer.offset;
    const time = probe.claim(expected.midi, center - scorer.early, Math.min(now, center + scorer.late));
    if (time !== null) react(scorer.addPlayed(expected.midi, time, video.currentTime));
  }
}

// Placar

function addChip(midi) {
  const element = el('div', { class: 'note waiting' }, noteName(midi));
  ui.visor.append(element);
  const chip = { midi, element, done: false };
  chips.push(chip);
  while (chips.length > 8) chips.shift().element.remove();
  return chip;
}

function clearChips() {
  chips = [];
  ui.visor.replaceChildren();
}

function react(entry) {
  if (!entry || entry.result === 'extra') return;
  // Quem toca um pouco antes acerta antes de o aviso aparecer.
  const chip = chips.find((c) => !c.done && c.midi === entry.midi) || addChip(entry.midi);
  chip.done = true;
  chip.element.className = `note ${entry.result}`;
  const kind = entry.result === 'hit' ? entry.grade : 'miss';
  ui.judge.textContent = JUDGE[kind];
  ui.judge.className = `judge ${kind}`;
  void ui.judge.offsetWidth;
  ui.judge.classList.add('pop');
  paintScore();
}

function paintScore() {
  ui.hits.textContent = scorer.hits;
  ui.total.textContent = scorer.total;
  ui.points.textContent = scorer.points.toLocaleString('pt-BR');
  ui.combo.textContent = scorer.combo;
  ui.fill.style.width = `${scorer.accuracy * 100}%`;
}

function resetRound() {
  scorer.reset();
  finished = false;
  lastVideoTime = null;
  lastRate = video.playbackRate;
  clearChips();
  ui.judge.textContent = ' ';
  detector?.reset();
  paintSpeed();
  paintScore();
}

async function saveRecord(id, score) {
  if (score.total < 10) return false;
  try {
    const { records = {} } = await chrome.storage.local.get('records');
    const quality = (r) => (r.hits * r.hits) / r.total;
    if (records[id] && quality(records[id]) >= quality(score)) return false;
    records[id] = score;
    await chrome.storage.local.set({ records });
    return true;
  } catch {
    return false;
  }
}

async function finishRound() {
  if (finished) return;
  finished = true;
  video.pause();
  scorer.finish().forEach(react);
  showNotice('');
  const current = ui;
  const { hits, total, points } = scorer;
  ui.rank.textContent = total ? ['D', 'D', 'C', 'B', 'A', 'S'][scorer.stars] : '◇';
  ui.score.textContent = total ? `${hits} / ${total}` : 'Nenhuma nota contada';
  ui.detail.textContent = total
    ? `${Math.round(scorer.accuracy * 100)}% de acerto, ${points.toLocaleString('pt-BR')} pontos, maior sequência ${scorer.bestCombo}.`
    : 'Dê play e toque junto com o vídeo.';
  const misses = scorer.history.filter((e) => e.result === 'miss').sort((a, b) => a.videoTime - b.videoTime);
  ui.mistakes.replaceChildren(
    ...misses.slice(0, 60).map((entry) => el('li', {}, el('button', {
      type: 'button',
      title: 'Voltar o vídeo a este ponto',
      onclick: () => {
        ui.result.hidden = true;
        finished = false;
        video.currentTime = Math.max(0, entry.videoTime - 3);
        video.play().catch(() => {});
      },
    }, `${noteName(entry.midi)} em ${formatTime(entry.videoTime)}`))),
  );
  ui.result.hidden = false;
  if (await saveRecord(videoId, { hits, total, points }) && ui === current) ui.detail.textContent += ' Novo recorde!';
}

// Laço principal

function showNotice(text) {
  if (ui.notice.textContent !== text) ui.notice.textContent = text;
  ui.notice.hidden = !text;
}

const sameKeyboard = (a, b) =>
  a.keys.length === b.keys.length && a.keys.every((k, i) => Math.abs(k.x - b.keys[i].x) < a.whiteWidth * 0.2);

function findKeyboard(img, now) {
  searchingSince ||= now;
  showNotice(now - searchingSince > 12000
    ? 'Ainda não achei o teclado. As teclas precisam aparecer inteiras embaixo do vídeo. Tente uma qualidade maior na engrenagem.'
    : 'Procurando as teclas do vídeo. Nada é contado ainda.');
  // Só aceita o teclado depois de duas leituras iguais.
  if (!img || frameCount % 8 !== 0) return;
  const geometry = calibrate(img);
  if (geometry && candidate && sameKeyboard(candidate, geometry)) {
    detector = new PressDetector(geometry);
    searchingSince = 0;
    showNotice('');
  }
  candidate = geometry;
}

function step() {
  if (!ui) return;
  const id = currentVideoId();
  if (!id) return close();
  if (id !== videoId) {
    videoId = id;
    detector = null;
    return showSetup('Você trocou de vídeo. Comece quando quiser.');
  }
  if (!ui.host.isConnected) player.append(ui.host);
  if (!inGame || finished) return;

  if (!soundOn && !video.muted) video.muted = true;
  if (adShowing()) {
    // O anúncio tem o próprio relógio, então a contagem fica em espera.
    scorer.suspend();
    clearChips();
    lastVideoTime = null;
    return showNotice('Anúncio passando. Nada é contado ainda.');
  }
  if (ui.notice.textContent.startsWith('Anúncio')) showNotice('');

  const now = performance.now();
  const time = video.currentTime;
  const isPlaying = playing();

  if (lastVideoTime !== null && (time < lastVideoTime - 0.7 || time > lastVideoTime + 2.5)) {
    if (time < lastVideoTime) {
      scorer.rewind(time);
      paintScore();
    } else scorer.suspend();
    clearChips();
    detector?.reset();
  }
  lastVideoTime = time;

  if (video.playbackRate !== lastRate) {
    lastRate = video.playbackRate;
    scorer.suspend();
    clearChips();
    paintSpeed();
  }

  // Termina um instante antes do fim para o YouTube não pular para outro vídeo.
  if (video.ended || (isPlaying && video.duration > 1 && video.duration - time < 0.4)) return finishRound();

  if (wasPlaying && !isPlaying) {
    scorer.suspend();
    clearChips();
    detector?.reset();
  }
  wasPlaying = isPlaying;
  if (!isPlaying) return;

  let img;
  try {
    img = reader.frame(video);
  } catch {
    return showNotice('O navegador não deixou ler este vídeo. Tente outro tutorial.');
  }
  frameCount++;
  // Mudar a qualidade do vídeo exige achar o teclado de novo.
  if (img && detector && (detector.geometry.width !== img.width || Math.abs(detector.geometry.height - img.height) > 2)) {
    detector = null;
    scorer.suspend();
  }
  if (!detector) findKeyboard(img, now);
  else if (img) {
    showNotice('');
    for (const onset of detector.process(img, now).onsets) {
      const entry = scorer.addExpected(onset.midi, onset.time, time, video.playbackRate || 1);
      if (entry) react(entry);
      else addChip(onset.midi);
    }
  }
  scorer.tick(now).forEach(react);
}

// Controles

function paintSpeed() {
  ui.speed.textContent = `Velocidade ${String(video.playbackRate).replace('.', ',')}x`;
}

// Os controles somem quando o mouse para.
function wakeControls() {
  if (!ui) return;
  ui.controls.classList.remove('idle');
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => playing() && ui?.controls.classList.add('idle'), 2500);
}

function wire() {
  ui.micButton.onclick = turnOnMic;
  ui.play.onclick = startGame;
  ui.again.onclick = startGame;
  ui.close.onclick = close;
  ui.exit.onclick = close;
  ui.leave.onclick = close;
  ui.restart.onclick = () => {
    resetRound();
    restartVideo();
  };
  ui.speed.onclick = () => {
    video.playbackRate = SPEEDS[(SPEEDS.indexOf(video.playbackRate) + 1) % SPEEDS.length];
  };
  ui.sound.onclick = () => {
    soundOn = !soundOn;
    video.muted = !soundOn;
    ui.sound.textContent = soundOn ? 'Som ligado, use fone' : 'Som desligado';
  };
  ui.sound.textContent = soundOn ? 'Som ligado, use fone' : 'Som desligado';
  ui.finish.onclick = () => finishRound();
}
