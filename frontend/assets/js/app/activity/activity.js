// --- Activity Feed Rendering & Search/Filter ---
function applyLogsFilter() {
  if (!waChatFeedList) return;
  const q = (logSearchInput?.value || '').trim().toLowerCase();

  const filtered = allActivityLogs.filter((log) => {
    // Filter by type
    if (activeLogFilter === 'replied' && !log.status.includes('reply') && !log.status.includes('replied')) return false;
    if (activeLogFilter === 'skipped' && !log.status.includes('skip')) return false;
    if (activeLogFilter === 'simulated' && !log.status.includes('simulat')) return false;

    // Search query
    if (q) {
      const phone = (log.phone || '').toLowerCase();
      const name = (log.senderName || '').toLowerCase();
      const inText = (log.incomingText || '').toLowerCase();
      const replyText = (log.replyText || '').toLowerCase();
      const reason = (log.reason || '').toLowerCase();
      if (!phone.includes(q) && !name.includes(q) && !inText.includes(q) && !replyText.includes(q) && !reason.includes(q)) {
        return false;
      }
    }
    return true;
  });

  renderStats();

  if (!filtered.length) {
    const emptyText = allActivityLogs.length
      ? 'No activity matches the current filter.'
      : 'No message activity recorded yet.';
    waChatFeedList.innerHTML = `<p class="field-hint" style="text-align:center; padding:24px;">${emptyText}</p>`;
    return;
  }

  const blacklisted = new Set((appConfig?.contactFilter?.blacklist || []).map((c) => c.phone));
  const statusLabels = {
    replied: 'Replied',
    skipped: 'Skipped',
    failed: 'Failed',
    simulated_reply: 'Test reply',
    simulated_skip: 'Test skip'
  };

  waChatFeedList.innerHTML = filtered
    .slice(0, 60)
    .map((log) => {
      const isReply = log.status.includes('replied') || log.status.includes('reply');
      const isSimulated = log.status.includes('simulat');
      const statusClass = isSimulated ? 'simulated' : isReply ? 'replied' : 'skipped';
      const canBlock = !isSimulated && log.phone && !blacklisted.has(log.phone);
      const when = new Date(log.timestamp);
      const isToday = when.toDateString() === new Date().toDateString();
      const timeStr = when.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const dateStr = isToday ? timeStr : `${when.toLocaleDateString([], { month: 'short', day: 'numeric' })}, ${timeStr}`;

      return `
        <div class="activity-entry ${statusClass}${log.id === newestLogId ? ' is-new' : ''}">
          <div class="activity-meta">
            <div class="activity-recipient">
              ${log.senderName ? escapeHtml(log.senderName) : `+${escapeHtml(log.phone)}`}
              ${log.senderName ? `<span class="activity-phone">+${escapeHtml(log.phone)}</span>` : ''}
              <span class="tag-badge" style="margin-left:6px;">${escapeHtml(statusLabels[log.status] || log.status)}</span>
            </div>
            <div class="activity-msg"><span class="msg-dir">In:</span> ${escapeHtml(log.incomingText)}</div>
            ${isReply ? `<div class="activity-msg"><span class="msg-dir">Reply:</span> ${escapeHtml(log.replyText)}</div>` : ''}
            <small class="field-hint">${escapeHtml(log.reason || '')}</small>
          </div>
          <div class="activity-side">
            <div class="activity-time" title="${escapeHtml(when.toLocaleString())}">${escapeHtml(dateStr)}</div>
            ${
              canBlock
                ? `<button type="button" class="btn btn-secondary btn-sm feed-block-btn" data-phone="${escapeHtml(log.phone)}" data-name="${escapeHtml(log.senderName || '')}" title="Never auto-reply to this contact">
                    <i data-lucide="ban"></i>
                    <span>Block</span>
                  </button>`
                : ''
            }
          </div>
        </div>
      `;
    })
    .join('');

  if (window.lucide) {
    lucide.createIcons();
  }
}

waChatFeedList?.addEventListener('click', async (e) => {
  const btn = e.target.closest('.feed-block-btn');
  if (!btn || !appConfig) return;
  const { phone, name } = btn.dataset;
  const who = name ? `${name} (+${phone})` : `+${phone}`;
  if (!confirm(`Stop auto-replying to ${who}?\nThey will be added to the Blacklist.`)) return;

  const cf = appConfig.contactFilter || { mode: 'blacklist', whitelist: [], blacklist: [] };
  const saved = await persistConfig(
    {
      contactFilter: {
        ...cf,
        blacklist: [...(cf.blacklist || []), { phone, label: name || '' }],
        // In whitelist mode, removing them from the whitelist is what actually stops replies
        whitelist: (cf.whitelist || []).filter((c) => c.phone !== phone)
      }
    },
    `Auto-replies stopped for ${who}`
  );
  if (saved && cf.mode === 'all') {
    showToast('Added to Blacklist. Set Filter Mode to "Blacklist" in Contacts for it to take effect.');
  }
});

filterPills.forEach((pill) => {
  pill.addEventListener('click', () => {
    filterPills.forEach((p) => p.classList.remove('active'));
    pill.classList.add('active');
    activeLogFilter = pill.dataset.filter;
    applyLogsFilter();
  });
});

logSearchInput?.addEventListener('input', applyLogsFilter);

clearLogsBtn?.addEventListener('click', async () => {
  if (!confirm('Clear the whole activity feed? This also resets all cooldown timers.')) return;
  try {
    await fetch('/api/logs', { method: 'DELETE' });
    allActivityLogs = [];
    applyLogsFilter();
    showToast('Activity feed cleared');
  } catch {}
});
