// authForms.js — fogli "Registrati", "Accedi" e "Password dimenticata?" (email vera + password, Firebase Auth).
// Un solo foglio che cambia modalità; resta aperto finché l'operazione non riesce, con l'errore in italiano.
// Campi con autocomplete giusti (email / new-password / current-password) così iPhone e i browser
// propongono e salvano la password (Portachiavi iCloud, Google Password Manager).
import { openCustom } from './dialogs.js';
import { esc, icon } from '../utils/dom.js';

export const MIN_PASSWORD = 8;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Messaggio in italiano per un errore di Firebase Auth. */
export function authMessage(err) {
  switch (err?.code) {
    case 'auth/email-already-in-use': return 'Questa email è già registrata: usa “Accedi” (o “Password dimenticata?”).';
    case 'auth/invalid-email': case 'auth/missing-email': return 'Email non valida.';
    case 'auth/weak-password': case 'auth/missing-password': case 'auth/password-does-not-meet-requirements':
      return `La password deve avere almeno ${MIN_PASSWORD} caratteri.`;
    case 'auth/invalid-credential': case 'auth/invalid-login-credentials': case 'auth/wrong-password': case 'auth/user-not-found':
      return 'Email o password non corrette.';
    case 'auth/too-many-requests': return 'Troppi tentativi: riprova tra qualche minuto, oppure reimposta la password.';
    case 'auth/network-request-failed': return 'Nessuna connessione: controlla la rete e riprova.';
    case 'auth/user-disabled': return 'Questo account è stato disattivato.';
    case 'auth/operation-not-allowed': return 'Questo metodo di accesso non è attivo.';
    case 'auth/account-exists-with-different-credential':
      return 'Questa email è già registrata con una password: usa “Accedi” con email e password.';
    case 'auth/unauthorized-domain': return 'Accesso non consentito da questo indirizzo: apri run-tracker.web.app.';
    default: return 'Non è andata: ' + (err?.message || err || 'errore sconosciuto');
  }
}

/** Errori da ignorare (l'utente ha chiuso il popup di Google). */
export function isCancelled(err) {
  return err?.code === 'auth/popup-closed-by-user' || err?.code === 'auth/cancelled-popup-request';
}

/** Validazione lato app (Firebase ricontrolla comunque). Ritorna il messaggio d'errore o ''. */
export function checkCredentials(mode, email, password) {
  if (!EMAIL_RE.test(String(email).trim())) return 'Scrivi un indirizzo email valido.';
  if (mode === 'reset') return '';
  if (!password) return 'Scrivi la password.';
  if (mode === 'signup' && password.length < MIN_PASSWORD) return `La password deve avere almeno ${MIN_PASSWORD} caratteri.`;
  return '';
}

const TEXT = {
  signup: { title: 'Registrati', ok: 'Crea account', lead: 'Usa un’email vera: serve per reimpostare la password se la dimentichi.' },
  signin: { title: 'Accedi', ok: 'Accedi', lead: '' },
  reset: { title: 'Password dimenticata?', ok: 'Invia il link', lead: 'Ti mandiamo un’email con un link per scegliere una nuova password.' },
};

/**
 * Apre il foglio in modalità 'signup' | 'signin' | 'reset'. `store` deve avere signUpEmail, signInEmail, resetPassword.
 * Si chiude da solo quando l'accesso riesce (l'app poi riceve l'utente da onUser).
 */
