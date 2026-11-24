// --- Theme Switcher (Light / Dark Mode) ---
function updateThemeIcons(isDark) {
  if (isDark) {
    themeIconSun?.classList.remove('hidden');
    themeIconMoon?.classList.add('hidden');
  } else {
    themeIconSun?.classList.add('hidden');
    themeIconMoon?.classList.remove('hidden');
  }
}

function getActiveTheme() {
  const stored = localStorage.getItem('color-scheme');
  if (stored === 'dark' || stored === 'light') return stored;
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function applyTheme(theme) {
  localStorage.setItem('color-scheme', theme);
  document.documentElement.setAttribute('data-theme', theme);
  if (themeMeta) themeMeta.content = theme;
  updateThemeIcons(theme === 'dark');
}

themeToggleBtn?.addEventListener('click', () => {
  const current = getActiveTheme();
  const next = current === 'dark' ? 'light' : 'dark';
  applyTheme(next);
});

applyTheme(getActiveTheme());
