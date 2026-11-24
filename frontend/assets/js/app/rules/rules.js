// --- Smart Auto-Reply Rules Controller ---

function updateRuleModalPreview() {
  if (!rulePreviewBubbleText) return;
  const raw = ruleReplyInput.value || '';
  rulePreviewBubbleText.textContent = renderFormattedPreview(raw, 'Alex') || 'Type your reply message template above to preview...';
  // Every dialog-open path calls this, so keep the keyword checks in sync too
  validateRuleKeywords();
  updateRuleTestResult();
}

ruleReplyInput?.addEventListener('input', updateRuleModalPreview);

function parseKeywords(raw) {
  return String(raw || '')
    .split(',')
    .map((k) => k.trim())
    .filter(Boolean);
}

// Mirrors doesRuleMatch() in ruleEngine.js so the dialog can test a draft rule before saving
function findRuleMatch(matchType, keywords, incomingText) {
  const text = String(incomingText || '').trim();
  const lowerText = text.toLowerCase();
  if (!text || !keywords.length) return null;

  if (matchType === 'contains_all') {
    return keywords.every((kw) => lowerText.includes(kw.toLowerCase())) ? keywords.join(' + ') : null;
  }

  for (const kw of keywords) {
    const lowerKw = kw.toLowerCase();
    switch (matchType) {
      case 'exact':
        if (lowerText === lowerKw) return kw;
        break;
      case 'starts_with':
        if (lowerText.startsWith(lowerKw)) return kw;
        break;
      case 'ends_with':
        if (lowerText.endsWith(lowerKw)) return kw;
        break;
      case 'regex':
        try {
          if (new RegExp(kw, 'i').test(text)) return kw;
        } catch {}
        break;
      case 'contains':
      default:
        if (lowerText.includes(lowerKw)) return kw;
        break;
    }
  }
  return null;
}

function validateRuleKeywords() {
  if (!ruleKeywordsInput) return true;
  let message = '';
  if (ruleMatchTypeInput.value === 'regex') {
    for (const kw of parseKeywords(ruleKeywordsInput.value)) {
      try {
        new RegExp(kw, 'i');
      } catch (err) {
        message = `Invalid regex "${kw}": ${err.message.replace(/^Invalid regular expression: /, '')}`;
        break;
      }
    }
  }
  ruleKeywordsInput.setCustomValidity(message);
  if (ruleKeywordsError) {
    ruleKeywordsError.textContent = message;
    ruleKeywordsError.classList.toggle('hidden', !message);
  }
  return !message;
}

function updateRuleTestResult() {
  if (!ruleTestInput || !ruleTestResult) return;
  const sample = ruleTestInput.value.trim();
  ruleTestResult.classList.remove('match', 'no-match');

  if (!sample) {
    ruleTestResult.textContent = 'Type a message to check whether this rule would trigger.';
    return;
  }

  const keywords = parseKeywords(ruleKeywordsInput.value);
  if (!keywords.length) {
    ruleTestResult.textContent = 'Add at least one keyword first.';
    return;
  }

  const matched = findRuleMatch(ruleMatchTypeInput.value, keywords, sample);
  if (matched) {
    ruleTestResult.textContent = `✓ Triggers this rule (matched "${matched}")`;
    ruleTestResult.classList.add('match');
  } else {
    ruleTestResult.textContent = '✗ Would not trigger this rule';
    ruleTestResult.classList.add('no-match');
  }

  // Earlier rules win, so warn when one of them would catch this message first
  const editingId = ruleIdInput.value.trim();
  const ruleList = appConfig?.rules || [];
  const editingIdx = ruleList.findIndex((r) => r.id === editingId);
  const earlierRules = editingIdx >= 0 ? ruleList.slice(0, editingIdx) : ruleList;
  const shadowing = earlierRules.find(
    (r) => r.enabled && findRuleMatch(r.matchType || 'contains', r.keywords || [], sample)
  );
  if (matched && shadowing) {
    ruleTestResult.textContent += `, but "${shadowing.name}" is checked first and would reply instead.`;
    ruleTestResult.classList.replace('match', 'no-match');
  }
}

