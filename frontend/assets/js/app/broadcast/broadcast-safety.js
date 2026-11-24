// --- Broadcast Safety ---
function formatRestrictionEnd(until) {
  return new Date(until).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

function setResumeNote(message, tone = '') {
  const note = document.getElementById('resumeNote');
  note.textContent = message;
  note.className = `import-note ${tone}${message ? '' : ' hidden'}`;
}

function renderBulkSafety() {
  const banner = document.getElementById('restrictionBanner');
  const panel = document.getElementById('resumePanel');
  if (!banner || !panel) return;

  banner.classList.toggle('hidden', !bulkRestriction);
  if (bulkRestriction) {
    document.getElementById('restrictionTitle').textContent = `WhatsApp restricted this number until ${formatRestrictionEnd(bulkRestriction.until)}`;
  }

  panel.classList.toggle('hidden', !bulkProgress);
  if (bulkProgress) {
    const { name, sent, total, remaining, legacy } = bulkProgress;
    document.getElementById('resumeTitle').textContent = `Unfinished: ${name}`;
    document.getElementById('resumeText').textContent = legacy
      ? `${sent} of ${total} were sent, but this campaign didn't save who. Paste your exact original list below, in the same order, then press the button to skip the first ${sent}.`
      : `${sent} of ${total} sent, ${remaining} left. Nobody who already got it will be included.`;
    document.getElementById('resumeBatchRow').classList.toggle('hidden', legacy);
    document.getElementById('resumeLegacyRow').classList.toggle('hidden', !legacy);
  }
  renderAttention();
}

async function refreshBulkSafety() {
  try {
    const safety = await (await fetch('/api/bulk/safety')).json();
    bulkRestriction = safety.restriction;
    bulkProgress = safety.progress;
    renderBulkSafety();
    clearTimeout(safetyRefreshTimer);
    if (bulkRestriction) {
      // setTimeout can't wait longer than about 24.8 days
      const wait = Math.min(bulkRestriction.until - Date.now() + 1000, 2 ** 31 - 1);
      safetyRefreshTimer = setTimeout(refreshBulkSafety, Math.max(wait, 1000));
    }
  } catch {}
}

document.getElementById('resumeLoadBtn')?.addEventListener('click', async () => {
  try {
    const res = await fetch('/api/bulk/progress/next', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ count: Number(document.getElementById('resumeBatchSize').value) })
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error);

    bulkRecipientsInput.value = body.text;
    if (body.template) {
      bulkTemplateInput.value = body.template;
      updateBulkPreview();
    }
    analyzeRecipients();
    activeResumeId = body.resumeId;
    const notes = [`Loaded the next ${body.count}. Check the list and message, then press Start Campaign.`];
    if (!body.template) notes.push('Add your message again, because this campaign did not save it.');
    if (bulkProgress?.hasImage && !bulkImageId) notes.push('This campaign had an image, so add it again if you want it included.');
    setResumeNote(notes.join(' '), 'success');
  } catch (err) {
    setResumeNote(err.message, 'error');
  }
});

document.getElementById('resumeImportBtn')?.addEventListener('click', async () => {
  try {
    const res = await fetch('/api/bulk/progress/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rawRecipients: bulkRecipientsInput.value })
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error);
    bulkRecipientsInput.value = '';
    analyzeRecipients();
    await refreshBulkSafety();
    setResumeNote('List saved. Now load a small batch when you are ready.', 'success');
  } catch (err) {
    setResumeNote(err.message, 'error');
  }
});

document.getElementById('resumeDiscardBtn')?.addEventListener('click', async () => {
  if (!confirm('Discard this saved progress? The app will no longer know who has already been messaged.')) return;
  await fetch('/api/bulk/progress', { method: 'DELETE' }).catch(() => {});
  activeResumeId = null;
  setResumeNote('');
  refreshBulkSafety();
});
