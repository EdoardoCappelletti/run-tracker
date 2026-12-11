// shoes.js — scarpe e chilometri: riquadro in home, foglio "Le mie scarpe" (aggiungi, modifica, ritira, elimina),
// scelta delle scarpe nelle attività (chip) e avviso quando un paio si avvicina al limite o lo supera.
import { openCustom } from './dialogs.js';
import { esc, icon, toast } from '../utils/dom.js';
import { state } from '../utils/state.js';
import { shoesList, shoeAlerts, shoeUpdates, settingsWrite, settingsPlanId, SHOE_LIMIT } from '../logic/planStats.js';
import { formatDistance } from '../logic/csvPlan.js';
import { newId } from '../logic/planEdit.js';

const km = (n) => formatDistance(Math.round(n * 10) / 10);

/** Scrive nel record impostazioni (creandolo se serve). */
async function writeSettings(updates) {
  const w = settingsWrite(state.plans, updates);
  if (w.create) await state.store.createPlan(w.create);
  else await state.store.updatePlan(w.planId, w.updates);
}

/** Riquadro in home con le scarpe in uso ('' se non ce ne sono). */
export function shoesCard(plans) {
  const list = shoesList(plans).filter(x => !x.retired);
  if (!list.length) return '';
  return `
      <section class="shoes-card" aria-label="Scarpe">
        <div class="card-head">
          <span class="year-label">${icon('shoe')} Scarpe</span>
          <button class="link-btn card-edit" type="button" data-act="shoes">Gestisci</button>
        </div>
        ${list.map(x => `
          <div class="shoe-row ${x.state}">
            <div class="shoe-top"><strong>${esc(x.name)}</strong><span class="shoe-km"><b>${km(x.km)}</b> / ${x.limit} km</span></div>
            <div class="meter shoe-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${x.pct}" aria-label="${esc(x.name)}: ${x.pct}% del limite"><span style="width:${x.pct}%"></span></div>
            ${x.state === 'over' ? `<p class="shoe-msg">${icon('info')} Superato il limite: è ora di cambiarle.</p>`
              : x.state === 'warn' ? `<p class="shoe-msg">${icon('info')} Quasi da cambiare: mancano ${km(x.limit - x.km)} km.</p>` : ''}
          </div>`).join('')}
      </section>`;
}

/** Chip per scegliere le scarpe in un foglio ('' se non ci sono scarpe). */
export function shoePicker(selected) {
  const list = shoesList(state.plans).filter(x => !x.retired || x.id === selected);
  if (!list.length) return '';
  const chip = (id, label) => `<button type="button" class="chip${id === (selected || '') ? ' on' : ''}" data-shoe="${esc(id)}" aria-pressed="${id === (selected || '')}">${label}</button>`;
  return `
        <fieldset class="field shoe-pick"><legend class="field-label">Scarpe</legend>
          <div class="f-chips">${list.map(x => chip(x.id, `${icon('shoe')} ${esc(x.name)}`)).join('')}${chip('', 'Nessuna')}</div>
        </fieldset>`;
}

/** Collega i chip di shoePicker dentro `body`; ritorna () => id scelto ('' = nessuna). */
export function bindShoePicker(body, selected) {
  let cur = selected || '';
  body.querySelectorAll('[data-shoe]').forEach(b => {
    b.onclick = () => {
      cur = b.dataset.shoe;
      body.querySelectorAll('[data-shoe]').forEach(x => { const on = x.dataset.shoe === cur; x.classList.toggle('on', on); x.setAttribute('aria-pressed', String(on)); });
    };
  });
  return () => cur;
}

/** Prima di salvare un’attività: ritorna una funzione che, dopo, avvisa se un paio ha passato la soglia. */
export function watchShoes() {
  const before = shoesList(state.plans);
  return () => {
    for (const { shoe, level } of shoeAlerts(before, shoesList(state.plans))) {
      toast(level === 'over'
        ? `👟 ${shoe.name}: ${km(shoe.km)} km, oltre il limite di ${shoe.limit}. È ora di cambiarle.`
        : `👟 ${shoe.name}: ${km(shoe.km)} km su ${shoe.limit}. Presto da cambiare.`, 'record');
    }
  };
}

