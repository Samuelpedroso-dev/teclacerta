// Visual de jogo de fantasia em dourado e azul noite. Os tamanhos seguem o player.
export default `
:host { --night: #0b0d22; --panel: #161a3ae8; --gold: #e8cd8a; --gold-deep: #b8924a; --text: #f7f1e1; --muted: #b9b6d6; --teal: #7ff0d4; --rose: #ff7f93; --sky: #8cc8ff; color-scheme: dark; }
* { box-sizing: border-box; margin: 0; padding: 0; }
[hidden] { display: none !important; }
.app { position: absolute; inset: 0; container-type: size; overflow: hidden; color: var(--text); font: 600 16px/1.45 'TC Nunito', system-ui, sans-serif; text-align: left; letter-spacing: normal; }
button { font: 800 14px 'TC Nunito', system-ui, sans-serif; color: var(--text); background: var(--panel); border: 1px solid var(--gold-deep); border-radius: 99px; padding: 7px 18px; cursor: pointer; pointer-events: auto; }
button:hover { border-color: var(--gold); box-shadow: 0 0 12px #e8cd8a55; }
button:focus-visible { outline: 2px solid var(--sky); outline-offset: 2px; }
button:disabled { opacity: .6; cursor: wait; }
button.gold { background: linear-gradient(#f6e4b0, #d3ad60); color: #2a1d05; border-color: #fff3cf; padding: 10px 30px; font-size: 17px; }

.hud { position: absolute; inset: 0 0 auto; display: grid; grid-template-columns: 1fr auto 1fr; align-items: start; gap: 12px; padding: 1.2cqh 2cqw 4.5cqh; background: linear-gradient(#0b0d22f2 25%, #0b0d2299 65%, transparent); }
.side { padding-top: .6cqh; text-shadow: 0 2px 6px #000; }
.side small { display: block; color: var(--gold); font: 600 clamp(10px, 1.7cqh, 14px) 'TC Cinzel', serif; letter-spacing: .12em; }
.side strong { font: 800 clamp(18px, 4.4cqh, 46px)/1.15 'TC Cinzel', serif; font-variant-numeric: tabular-nums; }
.right { text-align: right; }
.center { display: flex; flex-direction: column; align-items: center; gap: .6cqh; }
.plate { display: flex; align-items: center; gap: 14px; }
.plate p { min-width: clamp(130px, 19cqw, 270px); text-align: center; font: 800 clamp(22px, 6cqh, 62px)/1.18 'TC Cinzel', serif; font-variant-numeric: tabular-nums; padding: 0 clamp(14px, 2.4cqw, 34px); background: linear-gradient(90deg, transparent, var(--panel) 18% 82%, transparent); border-block: 1px solid var(--gold); box-shadow: 0 4px 0 -3px var(--gold-deep), 0 -4px 0 -3px var(--gold-deep); text-shadow: 0 0 18px #e8cd8a88; }
.plate em { font-style: normal; color: var(--gold-deep); padding: 0 .2em; }
.gem { width: 13px; height: 13px; rotate: 45deg; background: linear-gradient(135deg, #fff6d8, var(--gold-deep)); box-shadow: 0 0 14px var(--gold); }
.meter { position: relative; width: clamp(160px, 24cqw, 360px); height: 7px; border-radius: 9px; background: #ffffff1f; }
.meter i { display: block; height: 100%; width: 0; border-radius: 9px; background: linear-gradient(90deg, var(--teal), var(--gold)); box-shadow: 0 0 10px var(--gold); transition: width .3s; }
.meter b { position: absolute; top: -2px; width: 11px; height: 11px; margin-left: -5px; rotate: 45deg; background: var(--night); border: 1px solid var(--gold); }
.visor { display: flex; justify-content: center; gap: 7px; height: clamp(28px, 5.8cqh, 50px); margin-top: .5cqh; }
.note { min-width: clamp(40px, 4.6cqw, 66px); padding: 0 10px; display: grid; place-items: center; white-space: nowrap; clip-path: polygon(12px 0, calc(100% - 12px) 0, 100% 50%, calc(100% - 12px) 100%, 12px 100%, 0 50%); font-size: clamp(11px, 2.2cqh, 18px); font-weight: 800; background: #2a3163; color: var(--sky); }
.note.hit { background: linear-gradient(#fff2c4, #d9b161); color: #2c1e04; animation: pop .3s ease-out; }
.note.miss { background: #5a1f38; color: #ffd0d8; animation: shake .3s; }
.note.waiting { animation: glow 1s ease-in-out infinite alternate; }
.judge { font: 800 clamp(14px, 3.1cqh, 30px) 'TC Cinzel', serif; letter-spacing: .08em; text-shadow: 0 0 16px currentColor, 0 2px 4px #000; }
.judge.perfect { color: var(--gold); }
.judge.good { color: var(--teal); }
.judge.miss { color: var(--rose); }
.judge.pop { animation: pop .3s ease-out; }
.heard { display: flex; justify-content: flex-end; align-items: center; gap: 8px; margin-top: .6cqh; color: var(--muted); font-size: clamp(11px, 1.9cqh, 16px); }
.level { width: 12px; height: 12px; rotate: 45deg; background: var(--teal); opacity: .25; }

.notice { position: absolute; left: 50%; top: 46%; translate: -50% -50%; width: max-content; max-width: 86cqw; background: var(--panel); border: 1px solid var(--gold-deep); border-radius: 14px; padding: 12px 22px; text-align: center; }
.controls { position: absolute; right: 2cqw; top: 24cqh; display: flex; flex-direction: column; align-items: stretch; gap: 1cqh; transition: opacity .3s; }
.controls.idle { opacity: 0; }
.controls.idle button { pointer-events: none; }
.controls button { font-size: clamp(11px, 1.8cqh, 14px); padding: .7cqh 14px; }

.screen { position: absolute; inset: 0; display: flex; overflow: auto; padding: 3cqh 20px; background: radial-gradient(circle at 50% 20%, #2b3270f2, #0b0d22f5 70%); pointer-events: auto; }
.panel { position: relative; margin: auto; width: min(520px, 100%); display: flex; flex-direction: column; align-items: center; gap: clamp(5px, 1.6cqh, 12px); text-align: center; padding: clamp(12px, 4cqh, 34px) 24px; background: var(--panel); border: 1px solid var(--gold); border-radius: 6px; outline: 1px solid var(--gold-deep); outline-offset: 5px; font-size: clamp(12px, 2.8cqh, 16px); }
.panel::before, .panel::after { content: ''; position: absolute; left: 50%; width: 14px; height: 14px; margin-left: -7px; rotate: 45deg; background: var(--night); border: 2px solid var(--gold); }
.panel::before { top: -13px; }
.panel::after { bottom: -13px; }
h1 { font: 800 clamp(20px, 6cqh, 38px) 'TC Cinzel', serif; color: var(--gold); text-shadow: 0 0 22px #e8cd8a66; }
.lead { color: var(--muted); }
.mic::before { content: '◇ '; }
.mic.ok { color: var(--teal); }
.mic.ok::before { content: '◆ '; }
.rank { font: 800 clamp(36px, 13cqh, 92px)/1 'TC Cinzel', serif; color: var(--gold); text-shadow: 0 0 30px var(--gold); }
.final { font: 800 clamp(20px, 6cqh, 40px) 'TC Cinzel', serif; }
.mistakes { list-style: none; display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; max-height: 18cqh; overflow: auto; }
.mistakes button { font-size: 13px; padding: 3px 12px; }

@keyframes pop { from { transform: scale(1.35); filter: brightness(1.6); } }
@keyframes shake { 25% { transform: translateX(-5px); } 75% { transform: translateX(5px); } }
@keyframes glow { to { box-shadow: inset 0 0 14px var(--sky); } }
@container (max-width: 700px) { .gem { display: none; } .visor .note:nth-last-child(n+5) { display: none; } }
@media (prefers-reduced-motion: reduce) { * { animation: none !important; transition: none !important; } }
`;
