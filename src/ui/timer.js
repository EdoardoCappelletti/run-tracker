// timer.js — timer guidato a schermo intero (solo visivo: niente suoni né voce).
// 1) preparazione: fasi lette dall'allenamento (+ riscaldamento/defaticamento dai promemoria), totale, Inizia
//    (se il testo non ha durate: timer semplice in minuti);
// 2) in corso: fase con colore, conto alla rovescia grande, ripetizione, prossima fase, avanzamento totale,
//    Pausa / Salta / Termina;
// 3) fine: "Segna come fatta" → "Com'è andata?" con la durata già compilata.
// Il tempo si calcola dagli orari (non dai tick): a schermo spento o app in secondo piano non si perde nulla.
// Lo stato è salvato nel telefono: se l'app si chiude, alla riapertura il timer riprende.
import { state } from '../utils/state.js';
import { esc, icon, toast } from '../utils/dom.js';
import {
  parseWorkout, buildPhases, warmupFromInfo, timerAt, skipSeconds, totalSeconds, clock,
} from '../logic/workoutTimer.js';
import { completeSession } from './doneFlow.js';

const KEY = 'run-tracker:timer';
const MAX_AGE = 6 * 3600 * 1000;
let ov = null, tickId = null, wakeLock = null, run = null;   // run = stato salvato

const save = () => { try { localStorage.setItem(KEY, JSON.stringify(run)); } catch { /* pieno */ } };
const clear = () => { run = null; localStorage.removeItem(KEY); };
const now = () => Date.now();
const elapsedSec = () => {
  if (!run) return 0;
  const end = run.pausedAt ?? now();
  return Math.max(0, (end - run.startedAt - run.pausedMs) / 1000);
};
const findSession = (planId, sid) => state.plans?.[planId]?.sessions?.[sid] ? { plan: state.plans[planId], s: state.plans[planId].sessions[sid] } : null;
const sessionTitle = (s) => [`Sett. ${s.week ?? 1}`, s.day, s.type].filter(Boolean).join(' · ');

// ── schermo sempre acceso (se il browser lo permette) ──
async function keepAwake() {
  try { if ('wakeLock' in navigator && !wakeLock) { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); } }
  catch { /* non supportato o negato: c'è l'avviso */ }
}
function releaseAwake() { try { wakeLock?.release(); } catch { /* già rilasciato */ } wakeLock = null; }
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && run && !run.pausedAt) { keepAwake(); tick(); }
});

function mount(html) {
  if (!ov) {
    ov = document.createElement('div');
    ov.className = 'timer-ov';
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-modal', 'true');
    ov.setAttribute('aria-label', 'Timer dell’attività');
    document.body.append(ov);
    document.body.classList.add('timer-open');
    ov.addEventListener('keydown', (e) => { if (e.key === 'Escape') e.preventDefault(); });
  }
  ov.innerHTML = html;
  if (!ov.querySelector('.t-run')) delete ov.dataset.kind;
  ov.querySelector('[data-t="focus"], button')?.focus({ preventScroll: true });
}

function unmount() {
  clearInterval(tickId); tickId = null;
  releaseAwake();
  ov?.remove(); ov = null; lastIndex = -1;
  document.body.classList.remove('timer-open');
}

