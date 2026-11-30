import { noteName, formatTime, parseVideoId, isBlack } from './notes.js';
import { calibrate, PressDetector } from './vision.js';
import { Scorer } from './scorer.js';
import { ScreenReader } from './capture.js';
import { startMidi, startMicrophone, bindComputerKeyboard, playTone } from './input.js';

const $ = (id) => document.getElementById(id);
const store = {
  read() {
    try {
      return JSON.parse(localStorage.getItem('teclacerta')) || { xp: 0, records: {} };
    } catch {
      return { xp: 0, records: {} };
    }
  },
  write(data) {
    try {
      localStorage.setItem('teclacerta', JSON.stringify(data));
    } catch {
      /* navegação privada, o progresso fica só nesta visita */
    }
  },
};

// Atraso inicial de cada entrada, depois ajustado pelos próprios acertos.
const DEFAULT_OFFSET = { keys: -30, midi: -40, mic: 80 };
const KEYS_HELP = 'A fileira que começa na letra A toca as notas, as teclas pretas ficam na fileira de cima. Z e X mudam a oitava.';

const scorer = new Scorer({ offset: DEFAULT_OFFSET.keys });
const reader = new ScreenReader($('stage'));
let player = null;
let playerReady = false;
let videoId = null;
let detector = null;
let octaveShift = 0;
let lastVideoTime = 0;
let wasPlaying = false;
let loop = { a: null, b: null };
let finished = false;
let savedHits = 0;
let inputMode = 'keys';
let stopInput = null;
let frameCount = 0;
let candidate = null;

const playing = () => playerReady && player.getPlayerState() === 1;
const videoTime = () => (playerReady ? player.getCurrentTime() || 0 : 0);
const rate = () => (playerReady ? player.getPlaybackRate() || 1 : 1);

// Vídeo

function loadYouTubeApi() {
  if (window.YT?.Player) return Promise.resolve();
  return new Promise((resolve, reject) => {
    window.onYouTubeIframeAPIReady = resolve;
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.onerror = () => reject(new Error('Não foi possível carregar o YouTube.'));
    document.head.append(script);
  });
}

async function loadVideo(id) {
  videoId = id;
  resetRound();
  loop = { a: null, b: null };
  paintLoop();
  detector = null;
  history.replaceState(null, '', `?v=${id}`);
  try {
    await loadYouTubeApi();
  } catch (error) {
    $('readerStatus').textContent = error.message;
    return;
  }
  if (player) {
    if (playerReady) player.cueVideoById(id);
    return;
  }
  player = new window.YT.Player('player', {
    videoId: id,
    playerVars: { controls: 0, rel: 0, playsinline: 1, disablekb: 1, iv_load_policy: 3, origin: location.origin },
    events: {
      onReady: () => {
        playerReady = true;
        if (videoId !== id) player.cueVideoById(videoId);
        applySound();
        paintSpeeds();
      },
      onStateChange: ({ data }) => {
        $('playBtn').textContent = data === 1 ? 'Pausar' : 'Tocar';
        paintSpeeds();
        if (data === 1) finished = false;
        if (data === 0) finishRound();
      },
      onPlaybackRateChange: paintSpeeds,
      onError: () => {
        $('readerStatus').textContent = 'Este vídeo não pode ser tocado fora do YouTube. Tente outro tutorial.';
      },
    },
  });
}

function togglePlay() {
  if (!playerReady) return;
  if (playing()) player.pauseVideo();
  else player.playVideo();
}

function seekTo(seconds) {
  if (playerReady) player.seekTo(Math.max(0, seconds), true);
}

function paintSpeeds() {
  if (!playerReady) return;
  const rates = player.getAvailablePlaybackRates?.() || [0.25, 0.5, 0.75, 1, 1.25, 1.5];
  const current = rate();
  $('speeds').replaceChildren(
    ...rates.filter((r) => r <= 1.5).map((r) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = `${String(r).replace('.', ',')}x`;
      button.className = r === current ? 'on' : '';
      button.onclick = () => {
        player.setPlaybackRate(r);
        scorer.suspend();
        setTimeout(paintSpeeds, 250);
      };
      return button;
    }),
  );
}