export function authSheet(store, mode = 'signin') {
  let email = '';
  return openCustom((body, done) => {
    const render = (m, notice = '') => {
      const t = TEXT[m];
      const pwd = m !== 'reset';
      body.innerHTML = `
        <h2 class="sheet-title">${esc(t.title)}</h2>
        ${t.lead ? `<p class="mute auth-lead">${esc(t.lead)}</p>` : ''}
        ${notice ? `<p class="auth-notice" role="status">${notice}</p>` : ''}
        <form class="sheet-form auth-form" novalidate>
          <label class="field"><span class="field-label">Email</span>
            <input name="email" type="email" inputmode="email" autocomplete="${m === 'signup' ? 'email' : 'username'}"
              autocapitalize="off" autocorrect="off" spellcheck="false" maxlength="200" value="${esc(email)}" required ${email && pwd ? '' : 'autofocus'}></label>
          ${pwd ? `
          <label class="field"><span class="field-label">Password</span>
            <span class="pwd-wrap">
              <input name="password" type="password" autocomplete="${m === 'signup' ? 'new-password' : 'current-password'}"
                ${m === 'signup' ? `minlength="${MIN_PASSWORD}"` : ''} maxlength="200" required ${email ? 'autofocus' : ''}>
              <button class="icon-btn pwd-eye" type="button" data-x="eye" aria-label="Mostra password" aria-pressed="false">${icon('eye')}</button>
            </span>
            ${m === 'signup' ? `<span class="hint">Almeno ${MIN_PASSWORD} caratteri.</span>` : ''}
          </label>` : ''}
          ${m === 'signin' ? '<button class="link-btn auth-forgot" type="button" data-x="reset">Password dimenticata?</button>' : ''}
          <p class="form-error" role="alert" hidden></p>
          <div class="sheet-actions">
            <button class="btn ghost" type="button" data-x="cancel">Annulla</button>
            <button class="btn primary" type="submit">${esc(t.ok)}</button>
          </div>
          <p class="auth-switch mute">${
            m === 'signup' ? 'Hai già un account? <button class="link-btn" type="button" data-x="signin">Accedi</button>'
            : m === 'signin' ? 'Non hai un account? <button class="link-btn" type="button" data-x="signup">Registrati</button>'
            : '<button class="link-btn" type="button" data-x="signin">Torna ad Accedi</button>'}</p>
        </form>`;

      const form = body.querySelector('form');
      const err = body.querySelector('.form-error');
      const submit = form.querySelector('button[type=submit]');
      const emailIn = form.elements.namedItem('email');
      const pwdIn = form.elements.namedItem('password');
      const showErr = (msg) => { err.textContent = msg; err.hidden = !msg; };
      const go = (next) => { email = emailIn.value.trim(); render(next); };

      body.querySelector('[data-x="cancel"]').onclick = () => done(null);
      body.querySelectorAll('[data-x="signin"], [data-x="signup"], [data-x="reset"]').forEach(b => { b.onclick = () => go(b.dataset.x); });
      const eye = body.querySelector('[data-x="eye"]');
      if (eye) eye.onclick = () => {
        const show = pwdIn.type === 'password';
        pwdIn.type = show ? 'text' : 'password';
        eye.setAttribute('aria-pressed', String(show));
        eye.setAttribute('aria-label', show ? 'Nascondi password' : 'Mostra password');
        eye.innerHTML = icon(show ? 'eyeOff' : 'eye');
        pwdIn.focus();
      };

      form.onsubmit = async (e) => {
        e.preventDefault();
        const em = emailIn.value.trim();
        const pw = pwdIn?.value || '';
        const bad = checkCredentials(m, em, pw);
        if (bad) { showErr(bad); (bad.includes('email') ? emailIn : pwdIn)?.focus(); return; }
        showErr('');
        submit.disabled = true;
        const label = submit.textContent;
        submit.textContent = m === 'reset' ? 'Invio…' : 'Attendi…';
        try {
          if (m === 'signup') await store.signUpEmail(em, pw);
          else if (m === 'signin') await store.signInEmail(em, pw);
          else {
            await store.resetPassword(em);
            email = em;
            // stesso messaggio anche se l'email non esiste (non si rivela chi è registrato)
            render('signin', `Se <strong>${esc(em)}</strong> è registrata, ti abbiamo mandato un link per scegliere una nuova password. Controlla anche lo spam, poi accedi qui.`);
            return;
          }
          done(true);
        } catch (ex) {
          if (m === 'reset' && (ex?.code === 'auth/user-not-found')) {
            render('signin', `Se <strong>${esc(em)}</strong> è registrata, ti abbiamo mandato un link per scegliere una nuova password. Controlla anche lo spam, poi accedi qui.`);
            return;
          }
          console.error(ex);
          showErr(authMessage(ex));
          submit.disabled = false; submit.textContent = label;
          if (ex?.code === 'auth/email-already-in-use') emailIn.focus();
        }
      };
      (email && pwdIn ? pwdIn : emailIn).focus();
    };
    render(mode);
  }).then(v => v ?? null);
}