// ── 1. preparazione ─────────────────────────────────────────────
/** Apre il timer per un’attività (dalla home, dal piano o dai dettagli). */
export function openTimer(planId, sid) {
  const f = findSession(planId, sid);
  if (!f) return;
  if (run && (run.planId !== planId || run.sid !== sid)) {
    toast('C’è già un timer in corso: terminalo prima di avviarne un altro', 'error');
    return showRunning();
  }
  if (run) return showRunning();
  const { plan, s } = f;
  const blocks = parseWorkout(s.workout, s.type || 'Allenamento');
  const hasRun = blocks.some(b => (b.type === 'reps' ? b.items : [b]).some(p => p.kind === 'run'));
  const wc = hasRun ? warmupFromInfo(plan.info) : { warmup: 0, cooldown: 0 };
  const opts = { warmup: wc.warmup, cooldown: wc.cooldown, useWarm: wc.warmup > 0, useCool: wc.cooldown > 0, simple: 30 };

  const render = () => {
    const phases = blocks.length
      ? buildPhases(blocks, { warmup: opts.useWarm ? opts.warmup : 0, cooldown: opts.useCool ? opts.cooldown : 0 })
      : [{ label: s.type || 'Allenamento', kind: 'other', sec: opts.simple * 60 }];
    const tot = totalSeconds(phases);
    const toggle = (id, on, label, min) => `
      <label class="t-toggle"><input type="checkbox" data-t="${id}" ${on ? 'checked' : ''}><span>${esc(label)} <strong>${min}′</strong></span></label>`;
    const list = blocks.map(b => b.type === 'reps'
      ? `<li><span class="t-n">${b.n} ×</span> ${b.items.map(i => `<span class="t-chip k-${i.kind}">${esc(i.label)} ${clock(i.sec)}</span>`).join('<span class="t-plus">+</span>')}</li>`
      : `<li><span class="t-chip k-${b.kind}">${esc(b.label)} ${clock(b.sec)}</span></li>`).join('');
    mount(`
      <div class="t-wrap t-setup">
        <header class="t-top">
          <div><p class="t-eyebrow">${esc(sessionTitle(s))}</p><h2 class="t-title">Timer dell’attività</h2></div>
          <button class="icon-btn t-x" type="button" data-t="close" aria-label="Chiudi">${icon('back')}</button>
        </header>
        <p class="t-workout">${s.workout ? esc(s.workout) : '<em>Allenamento da definire</em>'}</p>
        ${blocks.length ? `
          <ol class="t-blocks">${list}</ol>
          ${opts.warmup || opts.cooldown ? `<div class="t-toggles">
            ${opts.warmup ? toggle('warm', opts.useWarm, 'Riscaldamento', opts.warmup) : ''}
            ${opts.cooldown ? toggle('cool', opts.useCool, 'Defaticamento', opts.cooldown) : ''}
          </div>` : ''}`
        : `<div class="t-simple">
            <p>Non trovo intervalli con una durata in questo allenamento: usa un timer semplice.</p>
            <label class="field"><span class="field-label">Minuti</span>
              <input type="number" inputmode="numeric" min="1" max="360" value="${opts.simple}" data-t="simple"></label>
          </div>`}
        <p class="t-total">Durata totale <strong>${clock(tot)}</strong></p>
        <p class="t-hint">Lo schermo resta acceso finché il timer è aperto. Se chiudi l’app, riprende da dove era.</p>
        <div class="t-actions"><button class="btn primary big" type="button" data-t="start">${icon('play')} Inizia</button></div>
      </div>`);
    ov.querySelector('[data-t="close"]').onclick = unmount;
    ov.querySelector('[data-t="warm"]')?.addEventListener('change', (e) => { opts.useWarm = e.target.checked; render(); });
    ov.querySelector('[data-t="cool"]')?.addEventListener('change', (e) => { opts.useCool = e.target.checked; render(); });
    ov.querySelector('[data-t="simple"]')?.addEventListener('change', (e) => {
      const v = Math.round(Number(e.target.value)); opts.simple = v >= 1 && v <= 360 ? v : 30; render();
    });
    ov.querySelector('[data-t="start"]').onclick = () => {
      run = { v: 1, planId, sid, title: sessionTitle(s), phases, startedAt: now(), pausedAt: null, pausedMs: 0, skipped: 0 };
      save();
      showRunning();
    };
  };
  render();
}

// ── 2. in corso ─────────────────────────────────────────────────
function showRunning() {
  if (!run) return;
  const total = totalSeconds(run.phases);
  // segmenti dell'avanzamento totale (uno per fase, larghi in proporzione)
  const segs = run.phases.map((p, i) => `<span class="t-seg k-${p.kind}" style="flex:${p.sec}" data-i="${i}"><i></i></span>`).join('');
  mount(`
    <div class="t-wrap t-run" data-kind="">
      <header class="t-top">
        <div><p class="t-eyebrow">${esc(run.title)}</p><p class="t-rep" data-t="rep"></p></div>
        <button class="btn ghost small-btn t-end" type="button" data-t="end">Termina</button>
      </header>
      <div class="t-main" aria-live="polite">
        <p class="t-phase" data-t="phase"></p>
        <p class="t-clock" data-t="clock" role="timer"></p>
        <div class="t-pbar"><span data-t="pbar"></span></div>
        <p class="t-next" data-t="next"></p>
      </div>
      <div class="t-overall">
        <div class="t-segs">${segs}</div>
        <p class="t-times"><span data-t="elapsed"></span><span data-t="left"></span></p>
      </div>
      <p class="t-awake" data-t="awake" hidden>Tieni lo schermo acceso: questo browser non permette di farlo in automatico.</p>
      <div class="t-actions t-ctrl">
        <button class="btn ghost big" type="button" data-t="skip">${icon('skip')} Salta</button>
        <button class="btn primary big" type="button" data-t="pause" data-t-focus></button>
      </div>
      <div class="t-confirm" data-t="confirm" hidden>
        <p>Terminare il timer?</p>
        <div class="t-actions">
          <button class="btn ghost" type="button" data-t="no">Continua</button>
          <button class="btn primary" type="button" data-t="finish-now">Termina</button>
        </div>
      </div>
    </div>`);
  const $t = (k) => ov.querySelector(`[data-t="${k}"]`);
  $t('pause').onclick = () => {
    if (run.pausedAt) { run.pausedMs += now() - run.pausedAt; run.pausedAt = null; keepAwake(); }
    else run.pausedAt = now();
    save(); tick();
  };
  $t('skip').onclick = () => {
    const add = skipSeconds(run.phases, elapsedSec());
    run.startedAt -= add * 1000;
    run.skipped = (run.skipped || 0) + add;   // il tempo saltato non conta come fatto
    save(); tick(true);
  };
  $t('end').onclick = () => { $t('confirm').hidden = false; $t('no').focus(); };
  $t('no').onclick = () => { $t('confirm').hidden = true; };
  $t('finish-now').onclick = () => showFinished(true);
  if (!('wakeLock' in navigator)) $t('awake').hidden = false;
  if (!run.pausedAt) keepAwake();
  clearInterval(tickId);
  tickId = setInterval(tick, 250);
  tick(true);
  void total;
}

