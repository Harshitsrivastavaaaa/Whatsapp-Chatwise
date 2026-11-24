// --- Away Mode Enhancements ---
function updateAwayBubblePreview() {
  if (!awayBubblePreviewText) return;
  const raw = awayMessageText.value || '';
  awayBubblePreviewText.textContent = renderFormattedPreview(raw, 'Rahul');
}

awayMessageText?.addEventListener('input', updateAwayBubblePreview);

awayScheduleToggle?.addEventListener('change', () => {
  scheduleTimeRow?.classList.toggle('hidden', !awayScheduleToggle.checked);
});

function setAwayDirty(dirty) {
  awayFormDirty = dirty;
  awayDirtyHint?.classList.toggle('hidden', !dirty);
}

awayForm?.addEventListener('input', () => setAwayDirty(true));
awayForm?.addEventListener('change', () => setAwayDirty(true));

window.addEventListener('beforeunload', (e) => {
  if (awayFormDirty || aiFormDirty) e.preventDefault();
});

// The header switch saves immediately; the rest of the form waits for "Save"
awayEnabledToggle?.addEventListener('change', () => {
  if (!appConfig) return;
  persistConfig(
    { awayMode: { ...appConfig.awayMode, enabled: awayEnabledToggle.checked } },
    awayEnabledToggle.checked ? 'Away mode turned on' : 'Away mode turned off'
  );
});

function toMinutes(hhmm, fallback) {
  const [h, m] = String(hhmm || fallback).split(':').map(Number);
  return h * 60 + m;
}

// Same window logic as isWithinSchedule() in ruleEngine.js
function isWithinAwayWindow(startTime, endTime, now = new Date()) {
  const current = now.getHours() * 60 + now.getMinutes();
  const start = toMinutes(startTime, '22:00');
  const end = toMinutes(endTime, '08:00');
  return start <= end ? current >= start && current <= end : current >= start || current <= end;
}

function getAwayState(cfg) {
  const away = cfg?.awayMode || {};
  if (!cfg?.masterEnabled) {
    return { short: 'Paused', detail: 'Auto-Reply is switched off in the header, so no away replies are sent.', tone: 'off' };
  }
  if (!away.enabled) {
    return { short: 'Off', detail: 'Away mode is off. Only keyword rules will reply.', tone: 'off' };
  }
  if (!away.scheduleEnabled) {
    return { short: 'On', detail: 'Active all day: anyone whose message matches no rule gets the away reply.', tone: 'on' };
  }
  const schedule = `${away.startTime || '22:00'}–${away.endTime || '08:00'}`;
  if (isWithinAwayWindow(away.startTime, away.endTime)) {
    return { short: 'Active now', detail: `Active now, until ${away.endTime || '08:00'} (schedule ${schedule}).`, tone: 'on' };
  }
  return { short: `From ${away.startTime || '22:00'}`, detail: `Waiting: starts at ${away.startTime || '22:00'} (schedule ${schedule}).`, tone: 'waiting' };
}

function renderAwayState() {
  if (!appConfig) return;
  const state = getAwayState(appConfig);
  if (statAway) {
    statAway.textContent = state.short;
    statAway.dataset.tone = state.tone;
  }
  if (awayLiveStatus) {
    awayLiveStatus.textContent = state.detail;
    awayLiveStatus.dataset.tone = state.tone;
  }
}

// The schedule window depends on the clock, so re-check it every minute
setInterval(renderAwayState, 60 * 1000);