ruleKeywordsInput?.addEventListener('input', () => {
  validateRuleKeywords();
  updateRuleTestResult();
});
ruleMatchTypeInput?.addEventListener('change', () => {
  validateRuleKeywords();
  updateRuleTestResult();
});
ruleTestInput?.addEventListener('input', updateRuleTestResult);

function renderRules(rules) {
  if (!rulesList) return;
  if (!rules.length) {
    rulesList.innerHTML = `
      <div style="text-align:center; padding:36px 20px;">
        <p class="field-hint" style="font-size:0.92rem; margin-bottom:14px;">No auto-reply rules configured yet.</p>
        <button type="button" class="btn btn-secondary btn-sm" id="emptyStateTemplateBtn">Browse Pre-built Templates</button>
      </div>`;
    document.getElementById('emptyStateTemplateBtn')?.addEventListener('click', openTemplateModal);
    return;
  }

  const matchLabels = {
    contains: 'Contains',
    exact: 'Exact Match',
    starts_with: 'Starts With',
    ends_with: 'Ends With',
    contains_all: 'Contains ALL',
    regex: 'Regex'
  };

  rulesList.innerHTML = rules
    .map(
      (r, idx) => `
      <div class="rule-item ${r.enabled ? '' : 'disabled'}" data-id="${escapeHtml(r.id)}" draggable="true">
        <div class="rule-move">
          <button type="button" class="rule-move-btn" data-id="${escapeHtml(r.id)}" data-dir="-1" aria-label="Move ${escapeHtml(r.name)} up" title="Higher priority" ${idx === 0 ? 'disabled' : ''}>
            <i data-lucide="chevron-up"></i>
          </button>
          <span class="rule-priority" title="Priority">${idx + 1}</span>
          <button type="button" class="rule-move-btn" data-id="${escapeHtml(r.id)}" data-dir="1" aria-label="Move ${escapeHtml(r.name)} down" title="Lower priority" ${idx === rules.length - 1 ? 'disabled' : ''}>
            <i data-lucide="chevron-down"></i>
          </button>
        </div>
        <div class="rule-info">
          <div class="rule-title-row">
            <h3>${escapeHtml(r.name)}</h3>
            <span class="tag-badge">${escapeHtml(matchLabels[r.matchType] || r.matchType)}</span>
            <span class="kw-badge" style="background:var(--ios-card-tertiary);">${r.delaySeconds ?? 2}s delay</span>
            <span class="kw-badge" style="background:var(--ios-card-tertiary);">${r.cooldownMinutes ?? 10}m cooldown</span>
          </div>
          <div class="rule-keywords-row">
            ${(r.keywords || []).map((k) => `<span class="kw-badge" style="font-weight:600;">"${escapeHtml(k)}"</span>`).join('')}
          </div>
          <div class="rule-reply-preview">${escapeHtml(r.replyText)}</div>
        </div>
        <div class="rule-actions">
          <button type="button" class="btn btn-secondary btn-sm rule-dup-btn" data-id="${escapeHtml(r.id)}" title="Duplicate this rule">
            <i data-lucide="copy"></i>
            <span>Copy</span>
          </button>
          <button type="button" class="btn btn-secondary btn-sm rule-edit-btn" data-id="${escapeHtml(r.id)}">
            <i data-lucide="edit-2"></i>
            <span>Edit</span>
          </button>
          <button type="button" class="btn btn-danger btn-sm rule-delete-btn" data-id="${escapeHtml(r.id)}" title="Delete rule">
            <i data-lucide="trash-2"></i>
          </button>
          <input type="checkbox" switch ${r.enabled ? 'checked' : ''} class="rule-toggle-btn" data-id="${escapeHtml(r.id)}" title="Toggle rule" />
        </div>
      </div>
    `
    )
    .join('');

  // Wire rule toggles
  rulesList.querySelectorAll('.rule-toggle-btn').forEach((input) => {
    input.addEventListener('change', () => {
      const id = input.dataset.id;
      const updated = appConfig.rules.map((r) => (r.id === id ? { ...r, enabled: input.checked } : r));
      persistConfig({ rules: updated }, input.checked ? 'Rule enabled' : 'Rule disabled');
    });
  });

  // Wire priority reordering
  rulesList.querySelectorAll('.rule-move-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const reordered = [...appConfig.rules];
      const from = reordered.findIndex((r) => r.id === btn.dataset.id);
      const to = from + Number(btn.dataset.dir);
      if (from < 0 || to < 0 || to >= reordered.length) return;
      [reordered[from], reordered[to]] = [reordered[to], reordered[from]];
      persistConfig({ rules: reordered }, 'Rule priority updated');
    });
  });

  // Wire rule delete
  rulesList.querySelectorAll('.rule-delete-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.id;
      if (!confirm('Delete this auto-reply rule?')) return;
      persistConfig({ rules: appConfig.rules.filter((r) => r.id !== id) });
    });
  });

  // Wire rule edit
  rulesList.querySelectorAll('.rule-edit-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.id;
      const rule = appConfig.rules.find((r) => r.id === id);
      if (!rule) return;

      document.getElementById('ruleDialogTitle').textContent = 'Edit Smart Rule';
      ruleIdInput.value = rule.id;
      ruleNameInput.value = rule.name;
      ruleMatchTypeInput.value = rule.matchType || 'contains';
      ruleCooldownInput.value = rule.cooldownMinutes ?? 10;
      ruleDelayInput.value = rule.delaySeconds ?? 2;
      ruleKeywordsInput.value = (rule.keywords || []).join(', ');
      ruleReplyInput.value = rule.replyText;
      updateRuleModalPreview();
      ruleDialog?.showModal();
    });
  });

  // Wire rule duplicate
  rulesList.querySelectorAll('.rule-dup-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.id;
      const rule = appConfig.rules.find((r) => r.id === id);
      if (!rule) return;

      const duplicated = {
        ...rule,
        id: `rule-${Date.now()}`,
        name: `${rule.name} (Copy)`
      };
      const updated = [...(appConfig.rules || []), duplicated];
      persistConfig({ rules: updated });
      showToast('Rule duplicated!');
    });
  });

  if (window.lucide) {
    lucide.createIcons();
  }
}

