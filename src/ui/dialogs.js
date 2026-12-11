// dialogs.js — fogli modali al posto di confirm()/prompt() (Promise; testo sempre via textContent).
import { $ } from '../utils/dom.js';

let queue = Promise.resolve();

function openSheet(build) {
  const run = () => new Promise((resolve) => {
    const dlg = $('#sheet');
    const body = $('#sheet-body');
    body.replaceChildren();
    let settled = false;
    const done = (v) => {
      if (settled) return;
      settled = true;
      dlg.onclose = null; dlg.oncancel = null; dlg.onclick = null;
      if (dlg.open) dlg.close();
      resolve(v);
    };
    build(body, done);
    dlg.oncancel = (e) => { e.preventDefault(); done(undefined); };   // Esc
    // un "close" vecchio (del foglio precedente) può arrivare quando questo è già aperto: conta solo se è chiuso davvero
    dlg.onclose = () => { if (!dlg.open) done(undefined); };
    dlg.onclick = (e) => { if (e.target === dlg) done(undefined); };   // clic sullo sfondo
    dlg.showModal();
    const f = body.querySelector('[autofocus]') || body.querySelector('input, textarea, button.primary');
    f?.focus();
  });
  const p = queue.then(run);
  queue = p.catch(() => {});
  return p;
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

function actions(...btns) {
  const row = el('div', 'sheet-actions');
  row.append(...btns);
  return row;
}

/** Ritorna true se confermato. opts: { title, message, ok, cancel, danger } */
export function askConfirm({ title, message = '', ok = 'Conferma', cancel = 'Annulla', danger = false }) {
  return openSheet((body, done) => {
    body.append(el('h2', 'sheet-title', title));
    if (message) body.append(el('p', 'sheet-msg', message));
    const no = el('button', 'btn ghost', cancel);
    const yes = el('button', 'btn primary' + (danger ? ' danger' : ''), ok);
    no.onclick = () => done(false);
    yes.onclick = () => done(true);
    body.append(actions(no, yes));
  }).then(v => v === true);
}

/** Ritorna il testo inserito (trim) oppure null. */
export function askText({ title, label = '', value = '', ok = 'Salva', maxLength = 120 }) {
  return openSheet((body, done) => {
    body.append(el('h2', 'sheet-title', title));
    const form = el('form', 'sheet-form');
    const lab = el('label', 'field');
    if (label) lab.append(el('span', 'field-label', label));
    const input = el('input');
    input.value = value; input.maxLength = maxLength; input.required = true; input.autofocus = true;
    lab.append(input);
    const no = el('button', 'btn ghost', 'Annulla'); no.type = 'button';
    const yes = el('button', 'btn primary', ok); yes.type = 'submit';
    no.onclick = () => done(null);
    form.onsubmit = (e) => { e.preventDefault(); const v = input.value.trim(); if (v) done(v); };
    form.append(lab, actions(no, yes));
    body.append(form);
    setTimeout(() => input.select(), 0);
  }).then(v => (typeof v === 'string' ? v : null));
}

/** Foglio libero: build(body, done) costruisce il contenuto; ritorna il valore passato a done. */
export function openCustom(build) { return openSheet(build); }