/** Foglio "Le mie scarpe": elenco → modulo (nuove o da modificare). */
export function manageShoes(startNew = false) {
  return openCustom((body, done) => {
    let confirmDelete = false;

    const list = () => {
      const all = shoesList(state.plans);
      const active = all.filter(x => !x.retired), retired = all.filter(x => x.retired);
      const row = (x) => `
        <button class="shoe-item ${x.state}" type="button" data-edit="${esc(x.id)}">
          <span class="shoe-item-main"><strong>${esc(x.name)}</strong>${x.isDefault && !x.retired ? ' <span class="shoe-def">di solito</span>' : ''}
            <span class="mute">${km(x.km)} / ${x.limit} km · ${x.sessions} ${x.sessions === 1 ? 'attività' : 'attività'}</span></span>
          <span class="meter shoe-bar"><span style="width:${x.pct}%"></span></span>
        </button>`;
      body.innerHTML = `
        <h2 class="sheet-title">Le mie scarpe</h2>
        <p class="mute x-intro">Quando segni un’attività scegli le scarpe: i km si sommano e ti avviso verso il limite (di solito 600–800 km).</p>
        ${active.length ? `<div class="shoe-list">${active.map(row).join('')}</div>` : '<p class="empty-note mute">Nessun paio ancora.</p>'}
        <button class="extra-add" type="button" data-x="new">${icon('plus')} Aggiungi scarpe</button>
        ${retired.length ? `<details class="shoe-retired"><summary>Ritirate <span class="count">${retired.length}</span></summary><div class="shoe-list">${retired.map(row).join('')}</div></details>` : ''}
        <div class="sheet-actions"><button class="btn primary" type="button" data-x="close">Fatto</button></div>`;
    };

    const form = (id) => {
      const x = id ? shoesList(state.plans).find(s => s.id === id) : null;
      const isFirst = !shoesList(state.plans).some(s => !s.retired);
      confirmDelete = false;
      body.innerHTML = `
        <h2 class="sheet-title">${x ? esc(x.name) : 'Nuove scarpe'}</h2>
        <form class="sheet-form" novalidate>
          <label class="field"><span class="field-label">Nome</span>
            <input name="name" maxlength="60" autocomplete="off" placeholder="es. Pegasus 41 blu" value="${esc(x?.name || '')}"></label>
          <div class="field-row">
            <label class="field"><span class="field-label">Km già fatti <span class="mute">(prima dell'app)</span></span>
              <input name="startKm" inputmode="decimal" autocomplete="off" placeholder="0" value="${x?.startKm ? esc(km(x.startKm)) : ''}"></label>
            <label class="field"><span class="field-label">Da cambiare a</span>
              <input name="limit" inputmode="numeric" autocomplete="off" placeholder="${SHOE_LIMIT}" value="${esc(String(x?.limit || SHOE_LIMIT))}"></label>
          </div>
          <div class="f-chips shoe-limits">${[500, 600, 700, 800].map(n => `<button type="button" class="chip" data-limit="${n}">${n} km</button>`).join('')}</div>
          <label class="check-line"><input type="checkbox" name="def"${x ? (x.isDefault ? ' checked' : '') : isFirst ? ' checked' : ''}${x?.retired ? ' disabled' : ''}> Proponile di solito per corse e camminate</label>
          ${x ? `<p class="mute shoe-stat">${km(x.km)} km in tutto · ${x.sessions} ${x.sessions === 1 ? 'attività' : 'attività'}${x.last ? ` · ultima il ${x.last.split('-').reverse().join('/')}` : ''}</p>` : ''}
          <p class="form-error" role="alert" hidden></p>
          <div class="sheet-actions">
            <button class="btn ghost" type="button" data-x="back">Indietro</button>
            <button class="btn primary" type="submit">Salva</button>
          </div>
          ${x ? `<div class="shoe-more">
            <button class="link-btn" type="button" data-x="retire">${x.retired ? 'Rimetti in uso' : 'Ritira (non le uso più)'}</button>
            <button class="link-btn danger-text" type="button" data-x="delete">Elimina</button>
          </div>` : ''}
        </form>`;
      const f = body.querySelector('form');
      const el = (n) => f.elements.namedItem(n);
      body.querySelectorAll('[data-limit]').forEach(b => { b.onclick = () => { el('limit').value = b.dataset.limit; }; });
      f.onsubmit = async (e) => {
        e.preventDefault();
        const err = body.querySelector('.form-error');
        const name = el('name').value.trim();
        const start = el('startKm').value.trim() ? Number(el('startKm').value.trim().replace(/\s|km/gi, '').replace(',', '.')) : 0;
        const limit = Number(String(el('limit').value).replace(',', '.')) || SHOE_LIMIT;
        const bad = !name ? 'Scrivi un nome, es. "Pegasus blu".'
          : !Number.isFinite(start) || start < 0 || start > 10000 ? 'Km già fatti: un numero, es. 120.'
          : limit < 50 || limit > 5000 ? 'Da cambiare a: un numero tra 50 e 5000 km.' : '';
        if (bad) { err.textContent = bad; err.hidden = false; return; }
        const sid = id || newId('sh');
        const u = shoeUpdates(sid, { name, limit, startKm: start }, Date.now(), !id);
        const settings = state.plans?.[settingsPlanId(state.plans)];
        if (el('def').checked && !x?.retired) u.defaultShoe = sid;
        else if (settings?.defaultShoe === sid) u.defaultShoe = null;
        try { await writeSettings(u); } catch (er) { toast('Salvataggio non riuscito: ' + (er.message || er), 'error'); return; }
        toast(id ? 'Scarpe aggiornate' : `Aggiunte: ${name}`, 'ok');
        list();
      };
      body.querySelector('[data-x="back"]').onclick = () => list();
      body.querySelector('[data-x="retire"]')?.addEventListener('click', async () => {
        const settings = state.plans?.[settingsPlanId(state.plans)];
        const u = { [`shoes/${id}/retired`]: x.retired ? null : true };
        if (!x.retired && settings?.defaultShoe === id) u.defaultShoe = null;
        await writeSettings(u);
        toast(x.retired ? `${x.name}: di nuovo in uso` : `${x.name}: ritirate. I km restano nel diario.`, 'ok');
        list();
      });
      body.querySelector('[data-x="delete"]')?.addEventListener('click', async (e) => {
        if (!confirmDelete) { confirmDelete = true; e.target.textContent = 'Tocca di nuovo per eliminarle'; return; }
        const settings = state.plans?.[settingsPlanId(state.plans)];
        const u = { [`shoes/${id}`]: null };
        if (settings?.defaultShoe === id) u.defaultShoe = null;
        await writeSettings(u);
        toast(`${x.name} eliminate (le attività restano)`, 'ok');
        list();
      });
      setTimeout(() => (id ? null : el('name').focus()), 0);
    };

    body.addEventListener('click', (e) => {
      const b = e.target.closest('[data-edit], [data-x="new"], [data-x="close"]');
      if (!b) return;
      if (b.dataset.edit) form(b.dataset.edit);
      else if (b.dataset.x === 'new') form(null);
      else done(true);
    });
    if (startNew) form(null); else list();
  });
}