// Drag a rule to change its priority; the arrows do the same for keyboards and touch
let draggedRuleId = null;

function clearDropMarkers() {
  rulesList?.querySelectorAll('.drop-before, .drop-after').forEach((el) => el.classList.remove('drop-before', 'drop-after'));
}

rulesList?.addEventListener('dragstart', (e) => {
  const item = e.target.closest?.('.rule-item');
  if (!item) return;
  draggedRuleId = item.dataset.id;
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('text/plain', draggedRuleId);
  requestAnimationFrame(() => item.classList.add('dragging'));
});

rulesList?.addEventListener('dragover', (e) => {
  const item = e.target.closest?.('.rule-item');
  if (!draggedRuleId || !item) return;
  e.preventDefault();
  clearDropMarkers();
  if (item.dataset.id === draggedRuleId) return;
  const { top, height } = item.getBoundingClientRect();
  item.classList.add(e.clientY < top + height / 2 ? 'drop-before' : 'drop-after');
});

rulesList?.addEventListener('drop', (e) => {
  const target = e.target.closest?.('.rule-item');
  if (!draggedRuleId || !target || target.dataset.id === draggedRuleId) return;
  e.preventDefault();
  const after = target.classList.contains('drop-after');
  const moved = appConfig.rules.find((r) => r.id === draggedRuleId);
  const reordered = appConfig.rules.filter((r) => r.id !== draggedRuleId);
  const index = reordered.findIndex((r) => r.id === target.dataset.id);
  reordered.splice(index + (after ? 1 : 0), 0, moved);
  persistConfig({ rules: reordered }, 'Rule priority updated');
});

