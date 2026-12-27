import { useSyncExternalStore } from 'react';

// Tema da interface: 'dark' | 'light' | 'system'. O index.html aplica o mesmo valor antes da primeira pintura.
const KEY = 'rubro.theme';
export const THEMES = [['dark', 'Escuro'], ['light', 'Claro'], ['system', 'Igual ao aparelho']];
const media = () => window.matchMedia('(prefers-color-scheme: dark)');
const listeners = new Set();

export function getTheme() {
  try { const t = localStorage.getItem(KEY); return THEMES.some(([k]) => k === t) ? t : 'dark'; } catch { return 'dark'; }
}
export const isDark = (t = getTheme()) => t === 'dark' || (t === 'system' && media().matches);

function apply() {
  document.documentElement.classList.toggle('dark', isDark());
  listeners.forEach((l) => l());
}
export function setTheme(t) {
  try { localStorage.setItem(KEY, t); } catch { /* navegação privada: vale só nesta aba */ }
  apply();
}
media().addEventListener('change', () => getTheme() === 'system' && apply());

const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };
export function useTheme() {
  const theme = useSyncExternalStore(subscribe, getTheme);
  return { theme, dark: isDark(theme), setTheme };
}
