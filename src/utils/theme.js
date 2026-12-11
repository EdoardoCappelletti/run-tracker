// theme.js — tema chiaro/scuro: segue il sistema finché l'utente non sceglie (scelta salvata nel browser).
// Duplicato minimo in index.html (script prima del primo paint): tenere allineati.
const KEY = 'run-tracker:theme';

export function savedTheme() {
  try { return localStorage.getItem(KEY); } catch { return null; }
}

export function resolveTheme(saved = savedTheme()) {
  if (saved === 'light' || saved === 'dark') return saved;
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function applyTheme(theme = resolveTheme()) {
  document.documentElement.dataset.theme = theme;
  const meta = document.querySelector('meta[name="theme-color"]:not([media])');
  if (meta) meta.content = theme === 'dark' ? '#121416' : '#f4f2ed';
  return theme;
}

export function toggleTheme() {
  const next = resolveTheme() === 'dark' ? 'light' : 'dark';
  try { localStorage.setItem(KEY, next); } catch {}
  return applyTheme(next);
}

export function watchSystemTheme() {
  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', () => {
    if (!savedTheme()) applyTheme();
  });
}
