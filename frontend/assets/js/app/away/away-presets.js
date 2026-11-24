// Quick Presets
presetNightBtn?.addEventListener('click', () => {
  awayScheduleToggle.checked = true;
  scheduleTimeRow?.classList.remove('hidden');
  awayStartTime.value = '22:00';
  awayEndTime.value = '08:00';
  awayMessageText.value = 'Good evening {first_name}! 🌙 I am offline for the night. I have received your message and will get back to you first thing in the morning!';
  updateAwayBubblePreview();
  setAwayDirty(true);
  showToast('Preset loaded: Night Window. Click Save to apply.');
});

presetMeetingBtn?.addEventListener('click', () => {
  awayScheduleToggle.checked = false;
  scheduleTimeRow?.classList.add('hidden');
  awayMessageText.value = 'Hi {name}! 👋 I am currently in a meeting and cannot respond right now. If it is urgent, please call me directly!';
  updateAwayBubblePreview();
  setAwayDirty(true);
  showToast('Preset loaded: In Meeting. Click Save to apply.');
});

presetVacationBtn?.addEventListener('click', () => {
  awayScheduleToggle.checked = false;
  scheduleTimeRow?.classList.add('hidden');
  awayMessageText.value = '{greeting} {first_name}! 🏖️ I am currently away on holiday with limited internet connectivity. I will reply as soon as I am back!';
  updateAwayBubblePreview();
  setAwayDirty(true);
  showToast('Preset loaded: Vacation. Click Save to apply.');
});

presetAlwaysAwayBtn?.addEventListener('click', () => {
  awayScheduleToggle.checked = false;
  scheduleTimeRow?.classList.add('hidden');
  awayMessageText.value = '{greeting} {first_name}! 👋 Thanks for reaching out. I am away from my desk at the moment, but will text you back shortly.';
  updateAwayBubblePreview();
  setAwayDirty(true);
  showToast('Preset loaded: Always Active. Click Save to apply.');
});

awayForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const saved = await persistConfig(
    {
      awayMode: {
        enabled: awayEnabledToggle.checked,
        scheduleEnabled: awayScheduleToggle.checked,
        startTime: awayStartTime.value,
        endTime: awayEndTime.value,
        cooldownMinutes: Number(awayCooldown.value),
        message: awayMessageText.value
      }
    },
    'Away settings saved'
  );
  if (saved) setAwayDirty(false);
});

resetCooldownsBtn?.addEventListener('click', async () => {
  try {
    await fetch('/api/cooldowns/reset', { method: 'POST' });
    showToast('All contact cooldown timers reset');
  } catch {}
});
