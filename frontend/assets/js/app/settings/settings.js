// --- Config Rendering & Saving ---
function renderConfig(cfg) {
  appConfig = cfg;
  if (masterEnabledToggle) masterEnabledToggle.checked = Boolean(cfg.masterEnabled);
  if (dmOnlyToggle) dmOnlyToggle.checked = Boolean(cfg.dmOnly);
  if (typingIndicatorToggle) typingIndicatorToggle.checked = Boolean(cfg.typingIndicator);
  if (defaultDelayInput) defaultDelayInput.value = cfg.defaultDelaySeconds ?? 2;
  if (manualPauseInput) manualPauseInput.value = cfg.manualPauseMinutes ?? 30;
  if (contactCooldownInput) contactCooldownInput.value = cfg.contactCooldownSeconds ?? 60;

  const away = cfg.awayMode || {};
  if (awayEnabledToggle) awayEnabledToggle.checked = Boolean(away.enabled);
  // Don't wipe edits the user hasn't saved yet when another change re-renders the config
  if (!awayFormDirty) {
    if (awayScheduleToggle) awayScheduleToggle.checked = Boolean(away.scheduleEnabled);
    scheduleTimeRow?.classList.toggle('hidden', !away.scheduleEnabled);
    if (awayStartTime) awayStartTime.value = away.startTime || '22:00';
    if (awayEndTime) awayEndTime.value = away.endTime || '08:00';
    if (awayCooldown) awayCooldown.value = away.cooldownMinutes ?? 30;
    if (awayMessageText) awayMessageText.value = away.message || '';
    updateAwayBubblePreview();
  }
  renderAwayState();

  renderAiSettings(cfg.ai || {});
  renderKnowledgeModeHint();

  const cf = cfg.contactFilter || { mode: 'blacklist', whitelist: [], blacklist: [] };
  if (contactFilterMode) contactFilterMode.value = cf.mode || 'blacklist';
  if (blacklistCount) blacklistCount.textContent = (cf.blacklist || []).length;
  if (whitelistCount) whitelistCount.textContent = (cf.whitelist || []).length;
  renderContacts();

  const rules = cfg.rules || [];
  if (rulesCountBadge) rulesCountBadge.textContent = rules.length;
  renderRules(rules);

  // Feed "Block" buttons depend on the blacklist, and stats on the rule list
  applyLogsFilter();
}

async function persistConfig(partial, successMessage = 'Settings saved') {
  try {
    const res = await fetch('/api/config', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(partial)
    });
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      throw new Error(body?.error || `server responded ${res.status}`);
    }
    const updated = await res.json();
    renderConfig(updated);
    showToast(successMessage);
    return true;
  } catch (err) {
    showToast(`⚠️ Failed to save: ${err.message}`);
    // Re-sync controls (e.g. switches) that were flipped optimistically
    if (appConfig) renderConfig(appConfig);
    return false;
  }
}

masterEnabledToggle?.addEventListener('change', () => {
  persistConfig({ masterEnabled: masterEnabledToggle.checked });
});

dmOnlyToggle?.addEventListener('change', () => {
  persistConfig({ dmOnly: dmOnlyToggle.checked });
});

typingIndicatorToggle?.addEventListener('change', () => {
  persistConfig({ typingIndicator: typingIndicatorToggle.checked });
});

defaultDelayInput?.addEventListener('change', () => {
  persistConfig({ defaultDelaySeconds: Number(defaultDelayInput.value) });
});

manualPauseInput?.addEventListener('change', () => {
  persistConfig({ manualPauseMinutes: Number(manualPauseInput.value) });
});

contactCooldownInput?.addEventListener('change', () => {
  persistConfig({ contactCooldownSeconds: Number(contactCooldownInput.value) });
});