function applySound() {
  if (!playerReady) return;
  if ($('videoSound').checked) player.unMute();
  else player.mute();
}

function paintLoop() {
  $('loopA').textContent = loop.a === null ? 'Início' : `Início ${formatTime(loop.a)}`;
  $('loopB').textContent = loop.b === null ? 'Fim' : `Fim ${formatTime(loop.b)}`;
  $('loopClear').hidden = loop.a === null && loop.b === null;
}

// Placar

function resetRound() {
  scorer.reset();
  finished = false;
  savedHits = 0;
  lastVideoTime = 0;
  paintScore();
  paintMistakes();
}

const FEEDBACK = { perfect: 'Perfeito!', good: 'Boa!', miss: 'Errou', extra: 'Nota sobrando' };

function react(entry) {
  if (!entry) return;
  const kind = entry.result === 'hit' ? entry.grade : entry.result;
  const label = $('feedback');
  const timing = kind === 'good' ? (entry.delta < 0 ? ' um pouco antes' : ' um pouco depois') : '';
  label.textContent = `${FEEDBACK[kind]}${timing}`;
  label.className = kind;
  void label.offsetWidth;
  label.classList.add('pop');
  if (entry.result !== 'extra') flashKey(entry.midi, entry.result, 280);
  paintScore();
  if (entry.result === 'miss') paintMistakes();
}

function paintScore() {
  $('hits').textContent = scorer.hits;
  $('total').textContent = scorer.total;
  $('accuracy').textContent = scorer.total ? `(${Math.round(scorer.accuracy * 100)}%)` : '';
  $('points').textContent = scorer.points.toLocaleString('pt-BR');
  $('combo').textContent = scorer.combo;
  $('multiplier').textContent = `x${scorer.multiplier}`;
  $('extras').textContent = scorer.extras;
  $('stars').textContent = '★'.repeat(scorer.stars) + '☆'.repeat(5 - scorer.stars);
  $('offset').value = scorer.offset;
  $('offsetValue').textContent = `${Math.round(scorer.offset)} ms`;
  const saved = store.read();
  const record = saved.records[videoId];
  $('record').textContent = record ? `Recorde neste vídeo ${record.hits} de ${record.total}` : '';
  const level = Math.floor(Math.sqrt(saved.xp / 100)) + 1;
  const floor = (level - 1) ** 2 * 100;
  $('level').textContent = `Nível ${level}`;
  $('xpBar').style.width = `${((saved.xp - floor) / (level ** 2 * 100 - floor)) * 100}%`;
}

function paintMistakes() {
  const misses = scorer.history.filter((e) => e.result === 'miss').sort((a, b) => a.videoTime - b.videoTime);
  $('noMistakes').hidden = misses.length > 0;
  $('mistakes').replaceChildren(
    ...misses.slice(-200).map((entry) => {
      const item = document.createElement('li');
      const button = document.createElement('button');
      button.type = 'button';
      button.title = 'Voltar o vídeo a este ponto';
      const name = document.createElement('b');
      name.textContent = noteName(entry.midi);
      const when = document.createElement('span');
      when.textContent = formatTime(entry.videoTime);
      button.append(name, when);
      button.onclick = () => {
        seekTo(entry.videoTime - 3);
        player?.playVideo();
      };
      item.append(button);
      return item;
    }),
  );
}

function finishRound() {
  if (finished) return;
  scorer.finish().forEach(react);
  if (!scorer.total) {
    if (!$('result').open) {
      $('resultScore').textContent = 'Nenhuma nota contada';
      $('resultDetail').textContent = 'Ligue o leitor do vídeo e toque junto com o tutorial.';
      $('resultStars').textContent = '';
      $('result').showModal();
    }
    return;
  }
  finished = true;
  const data = store.read();
  // Só soma experiência pelos acertos novos desta rodada.
  data.xp += Math.max(0, scorer.hits - savedHits);
  savedHits = Math.max(savedHits, scorer.hits);
  const record = data.records[videoId];
  const quality = (r) => (r.hits * r.hits) / r.total;
  const isRecord = scorer.total >= 10 && (!record || quality(scorer) > quality(record));
  if (isRecord) data.records[videoId] = { hits: scorer.hits, total: scorer.total, points: scorer.points };
  store.write(data);
  $('resultStars').textContent = '★'.repeat(scorer.stars) + '☆'.repeat(5 - scorer.stars);
  $('resultScore').textContent = `${scorer.hits} de ${scorer.total}`;
  $('resultDetail').textContent =
    `${Math.round(scorer.accuracy * 100)}% de acerto, ${scorer.points.toLocaleString('pt-BR')} pontos, ` +
    `maior sequência ${scorer.bestCombo}, ${scorer.extras} notas sobrando.${isRecord ? ' Novo recorde!' : ''}`;
  if (!$('result').open) $('result').showModal();
  paintScore();
}