let lastIndex = -1;
function tick(force = false) {
  if (!run || !ov) return;
  const st = timerAt(run.phases, elapsedSec());
  if (st.finished) return showFinished(false);
  const $t = (k) => ov.querySelector(`[data-t="${k}"]`);
  const wrap = ov.querySelector('.t-run');
  if (!wrap) return;
  const p = st.phase;
  if (force || st.index !== lastIndex) {
    if (lastIndex !== -1 && st.index !== lastIndex) { wrap.classList.remove('t-flash'); void wrap.offsetWidth; wrap.classList.add('t-flash'); }
    lastIndex = st.index;
    wrap.dataset.kind = p.kind;
    ov.dataset.kind = p.kind;
    $t('phase').textContent = p.label;
    $t('rep').textContent = p.rep ? `Ripetizione ${p.rep} di ${p.reps}` : `Fase ${st.index + 1} di ${run.phases.length}`;
    $t('next').innerHTML = st.next ? `Poi: <strong>${esc(st.next.label)}</strong> ${clock(st.next.sec)}` : 'Ultima fase';
    ov.querySelectorAll('.t-seg').forEach((el, i) => el.classList.toggle('past', i < st.index));
  }
  $t('clock').textContent = clock(st.remaining);
  wrap.classList.toggle('t-last', st.remaining <= 3.05);
  $t('pbar').style.width = `${Math.min(100, (st.inPhase / p.sec) * 100)}%`;
  const cur = ov.querySelectorAll('.t-seg')[st.index]?.querySelector('i');
  ov.querySelectorAll('.t-seg i').forEach((el, i) => { if (i !== st.index) el.style.width = i < st.index ? '100%' : '0%'; });
  if (cur) cur.style.width = `${Math.min(100, (st.inPhase / p.sec) * 100)}%`;
  $t('elapsed').textContent = `Trascorso ${clock(st.elapsed)}`;
  $t('left').textContent = `Mancano ${clock(st.total - st.elapsed)}`;
  const paused = !!run.pausedAt;
  wrap.classList.toggle('t-paused', paused);
  $t('pause').innerHTML = paused ? `${icon('play')} Riprendi` : `${icon('pause')} Pausa`;
  $t('pause').setAttribute('aria-pressed', String(paused));
}

// ── 3. fine ─────────────────────────────────────────────────────
function showFinished(early) {
  clearInterval(tickId); tickId = null;
  releaseAwake();
  const done = run;
  const secs = Math.max(0, elapsedSec() - (done.skipped || 0));   // tempo davvero fatto
  clear();
  lastIndex = -1;
  const f = findSession(done.planId, done.sid);
  const minutes = Math.max(1, Math.round(secs / 60));
  const already = f?.s?.done;
  mount(`
    <div class="t-wrap t-end-screen">
      <div class="t-main">
        <p class="t-eyebrow">${esc(done.title)}</p>
        <p class="t-big-check">${icon('check')}</p>
        <h2 class="t-title">${early ? 'Timer terminato' : 'Attività completata!'}</h2>
        <p class="t-total">Tempo <strong>${clock(secs)}</strong></p>
      </div>
      <div class="t-actions t-col">
        ${f && !already ? `<button class="btn primary big" type="button" data-t="mark">${icon('check')} Segna come fatta</button>` : ''}
        <button class="btn ghost big" type="button" data-t="close">Chiudi</button>
      </div>
    </div>`);
  ov.querySelector('[data-t="close"]').onclick = unmount;
  ov.querySelector('[data-t="mark"]')?.addEventListener('click', async () => {
    unmount();
    const g = findSession(done.planId, done.sid);
    if (!g || g.s.done) return;
    const write = (u) => state.store.updatePlan(done.planId, u).catch((err) => {
      toast('Salvataggio non riuscito: ' + (err.message || err), 'error'); throw err;
    });
    try { await completeSession(done.sid, g.s, write, { duration: minutes }); } catch { /* già avvisato */ }
  });
}

/** All'avvio (piani caricati): se c'era un timer in corso, lo riapre. */
export function resumeTimer() {
  if (ov || run) return;
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem(KEY)); } catch { saved = null; }
  if (!saved || saved.v !== 1 || !Array.isArray(saved.phases) || now() - saved.startedAt > MAX_AGE) { localStorage.removeItem(KEY); return; }
  if (!findSession(saved.planId, saved.sid)) return;
  run = saved;
  showRunning();
}

/** C'è un timer in corso? (per mostrare "Riprendi timer") */
export const timerRunning = () => !!run;
