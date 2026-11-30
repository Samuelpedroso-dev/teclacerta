// Monta as telas dentro do player, isoladas do estilo do YouTube.
import style from './style.js';

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === 'class') node.className = value;
    else if (key === 'style') node.style.cssText = value;
    else if (key in node) node[key] = value;
    else node.setAttribute(key, value);
  }
  node.append(...children);
  return node;
}

export function createUI() {
  const ref = {};
  const named = (name, node) => (ref[name] = node);
  const button = (name, text, gold = false) => named(name, el('button', { type: 'button', class: gold ? 'gold' : '' }, text));
  const side = (cls, label, name, ...more) =>
    el('div', { class: `side ${cls}` }, el('small', {}, label), named(name, el('strong', {}, '0')), ...more);

  const hud = named('hud', el('div', { class: 'hud', hidden: true },
    side('left', 'Sequência', 'combo'),
    el('div', { class: 'center' },
      el('div', { class: 'plate' },
        el('i', { class: 'gem' }),
        el('p', { title: 'Notas certas de notas pedidas' }, named('hits', el('span', {}, '0')), el('em', {}, '/'), named('total', el('span', {}, '0'))),
        el('i', { class: 'gem' })),
      el('div', { class: 'meter' }, named('fill', el('i')), ...[45, 65, 80, 93].map((at) => el('b', { style: `left:${at}%` }))),
      named('visor', el('div', { class: 'visor', 'aria-live': 'polite' })),
      named('judge', el('p', { class: 'judge' }, ' '))),
    side('right', 'Pontos', 'points',
      el('p', { class: 'heard' }, named('level', el('i', { class: 'level' })), named('heard', el('span', {}, 'Toque uma tecla'))))));

  const notice = named('notice', el('p', { class: 'notice', role: 'status', hidden: true }));

  const controls = named('controls', el('nav', { class: 'controls', hidden: true },
    button('restart', 'Recomeçar'),
    button('speed', 'Velocidade 1x'),
    button('sound', 'Som desligado'),
    button('finish', 'Encerrar'),
    button('exit', 'Sair')));

  const setup = named('setup', el('section', { class: 'screen' },
    el('div', { class: 'panel' },
      el('h1', {}, 'Tecla Certa'),
      el('p', { class: 'lead' }, 'Toque no seu teclado junto com este vídeo.'),
      named('micState', el('p', { class: 'mic' }, 'Microfone desligado')),
      named('setupText', el('p', {})),
      button('micButton', 'Ligar microfone', true),
      button('play', 'Jogar em tela cheia', true),
      button('close', 'Fechar'))));

  const result = named('result', el('section', { class: 'screen', hidden: true },
    el('div', { class: 'panel' },
      named('rank', el('p', { class: 'rank' })),
      named('score', el('p', { class: 'final' })),
      named('detail', el('p', {})),
      named('mistakes', el('ol', { class: 'mistakes' })),
      button('again', 'Jogar de novo', true),
      button('leave', 'Sair'))));

  const host = el('div', { id: 'tc-host' });
  host.style.cssText = 'position:absolute;inset:0;z-index:2200;pointer-events:none';
  const root = host.attachShadow({ mode: 'open' });
  root.append(el('style', {}, style), el('div', { class: 'app' }, hud, notice, controls, setup, result));

  // Cliques e teclas nas telas do jogo não podem pausar o vídeo por baixo.
  for (const type of ['click', 'dblclick', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'keydown', 'keyup']) {
    host.addEventListener(type, (event) => event.stopPropagation());
  }
  // Soltar o foco devolve o espaço e as setas para o YouTube.
  root.addEventListener('click', (event) => event.target.closest('button')?.blur());

  ref.host = host;
  return ref;
}

export { el };
