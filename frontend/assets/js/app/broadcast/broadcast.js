// --- Bulk Broadcast Controller ---
function updateBulkPreview() {
  const rawTemplate = bulkTemplateInput.value || '';
  const now = new Date();
  const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  bulkPreviewText.textContent = renderFormattedPreview(rawTemplate, 'Alex') || 'Type your message template above to preview...';
  if (bulkPreviewTime) bulkPreviewTime.textContent = timeStr;
}

bulkTemplateInput?.addEventListener('input', updateBulkPreview);

// --- Country Codes ---
const { COMMON_COUNTRY_CODES, COUNTRY_CODES, countMissingCountryCodes, addCountryCode } = window.CountryCodes;
let textBeforeCountryCode = null;

function renderCountryOptions() {
  if (!countryCodeSelect) return;
  const option = ([name, code]) => `<option value="${code}">${escapeHtml(name)} (+${code})</option>`;
  countryCodeSelect.innerHTML =
    '<option value="">Choose a country…</option>' +
    `<optgroup label="Common">${COMMON_COUNTRY_CODES.map(option).join('')}</optgroup>` +
    `<optgroup label="All countries">${COUNTRY_CODES.map(option).join('')}</optgroup>`;
  try {
    countryCodeSelect.value = localStorage.getItem('default-country-code') || '';
  } catch {}
}

function updateCountryCodeBar() {
  if (!countryCodeBar) return;
  const missing = countMissingCountryCodes(bulkRecipientsInput.value);
  const code = countryCodeSelect.value;
  countryCodeBar.classList.toggle('hidden', missing === 0);
  countryCodeStatus.textContent = `${missing} ${missing === 1 ? 'number has' : 'numbers have'} no country code`;
  countryCodeApplyBtn.disabled = !code;
  countryCodeApplyBtn.textContent = code ? `Add +${code} to ${missing}` : 'Add code';
}

countryCodeSelect?.addEventListener('change', () => {
  try {
    localStorage.setItem('default-country-code', countryCodeSelect.value);
  } catch {}
  updateCountryCodeBar();
});

countryCodeApplyBtn?.addEventListener('click', () => {
  const code = countryCodeSelect.value;
  const missing = countMissingCountryCodes(bulkRecipientsInput.value);
  if (!code || !missing) return;
  textBeforeCountryCode = bulkRecipientsInput.value;
  bulkRecipientsInput.value = addCountryCode(bulkRecipientsInput.value, code);
  countryCodeDoneText.textContent = `Added +${code} to ${missing} ${missing === 1 ? 'number' : 'numbers'}.`;
  countryCodeDone.classList.remove('hidden');
  bulkImportNote?.classList.add('hidden');
  analyzeRecipients();
});

countryCodeUndoBtn?.addEventListener('click', () => {
  if (textBeforeCountryCode === null) return;
  bulkRecipientsInput.value = textBeforeCountryCode;
  textBeforeCountryCode = null;
  countryCodeDone.classList.add('hidden');
  analyzeRecipients();
});

renderCountryOptions();

async function analyzeRecipients() {
  updateCountryCodeBar();
  const raw = bulkRecipientsInput.value || '';
  try {
    const res = await fetch('/api/bulk/parse', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ rawRecipients: raw })
    });
    const data = await res.json();
    bulkRecipientsParsedCount.textContent = `${data.count} valid number${data.count === 1 ? '' : 's'} detected`;
    metricTotal.textContent = data.count;
    metricPending.textContent = data.count;
  } catch {}
}

bulkRecipientsInput?.addEventListener('input', () => {
  // Undoing would throw away whatever was typed after the code was added
  textBeforeCountryCode = null;
  countryCodeDone?.classList.add('hidden');
  analyzeRecipients();
});

loadSampleContactsBtn?.addEventListener('click', () => {
  bulkRecipientsInput.value =
    `919876543210, Alex, Product Lead\n` +
    `919876543211, Maria, Designer\n` +
    `919876543212, David, Founder\n` +
    `919876543213, Priya, Marketing`;
  analyzeRecipients();
  showToast('Sample contacts loaded!');
});

function showImportNote(message, tone = '') {
  if (!bulkImportNote) return;
  bulkImportNote.textContent = message;
  bulkImportNote.className = `import-note ${tone}`;
}