rulesList?.addEventListener('dragend', () => {
  draggedRuleId = null;
  clearDropMarkers();
  rulesList.querySelectorAll('.dragging').forEach((el) => el.classList.remove('dragging'));
});

openAddRuleBtn?.addEventListener('click', () => {
  document.getElementById('ruleDialogTitle').textContent = 'Add Smart Rule';
  ruleModalForm?.reset();
  ruleIdInput.value = '';
  ruleDelayInput.value = '2';
  ruleCooldownInput.value = '10';
  updateRuleModalPreview();
  ruleDialog?.showModal();
});

closeDialogBtn?.addEventListener('click', () => ruleDialog?.close());
cancelRuleBtn?.addEventListener('click', () => ruleDialog?.close());

ruleModalForm?.addEventListener('submit', (e) => {
  e.preventDefault();
  const id = ruleIdInput.value.trim() || `rule-${Date.now()}`;
  const isEditing = Boolean(ruleIdInput.value.trim());

  const newRule = {
    id,
    name: ruleNameInput.value.trim(),
    enabled: true,
    matchType: ruleMatchTypeInput.value,
    cooldownMinutes: Number(ruleCooldownInput.value),
    delaySeconds: Number(ruleDelayInput.value),
    keywords: ruleKeywordsInput.value
      .split(',')
      .map((k) => k.trim())
      .filter(Boolean),
    replyText: ruleReplyInput.value.trim()
  };

  let updatedRules = [...(appConfig?.rules || [])];
  if (isEditing) {
    updatedRules = updatedRules.map((r) => (r.id === id ? { ...r, ...newRule } : r));
  } else {
    updatedRules.push(newRule);
  }

  ruleDialog?.close();
  persistConfig({ rules: updatedRules });
});

// --- Pre-Built Templates Library Modal ---
async function openTemplateModal() {
  if (!cachedTemplates.length) {
    try {
      const res = await fetch('/api/rules/templates');
      cachedTemplates = await res.json();
    } catch {}
  }

  if (templateGrid && cachedTemplates.length) {
    templateGrid.innerHTML = cachedTemplates
      .map(
        (t, idx) => `
        <div class="template-card" data-idx="${idx}">
          <div>
            <h4>${escapeHtml(t.name)}</h4>
            <div style="margin:4px 0;">
              ${(t.keywords || []).map((k) => `<span class="kw-badge">${escapeHtml(k)}</span>`).join(' ')}
            </div>
            <p>${escapeHtml(t.replyText)}</p>
          </div>
          <div class="template-meta">
            <span class="tag-badge">${escapeHtml(t.matchType)}</span>
            <button type="button" class="btn btn-primary btn-sm">
              <i data-lucide="check"></i>
              <span>Use Template</span>
            </button>
          </div>
        </div>
      `
      )
      .join('');

    if (window.lucide) {
      lucide.createIcons();
    }

    templateGrid.querySelectorAll('.template-card').forEach((card) => {
      card.addEventListener('click', () => {
        const idx = Number(card.dataset.idx);
        const t = cachedTemplates[idx];
        if (!t) return;

        templateDialog?.close();
        document.getElementById('ruleDialogTitle').textContent = 'Add Rule from Template';
        ruleIdInput.value = '';
        ruleNameInput.value = t.name;
        ruleMatchTypeInput.value = t.matchType || 'contains';
        ruleCooldownInput.value = t.cooldownMinutes ?? 10;
        ruleDelayInput.value = t.delaySeconds ?? 2;
        ruleKeywordsInput.value = (t.keywords || []).join(', ');
        ruleReplyInput.value = t.replyText;
        updateRuleModalPreview();
        ruleDialog?.showModal();
      });
    });
  }

  templateDialog?.showModal();
}

openTemplateLibraryBtn?.addEventListener('click', openTemplateModal);
closeTemplateDialogBtn?.addEventListener('click', () => templateDialog?.close());