// Piano na tela

const pianoKeys = new Map();
let pianoRange = '';

function buildPiano(low, high) {
  while (isBlack(low)) low--;
  while (isBlack(high)) high++;
  if (pianoRange === `${low}.${high}`) return;
  pianoRange = `${low}.${high}`;
  pianoKeys.clear();
  const all = Array.from({ length: high - low + 1 }, (_, i) => low + i);
  const whites = all.filter((m) => !isBlack(m)).length;
  let index = 0;
  $('piano').replaceChildren(
    ...all.map((midi) => {
      const key = document.createElement('button');
      key.type = 'button';
      key.className = isBlack(midi) ? 'black' : 'white';
      key.title = noteName(midi);
      key.setAttribute('aria-label', noteName(midi));
      if (isBlack(midi)) {
        key.style.left = `${((index - 0.31) / whites) * 100}%`;
        key.style.width = `${(0.62 / whites) * 100}%`;
      } else index++;
      key.addEventListener('pointerdown', () => localNote(midi, performance.now()));
      pianoKeys.set(midi, key);
      return key;
    }),
  );
}

function flashKey(midi, kind, ms) {
  const key = pianoKeys.get(midi);
  if (!key) return;
  key.classList.add(kind);
  setTimeout(() => key.classList.remove(kind), ms);
}

// Entrada do jogador

function onPlayed(midi, time) {
  $('heard').textContent = `Última nota ouvida ${noteName(midi)}`;
  flashKey(midi, 'played', 160);
  if (reader.active && detector && playing()) react(scorer.addPlayed(midi, time, videoTime()));
}

// Teclado do computador e toque na tela também produzem som.
function localNote(midi, time) {
  playTone(midi);
  onPlayed(midi, time);
}

async function chooseInput(mode) {
  stopInput?.();
  stopInput = null;
  inputMode = mode;
  for (const b of $('inputModes').children) b.classList.toggle('on', b.dataset.mode === mode);
  $('micRow').hidden = mode !== 'mic';
  $('heard').textContent = '';
  const status = (text) => ($('inputStatus').textContent = text);
  const listen = (midi, time) => inputMode === mode && onPlayed(midi, time);
  try {
    if (mode === 'midi') {
      status('Procurando o piano…');
      stopInput = await startMidi(listen, status);
      $('ignoreOctave').checked = false;
    } else if (mode === 'mic') {
      status('Pedindo acesso ao microfone…');
      stopInput = await startMicrophone(listen, status, () => Number($('noise').value));
      $('videoSound').checked = false;
      $('ignoreOctave').checked = true;
      applySound();
    } else {
      status(KEYS_HELP);
    }
  } catch (error) {
    status(error.name === 'NotAllowedError' ? 'Acesso negado. Libere a permissão no navegador.' : error.message);
  }
  scorer.ignoreOctave = $('ignoreOctave').checked;
  scorer.offset = DEFAULT_OFFSET[mode];
  scorer.recentDeltas = [];
  paintScore();
}

// Leitor do vídeo

const readerText = (text) => ($('readerStatus').textContent = text);

async function toggleReader() {
  if (reader.active) {
    reader.stop();
    readerStopped();
    return;
  }
  if (!ScreenReader.supported) {
    readerText('O leitor precisa do Chrome ou Edge no computador.');
    return;
  }
  try {
    await reader.start(readerStopped);
    detector = null;
    $('readerBtn').textContent = 'Desligar leitor';
    $('readerTools').hidden = false;
    readerText('Procurando o teclado no vídeo. Dê play se ele ainda não apareceu.');
    $('stage').scrollIntoView({ block: 'nearest' });
  } catch (error) {
    readerText(error.name === 'NotAllowedError' ? 'Compartilhamento cancelado.' : error.message);
  }
}