async function importPdfRecipients(file) {
  showImportNote(`Reading ${file.name}…`);
  try {
    const res = await fetch('/api/bulk/parse-pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/pdf' },
      body: file
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);

    if (!data.contacts.length) {
      showImportNote(`No phone numbers found in ${file.name}.`, 'warning');
      return;
    }

    bulkRecipientsInput.value = data.text;
    analyzeRecipients();

    const count = data.contacts.length;
    const notes = [`Found ${count} ${count === 1 ? 'contact' : 'contacts'} in ${data.pages} ${data.pages === 1 ? 'page' : 'pages'}. Check the list before sending.`];
    if (data.withoutName) notes.push(`${data.withoutName} ${data.withoutName === 1 ? 'number has' : 'numbers have'} no name.`);
    showImportNote(notes.join(' '), 'success');
  } catch (err) {
    showImportNote(err.message, 'error');
  }
}

bulkCsvFileInput?.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  e.target.value = ''; // Choosing the same file again should work too
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    importPdfRecipients(file);
    return;
  }
  bulkImportNote?.classList.add('hidden');
  const reader = new FileReader();
  reader.onload = (event) => {
    bulkRecipientsInput.value = event.target?.result || '';
    analyzeRecipients();
    showToast(`Loaded ${file.name}`);
  };
  reader.readAsText(file);
});

function renderBulkStatus(status) {
  if (!status) return;
  const finished = currentBulkStatus && ['running', 'paused'].includes(currentBulkStatus.status) && !['running', 'paused'].includes(status.status);
  currentBulkStatus = status;
  if (finished) {
    activeResumeId = null;
    setResumeNote('');
    refreshBulkSafety();
  }

  const {
    status: campaignStatus,
    total,
    sent,
    failed,
    currentIndex,
    progressPercent,
    infoMessage,
    logs = []
  } = status;

  metricTotal.textContent = total;
  metricSent.textContent = sent;
  metricFailed.textContent = failed;
  metricPending.textContent = Math.max(0, total - (sent + failed));

  const pct = progressPercent || 0;
  bulkProgressPercent.textContent = `${pct}%`;
  bulkProgressFill.style.width = `${pct}%`;

  const isRunning = campaignStatus === 'running';
  const isPaused = campaignStatus === 'paused';

  bulkProgressFill.classList.toggle('running', isRunning);

  if (isRunning) {
    startBulkBtn.classList.add('hidden');
    pauseBulkBtn.classList.remove('hidden');
    resumeBulkBtn.classList.add('hidden');
    stopBulkBtn.classList.remove('hidden');
    bulkLiveStatusBanner.classList.remove('hidden');
    bulkProgressStatus.textContent = `Broadcasting (${currentIndex || 0}/${total})`;
  } else if (isPaused) {
    startBulkBtn.classList.add('hidden');
    pauseBulkBtn.classList.add('hidden');
    resumeBulkBtn.classList.remove('hidden');
    stopBulkBtn.classList.remove('hidden');
    bulkLiveStatusBanner.classList.remove('hidden');
    bulkProgressStatus.textContent = `Paused (${sent + failed}/${total})`;
  } else {
    startBulkBtn.classList.remove('hidden');
    pauseBulkBtn.classList.add('hidden');
    resumeBulkBtn.classList.add('hidden');
    stopBulkBtn.classList.add('hidden');
    bulkLiveStatusBanner.classList.add('hidden');
    bulkProgressStatus.textContent = campaignStatus === 'completed' ? 'Completed' : 'Idle • Ready';
  }

  if (infoMessage) {
    bulkLiveStatusText.textContent = infoMessage;
  }

  if (logs.length > 0) {
    bulkLogsStream.innerHTML = logs
      .slice(0, 50)
      .map(
        (log) => `
        <div class="activity-entry ${log.status}">
          <div class="activity-meta">
            <div class="activity-recipient">
              #${log.index || ''} +${escapeHtml(log.phone)} ${log.name ? `• ${escapeHtml(log.name)}` : ''}
              <span class="tag-badge" style="margin-left:6px; font-size:0.7rem;">${log.status}</span>
              ${log.hasImage ? '<span class="kw-badge" style="margin-left:4px;">With image</span>' : ''}
            </div>
            <div class="activity-msg">${escapeHtml(log.message)}</div>
            ${log.error ? `<div style="color:var(--ios-red); font-size:0.75rem; margin-top:2px;">⚠️ ${escapeHtml(log.error)}</div>` : ''}
          </div>
          <div class="activity-time">${new Date(log.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</div>
        </div>
      `
      )
      .join('');
  }
}

