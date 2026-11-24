// --- Page Navigation ---
const PAGES = {
  overviewTab: ['Overview', 'How your automation is doing'],
  aiTab: ['AI Assistant', 'Offline replies written by your local model'],
  rulesTab: ['Rules', 'Instant replies for known keywords, checked first'],
  awayTab: ['Away Mode', 'What people get when no rule or AI reply applies'],
  contactsTab: ['Contacts', 'Choose who gets automatic replies'],
  bulkTab: ['Broadcast', 'Send one message to a list of people who agreed to hear from you'],
  logsTab: ['Live Activity', 'Every message, and how it was handled'],
  settingsTab: ['Settings', 'Your WhatsApp connection and delivery options']
};

function switchTab(targetTabId) {
  if (!PAGES[targetTabId]) return;
  if (pageTitle) pageTitle.textContent = PAGES[targetTabId][0];
  if (pageSubtitle) pageSubtitle.textContent = PAGES[targetTabId][1];
  document.title = `${PAGES[targetTabId][0]} · WhatsApp Chatwise`;
  document.body.classList.remove('sidebar-open');
  history.replaceState(null, '', `#${targetTabId.replace('Tab', '')}`);
  window.scrollTo(0, 0);

  segmentButtons.forEach((btn) => {
    const isActive = btn.dataset.tab === targetTabId;
    btn.classList.toggle('active', isActive);
    if (isActive) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });

  tabPanes.forEach((pane) => {
    if (pane.id === targetTabId) {
      pane.classList.add('active');
    } else {
      pane.classList.remove('active');
    }
  });

  if (targetTabId === 'overviewTab') {
    chartShouldAnimate = true;
    renderOverview();
  }
  if (targetTabId === 'aiTab') refreshAiStatus();
  if (targetTabId === 'logsTab') {
    liveUnread = 0;
    liveUnreadBadge?.classList.add('hidden');
  }
}

function followLink(link) {
  switchTab(link.dataset.goto);
  const filter = link.dataset.logFilter;
  if (filter) document.querySelector(`.filter-pill[data-filter="${filter}"]`)?.click();
}

document.addEventListener('click', (e) => {
  const link = e.target.closest('[data-goto]');
  if (link) followLink(link);
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.matches?.('.stat-tile[data-goto]')) followLink(e.target);
});

// --- Collapsible Sidebar ---
const sidebarCollapseBtn = document.getElementById('sidebarCollapseBtn');

function setSidebarCollapsed(collapsed) {
  document.body.classList.toggle('sidebar-collapsed', collapsed);
  sidebarCollapseBtn?.setAttribute('aria-label', collapsed ? 'Expand sidebar' : 'Collapse sidebar');
  sidebarCollapseBtn?.setAttribute('title', collapsed ? 'Expand sidebar' : 'Collapse sidebar');
  try {
    localStorage.setItem('sidebar-collapsed', collapsed ? '1' : '');
  } catch {}
}

sidebarCollapseBtn?.addEventListener('click', () => {
  setSidebarCollapsed(!document.body.classList.contains('sidebar-collapsed'));
});

try {
  if (localStorage.getItem('sidebar-collapsed')) setSidebarCollapsed(true);
} catch {}

// --- Command Palette (Ctrl+K) ---
let commandSelected = 0;
let commandMatches = [];

function getCommands() {
  const pages = Object.entries(PAGES).map(([tab, [title]]) => ({
    group: 'Pages',
    icon: 'arrow-right',
    label: title,
    run: () => switchTab(tab)
  }));
  const master = appConfig?.masterEnabled;
  const actions = [
    { icon: 'plus-circle', label: 'New rule', run: () => { switchTab('rulesTab'); openAddRuleBtn?.click(); } },
    { icon: 'book-open', label: 'Browse rule templates', run: () => { switchTab('rulesTab'); openTemplateLibraryBtn?.click(); } },
    { icon: master ? 'pause-circle' : 'play-circle', label: master ? 'Turn Auto-Reply off' : 'Turn Auto-Reply on', run: () => masterEnabledToggle?.click() },
    { icon: 'sun-moon', label: 'Switch light or dark theme', run: () => themeToggleBtn?.click() },
    { icon: 'home', label: 'Go to home page', run: () => { location.href = '/'; } }
  ].map((item) => ({ ...item, group: 'Actions' }));
  const rules = (appConfig?.rules || []).map((rule) => ({
    group: 'Rules',
    icon: 'message-square',
    label: rule.name,
    keywords: (rule.keywords || []).join(' '),
    run: () => {
      switchTab('rulesTab');
      document.querySelector(`.rule-edit-btn[data-id="${CSS.escape(rule.id)}"]`)?.click();
    }
  }));
  return [...actions, ...pages, ...rules];
}

function renderCommands() {
  const query = commandInput.value.trim().toLowerCase();
  commandMatches = getCommands().filter((item) => `${item.label} ${item.keywords || ''}`.toLowerCase().includes(query));
  commandSelected = Math.min(commandSelected, Math.max(commandMatches.length - 1, 0));

  if (!commandMatches.length) {
    commandList.innerHTML = '<p class="command-empty">Nothing matches that search.</p>';
    return;
  }

  let lastGroup = '';
  commandList.innerHTML = commandMatches
    .map((item, index) => {
      const heading = item.group !== lastGroup ? `<div class="command-group">${item.group}</div>` : '';
      lastGroup = item.group;
      return `${heading}<button type="button" role="option" class="command-item${index === commandSelected ? ' selected' : ''}" aria-selected="${index === commandSelected}" data-index="${index}"><i data-lucide="${item.icon}"></i><span>${escapeHtml(item.label)}</span></button>`;
    })
    .join('');
  if (window.lucide) lucide.createIcons();
  commandList.querySelector('.selected')?.scrollIntoView({ block: 'nearest' });
}

function openCommandPalette() {
  if (!commandPalette || commandPalette.open) return;
  commandInput.value = '';
  commandSelected = 0;
  commandPalette.showModal();
  renderCommands();
  commandInput.focus();
}

function runCommand(index) {
  const item = commandMatches[index];
  if (!item) return;
  commandPalette.close();
  item.run();
}

document.getElementById('commandOpenBtn')?.addEventListener('click', openCommandPalette);

document.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    openCommandPalette();
  }
});

commandInput?.addEventListener('input', () => {
  commandSelected = 0;
  renderCommands();
});

commandInput?.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    const step = e.key === 'ArrowDown' ? 1 : -1;
    commandSelected = (commandSelected + step + commandMatches.length) % Math.max(commandMatches.length, 1);
    renderCommands();
  } else if (e.key === 'Enter') {
    e.preventDefault();
    runCommand(commandSelected);
  }
});

commandList?.addEventListener('click', (e) => {
  const item = e.target.closest('.command-item');
  if (item) runCommand(Number(item.dataset.index));
});

commandPalette?.addEventListener('click', (e) => {
  if (e.target === commandPalette) commandPalette.close();
});

window.addEventListener('hashchange', () => switchTab(`${location.hash.slice(1)}Tab`));

sidebarToggleBtn?.addEventListener('click', () => document.body.classList.add('sidebar-open'));
sidebarScrim?.addEventListener('click', () => document.body.classList.remove('sidebar-open'));

segmentButtons.forEach((btn) => {
  btn.addEventListener('click', () => switchTab(btn.dataset.tab));
});

dynamicIsland?.addEventListener('click', () => switchTab('settingsTab'));