function readerStopped() {
  detector = null;
  candidate = null;
  showExpected([]);
  scorer.suspend();
  $('readerBtn').textContent = 'Ligar leitor';
  $('readerTools').hidden = true;
  readerText('Leitor desligado.');
}

function useGeometry(geometry) {
  for (const key of geometry.keys) key.midi += octaveShift * 12;
  detector = new PressDetector(geometry, Number($('sensitivity').value));
  const low = geometry.keys[0].midi;
  const high = geometry.keys[geometry.keys.length - 1].midi;
  buildPiano(low, high);
  scorer.suspend();
  readerText(`Teclado encontrado, ${geometry.keys.length} teclas de ${noteName(low)} até ${noteName(high)}. Pode tocar.`);
}

const sameKeyboard = (a, b) =>
  a.keys.length === b.keys.length && a.keys.every((k, i) => Math.abs(k.x - b.keys[i].x) < a.whiteWidth * 0.2);

function shiftOctave(step) {
  if (!detector) return;
  octaveShift += step;
  const geometry = detector.geometry;
  for (const key of geometry.keys) key.midi += step * 12;
  pianoRange = '';
  buildPiano(geometry.keys[0].midi, geometry.keys[geometry.keys.length - 1].midi);
  resetRound();
  detector.reset();
  readerText(`Teclado agora vai de ${noteName(geometry.keys[0].midi)} até ${noteName(geometry.keys.at(-1).midi)}.`);
}

function drawPreview(img, active) {
  const canvas = $('preview');
  const top = detector ? detector.geometry.top : Math.floor(img.height * 0.35);
  const bottom = detector ? Math.min(img.height, detector.geometry.bottom + 6) : img.height;
  const height = Math.max(10, bottom - top);
  if (canvas.width !== img.width || canvas.height !== height) {
    canvas.width = img.width;
    canvas.height = height;
  }
  canvas.dataset.top = top;
  const context = canvas.getContext('2d');
  context.drawImage(reader.canvas, 0, top, img.width, height, 0, 0, img.width, height);
  if (!detector) return;
  const lit = new Set(active);
  for (const key of detector.geometry.keys) {
    context.fillStyle = lit.has(key.midi) ? '#ffc247' : '#ff3d9a';
    const size = lit.has(key.midi) ? 8 : 3;
    context.fillRect(key.x - size / 2, key.y - top - size / 2, size, size);
  }
}

let expectedShown = new Set();
function showExpected(active) {
  const next = new Set(active);
  for (const midi of expectedShown) if (!next.has(midi)) pianoKeys.get(midi)?.classList.remove('expected');
  for (const midi of next) pianoKeys.get(midi)?.classList.add('expected');
  expectedShown = next;
}

// Laço principal

function step() {
  const now = performance.now();
  const time = videoTime();
  const isPlaying = playing();

  if (playerReady) {
    const jumped = time < lastVideoTime - 0.7 || time > lastVideoTime + 2.5;
    if (jumped) {
      if (time < lastVideoTime) {
        scorer.rewind(time);
        finished = false;
        paintMistakes();
        paintScore();
        if (time < 1) savedHits = 0;
      } else scorer.suspend();
      detector?.reset();
    }
    lastVideoTime = time;
    if (isPlaying && loop.a !== null && loop.b !== null && time >= loop.b) {
      scorer.finish().forEach(react);
      seekTo(loop.a);
    }
  }

  if (wasPlaying && !isPlaying) {
    if (player.getPlayerState() !== 0) scorer.suspend();
    detector?.reset();
  }
  wasPlaying = isPlaying;

  if (reader.active) {
    const img = reader.frame();
    if (img) {
      frameCount++;
      // Só aceita o teclado depois de duas leituras iguais com o vídeo tocando.
      if (!detector && isPlaying && frameCount % 10 === 0) {
        const geometry = calibrate(img);
        if (geometry && candidate && sameKeyboard(candidate, geometry)) useGeometry(geometry);
        candidate = geometry;
      }
      let active = [];
      if (detector && (detector.geometry.width !== img.width || Math.abs(detector.geometry.height - img.height) > 2)) {
        detector = null;
        readerText('O tamanho do vídeo mudou. Calibrando de novo.');
      }
      if (detector && isPlaying) {
        const result = detector.process(img, now);
        active = result.active;
        for (const onset of result.onsets) react(scorer.addExpected(onset.midi, onset.time, time, rate()));
      }
      showExpected(active);
      if (frameCount % 3 === 0) drawPreview(img, active);
    }
  }

  if (isPlaying) scorer.tick(now).forEach(react);
}