bulkCampaignForm?.addEventListener('submit', async (e) => {
  e.preventDefault();

  const rawRecipients = bulkRecipientsInput.value.trim();
  const template = bulkTemplateInput.value.trim();

  if (!rawRecipients) {
    showToast('Please add at least one recipient number');
    return;
  }
  if (!template) {
    showToast('Please enter a message template');
    return;
  }

  const isTest = bulkDryRunToggle.checked;
  if (bulkRestriction && !isTest) {
    showToast(`Sending is blocked until ${formatRestrictionEnd(bulkRestriction.until)}`);
    return;
  }
  if (bulkProgress && !activeResumeId && !isTest) {
    const unsaved = `Starting a new campaign replaces your saved progress for "${bulkProgress.name}" (${bulkProgress.remaining} not sent). Continue?`;
    if (!confirm(unsaved)) return;
  }

  const missingCodes = countMissingCountryCodes(rawRecipients);
  if (missingCodes && !bulkDryRunToggle.checked) {
    const warning = `${missingCodes} ${missingCodes === 1 ? 'number has' : 'numbers have'} no country code, so the message may reach the wrong person. Send anyway?`;
    if (!confirm(warning)) return;
  }

  const payload = {
    name: campaignNameInput.value.trim() || 'Bulk Broadcast',
    rawRecipients,
    template,
    minDelay: Number(bulkMinDelay.value) || 4,
    maxDelay: Number(bulkMaxDelay.value) || 8,
    typingSimulation: bulkTypingToggle.checked,
    batchSize: bulkBatchPauseToggle.checked ? 20 : 0,
    batchPauseSeconds: 25,
    dryRun: bulkDryRunToggle.checked,
    imageId: bulkImageId,
    resumeId: activeResumeId
  };

  try {
    startBulkBtn.disabled = true;
    const res = await fetch('/api/bulk/start', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    if (!data.ok) throw new Error(data.error || 'Failed to start campaign');

    showToast(payload.dryRun ? '🧪 Test campaign launched!' : '🚀 Campaign started!');
    renderBulkStatus(data.status);
  } catch (err) {
    showToast(`Error: ${err.message}`);
  } finally {
    startBulkBtn.disabled = false;
  }
});

pauseBulkBtn?.addEventListener('click', async () => {
  try {
    const res = await fetch('/api/bulk/pause', { method: 'POST' });
    const data = await res.json();
    renderBulkStatus(data.status);
    showToast('Campaign paused');
  } catch {}
});

resumeBulkBtn?.addEventListener('click', async () => {
  try {
    const res = await fetch('/api/bulk/resume', { method: 'POST' });
    const data = await res.json();
    renderBulkStatus(data.status);
    showToast('Campaign resumed');
  } catch {}
});

stopBulkBtn?.addEventListener('click', async () => {
  if (!confirm('Are you sure you want to stop this bulk campaign?')) return;
  try {
    const res = await fetch('/api/bulk/stop', { method: 'POST' });
    const data = await res.json();
    renderBulkStatus(data.status);
    showToast('Campaign stopped');
  } catch {}
});

clearBulkLogsBtn?.addEventListener('click', async () => {
  try {
    await fetch('/api/bulk/logs', { method: 'DELETE' });
    bulkLogsStream.innerHTML = `<p class="field-hint" style="text-align:center; padding:20px 0;">Logs cleared.</p>`;
    showToast('Bulk logs cleared');
  } catch {}
});

exportBulkCsvBtn?.addEventListener('click', () => {
  if (!currentBulkStatus || !currentBulkStatus.logs || !currentBulkStatus.logs.length) {
    showToast('No campaign logs available to export');
    return;
  }
  const headers = ['Index', 'Phone', 'Name', 'Status', 'Error', 'Message', 'Timestamp'];
  const rows = currentBulkStatus.logs.map((l) => [
    l.index || '',
    `"${l.phone}"`,
    `"${(l.name || '').replace(/"/g, '""')}"`,
    l.status,
    `"${(l.error || '').replace(/"/g, '""')}"`,
    `"${(l.message || '').replace(/"/g, '""')}"`,
    l.timestamp
  ]);
  const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
  const encodedUri = encodeURI(csvContent);
  const link = document.createElement('a');
  link.setAttribute('href', encodedUri);
  link.setAttribute('download', `whatsapp_bulk_report_${Date.now()}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  showToast('CSV Exported!');
});
