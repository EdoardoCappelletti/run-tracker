// tour.js — guida rapida iniziale: 4 passi che illuminano i pulsanti principali della home con un fumetto.
// Parte da sola la prima volta (dopo l'accesso, in home, senza altri fogli aperti); si rivede da "Guida rapida".
// Se un pulsante non c'è ancora (es. nessun piano → niente "Prossima attività") il fumetto va al centro con un esempio.
import { state } from '../utils/state.js';
import { esc, icon } from '../utils/dom.js';
import { hasPendingShare } from './sharePlan.js';

const KEY = 'run-tracker:tour-v1';
const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

const demoBtns = (...b) => `<div class="tour-demo">${b.join('')}</div>`;
const fake = (cls, ic, label) => `<span class="btn ${cls} tour-fake">${ic ? icon(ic) : ''} ${esc(label)}</span>`;

function steps() {
  const list = [
    {
      target: '#btn-new',
      title: 'Crea il tuo piano',
      text: 'Da qui parte tutto: scegli uno dei <strong>piani consigliati</strong> (dal primo passo alla mezza maratona), crealo a mano o importa un file .csv.',
    },
    {
      target: '#next-up .next-up:not(.finished) .next-up-actions',
      title: 'La prossima attività',
      text: 'Ogni giorno trovi qui cosa fare. <strong>Avvia</strong> apre il timer che ti guida fase per fase; <strong>Fatta</strong> la segna e ti chiede com\'è andata (fatica, km, note). Se salti un allenamento, tocca <strong>Salta questa attività</strong>, qui sotto.',
      demo: demoBtns(fake('primary', 'play', 'Avvia'), fake('ghost', 'check', 'Fatta')),
    },
    {
      target: '#next-up a[href="#/diario"]',
      title: 'Progressi e diario',
      text: 'Il <strong>Diario</strong> raccoglie i totali dell\'anno, il calendario e tutte le attività con le note. Dentro ogni piano, la scheda <strong>Andamento</strong> mostra grafici e record.',
      demo: `<div class="tour-demo tour-year"><span class="tour-link">${icon('book')} Diario</span><span><strong>12</strong> attività</span><span><strong>48</strong> km</span></div>`,
    },
  ];
  if (!isStandalone()) {
    list.push({
      target: null,
      title: 'Mettila sulla Home',
      text: isIos()
        ? 'Per aprirla come un\'app, anche senza rete: in Safari tocca <strong>Condividi</strong> ' + icon('share') + ' e poi <strong>Aggiungi alla schermata Home</strong>.'
        : 'Per aprirla come un\'app, anche senza rete: dal menu del browser scegli <strong>Installa app</strong> o <strong>Aggiungi alla schermata Home</strong>.',
    });
  } else {
    list.push({
      target: '#app-version',
      title: 'Sempre aggiornata',
      text: 'L\'app si aggiorna da sola. Puoi rivedere questa guida quando vuoi da <strong>Guida rapida</strong>, qui in fondo.',
    });
  }
  return list;
}

let ov = null, idx = 0, list = [], onKey = null, onMove = null;

/** Prima volta: parte da sola (solo in home, con i piani caricati e nessun foglio aperto). */
export function maybeStartTour() {
  try { if (localStorage.getItem(KEY)) return; } catch { return; }
  if (!state.user || !state.plansLoaded || state.route.view !== 'home') return;
  if (document.querySelector('#sheet[open]') || document.querySelector('.timer-ov') || ov || hasPendingShare()) return;
  startTour();
}

export function startTour() {
  if (ov) return;
  if (state.route.view !== 'home') { location.hash = '#/'; }
  list = steps();
  idx = 0;
  ov = document.createElement('div');
  ov.className = 'tour';
  ov.setAttribute('role', 'dialog');
  ov.setAttribute('aria-modal', 'true');
  ov.setAttribute('aria-labelledby', 'tour-title');
  ov.innerHTML = '<div class="tour-spot" aria-hidden="true"></div><div class="tour-card"></div>';
  document.body.append(ov);
  document.body.classList.add('tour-open');
  onKey = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); end(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); go(idx + 1); }
    else if (e.key === 'ArrowLeft' && idx > 0) { e.preventDefault(); go(idx - 1); }
  };
  onMove = () => place();
  document.addEventListener('keydown', onKey, true);
  window.addEventListener('resize', onMove);
  window.addEventListener('scroll', onMove, { passive: true });
  ov.addEventListener('click', (e) => {
    const b = e.target.closest('[data-tour]');
    if (!b) return;
    if (b.dataset.tour === 'skip' || b.dataset.tour === 'end') end();
    if (b.dataset.tour === 'next') go(idx + 1);
    if (b.dataset.tour === 'prev') go(idx - 1);
  });
  setTimeout(() => { window.addEventListener('hashchange', end); go(0); }, 60);   // dopo il cambio di vista; poi un cambio pagina (es. indietro) chiude il tour
}

