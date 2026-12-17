/** Light/dark preference. Applied before first paint from main.tsx (no inline script: the CSP forbids them). */
const KEY = 'vitrin-theme';

export function initTheme() {
  const stored = localStorage.getItem(KEY);
  const dark = stored ? stored === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.classList.toggle('dark', dark);
}

export function toggleTheme(): boolean {
  const dark = !document.documentElement.classList.contains('dark');
  document.documentElement.classList.toggle('dark', dark);
  localStorage.setItem(KEY, dark ? 'dark' : 'light');
  return dark;
}