// Controles

$('loadForm').addEventListener('submit', (event) => {
  event.preventDefault();
  const id = parseVideoId($('url').value);
  if (id) loadVideo(id);
  else readerText('Esse link não parece ser de um vídeo do YouTube.');
});
$('playBtn').onclick = togglePlay;
$('shield').onclick = togglePlay;
$('restartBtn').onclick = () => {
  seekTo(0);
  resetRound();
  detector?.reset();
};
$('seek').oninput = () => playerReady && seekTo((Number($('seek').value) / 100) * player.getDuration());
$('loopA').onclick = () => {
  loop.a = videoTime();
  if (loop.b !== null && loop.b <= loop.a) loop.b = null;
  paintLoop();
};
$('loopB').onclick = () => {
  const time = videoTime();
  if (time > (loop.a ?? 0) + 1) {
    loop = { a: loop.a ?? 0, b: time };
    paintLoop();
  }
};
$('loopClear').onclick = () => {
  loop = { a: null, b: null };
  paintLoop();
};
$('videoSound').onchange = applySound;
$('clickVideo').onchange = () => ($('shield').hidden = $('clickVideo').checked);
$('readerBtn').onclick = toggleReader;
$('recalBtn').onclick = () => {
  detector = null;
  candidate = null;
  readerText('Calibrando. Se não achar, clique na imagem na altura das teclas pretas.');
};
$('preview').onclick = (event) => {
  const img = reader.frame();
  if (!img) return;
  const box = $('preview').getBoundingClientRect();
  const y = Number($('preview').dataset.top) + ((event.clientY - box.top) / box.height) * $('preview').height;
  const geometry = calibrate(img, y);
  if (geometry) useGeometry(geometry);
  else readerText('Não achei teclas nessa altura. Clique no meio das teclas pretas.');
};
$('octDown').onclick = () => shiftOctave(-1);
$('octUp').onclick = () => shiftOctave(1);
$('sensitivity').oninput = () => detector && (detector.sensitivity = Number($('sensitivity').value));
for (const button of $('inputModes').children) button.onclick = () => chooseInput(button.dataset.mode);
$('ignoreOctave').onchange = () => (scorer.ignoreOctave = $('ignoreOctave').checked);
$('autoOffset').onchange = () => (scorer.autoOffset = $('autoOffset').checked);
$('offset').oninput = () => {
  scorer.offset = Number($('offset').value);
  $('offsetValue').textContent = `${scorer.offset} ms`;
};
$('finishBtn').onclick = () => {
  player?.pauseVideo?.();
  finished = false;
  finishRound();
};
window.addEventListener('keydown', (event) => {
  if (event.code !== 'Space' || event.target.closest('input, button, dialog')) return;
  event.preventDefault();
  togglePlay();
});
bindComputerKeyboard(
  (midi, time) => !$('result').open && localNote(midi, time),
  (base) => ($('heard').textContent = `Tecla A agora toca ${noteName(base)}`),
);

buildPiano(36, 96);
paintSpeeds();
setInterval(step, 33);
setInterval(() => {
  if (!playerReady) return;
  const duration = player.getDuration() || 0;
  if (duration && document.activeElement !== $('seek')) $('seek').value = (videoTime() / duration) * 100;
  $('clock').textContent = formatTime(videoTime());
}, 250);

const initial = parseVideoId(new URLSearchParams(location.search).get('v')) || parseVideoId($('url').value);
$('url').value = `https://www.youtube.com/watch?v=${initial}`;
loadVideo(initial);