function go(i) {
  if (!ov) return;
  if (i >= list.length) return end();
  idx = Math.max(0, i);
  const s = list[idx];
  const last = idx === list.length - 1;
  const el = target(s);
  const card = ov.querySelector('.tour-card');
  card.innerHTML = `
    <p class="tour-step">${idx + 1} di ${list.length}</p>
    <h2 class="tour-title" id="tour-title">${esc(s.title)}</h2>
    <p class="tour-text">${s.text}</p>
    ${!el && s.demo ? s.demo : ''}
    <div class="tour-foot">
      ${last ? '<span></span>' : '<button class="link-btn tour-skip" type="button" data-tour="skip">Salta</button>'}
      <span class="tour-dots" aria-hidden="true">${list.map((_, j) => `<i class="${j === idx ? 'on' : ''}"></i>`).join('')}</span>
      <span class="tour-btns">
        ${idx > 0 ? `<button class="icon-btn tour-prev" type="button" data-tour="prev" aria-label="Indietro">${icon('back')}</button>` : ''}
        <button class="btn primary" type="button" data-tour="${last ? 'end' : 'next'}">${last ? 'Inizia' : 'Avanti'}</button>
      </span>
    </div>`;
  if (el) el.scrollIntoView({ block: 'center', behavior: 'instant' });
  place();
  card.querySelector('[data-tour="next"], [data-tour="end"]').focus({ preventScroll: true });
}

function target(s) {
  if (!s.target) return null;
  const el = document.querySelector(s.target);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return r.width && r.height ? el : null;
}

/** Posiziona la "luce" sul pulsante e il fumetto sotto (o sopra se non c'è spazio); senza bersaglio: al centro. */
function place() {
  if (!ov) return;
  const s = list[idx];
  const el = target(s);
  const spot = ov.querySelector('.tour-spot');
  const card = ov.querySelector('.tour-card');
  const vw = window.innerWidth, vh = window.innerHeight, pad = 8, gap = 14;
  const cw = Math.min(360, vw - 24);
  card.style.width = cw + 'px';
  if (!el) {
    spot.hidden = true;
    ov.classList.add('center');
    card.style.left = Math.round((vw - cw) / 2) + 'px';
    card.style.top = Math.max(16, Math.round((vh - card.offsetHeight) / 2)) + 'px';
    card.dataset.arrow = '';
    return;
  }
  ov.classList.remove('center');
  const r = el.getBoundingClientRect();
  spot.hidden = false;
  Object.assign(spot.style, { left: `${r.left - pad}px`, top: `${r.top - pad}px`, width: `${r.width + pad * 2}px`, height: `${r.height + pad * 2}px` });
  const ch = card.offsetHeight;
  const below = r.bottom + pad + gap + ch <= vh - 8;
  const top = below ? r.bottom + pad + gap : Math.max(8, r.top - pad - gap - ch);
  const left = Math.min(Math.max(12, r.left + r.width / 2 - cw / 2), vw - cw - 12);
  card.style.left = Math.round(left) + 'px';
  card.style.top = Math.round(top) + 'px';
  card.dataset.arrow = below ? 'up' : 'down';
  card.style.setProperty('--arrow-x', `${Math.round(Math.min(Math.max(24, r.left + r.width / 2 - left), cw - 24))}px`);
}

function end() {
  try { localStorage.setItem(KEY, '1'); } catch { /* niente spazio */ }
  document.removeEventListener('keydown', onKey, true);
  window.removeEventListener('resize', onMove);
  window.removeEventListener('scroll', onMove);
  window.removeEventListener('hashchange', end);
  ov?.remove();
  ov = null;
  document.body.classList.remove('tour-open');
  document.querySelector('#btn-new')?.focus({ preventScroll: true });
}
