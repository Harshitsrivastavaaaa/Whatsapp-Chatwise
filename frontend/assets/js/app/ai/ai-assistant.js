// --- AI Assistant Controller ---
function setAiDirty(dirty) {
  aiFormDirty = dirty;
  aiDirtyHint?.classList.toggle('hidden', !dirty);
}

function renderModelOptions(selected) {
  if (!aiModelSelect) return;
  const models = aiModels.length ? aiModels : [{ name: selected }];
  const names = models.some((m) => m.name === selected) ? models : [{ name: selected }, ...models];
  aiModelSelect.innerHTML = names
    .map((m) => {
      // Anything much over 2 GB won't fit alongside Windows on an 8 GB PC
      const label = m.sizeGb ? `${m.name} (${m.sizeGb} GB${m.sizeGb > 3 ? ', too big for 8 GB RAM' : ''})` : m.name;
      return `<option value="${escapeHtml(m.name)}">${escapeHtml(label)}</option>`;
    })
    .join('');
  aiModelSelect.value = selected;
}

function renderAiSettings(ai) {
  if (aiModeSelect) aiModeSelect.value = ai.mode || 'off';
  if (aiModeHint) {
    aiModeHint.textContent =
      ai.mode === 'auto'
        ? 'The AI answers people by itself, with nobody checking first. Runs offline on this PC.'
        : 'For messages no keyword rule matches. Runs offline on this PC.';
  }
  renderModelOptions(ai.model || 'gemma2:2b');
  // Don't wipe edits the user hasn't saved yet when another change re-renders the config
  if (!aiFormDirty) {
    if (aiPersonaInput) aiPersonaInput.value = ai.persona || '';
    if (aiKnowledgeInput) aiKnowledgeInput.value = ai.knowledge || '';
  }
}

async function refreshAiStatus() {
  try {
    const status = await (await fetch('/api/ai/status')).json();
    aiModels = status.models || [];
    renderModelOptions(appConfig?.ai?.model || 'gemma2:2b');
    if (aiStatusText) {
      aiStatusText.textContent = status.running
        ? 'Ollama is running on this PC'
        : 'Ollama starts by itself when needed (the first draft can take a few minutes)';
    }
  } catch {
    if (aiStatusText) aiStatusText.textContent = 'Could not check Ollama';
  }
}

function draftKey(draft) {
  return `${draft.id}:${draft.updatedAt}`;
}

function renderDrafts() {
  renderAttention();
  aiWorkingPill?.classList.toggle('hidden', !currentDrafts.some((d) => d.status === 'queued' || d.status === 'generating'));
  if (draftsCountBadge) {
    const waiting = currentDrafts.filter((d) => d.status === 'ready').length;
    draftsCountBadge.textContent = waiting;
    draftsCountBadge.classList.toggle('hidden', waiting === 0);
  }
  if (!draftsList) return;

  // Don't redraw under someone who is typing; the blur handler catches up afterwards
  if (draftsList.contains(document.activeElement) && document.activeElement.tagName === 'TEXTAREA') return;

  if (!currentDrafts.length) {
    const emptyText = {
      auto: 'Nothing waiting. Replies are sent by themselves, and you can see them in Live Activity.',
      draft: 'No drafts right now. They appear here when someone sends a message no rule matches.'
    }[appConfig?.ai?.mode] || 'Choose a mode under AI Replies below to start.';
    draftsList.innerHTML = `<p class="field-hint" style="text-align:center; padding:20px;">${emptyText}</p>`;
    return;
  }

  draftsList.innerHTML = currentDrafts
    .map((d) => {
      const busy = d.status === 'queued' || d.status === 'generating';
      const text = draftEdits.get(draftKey(d)) ?? d.draftText;
      const statusLine = {
        queued: 'Waiting for the model…',
        generating: d.autoSend ? 'Writing a reply to send automatically…' : 'Writing a draft… this can take a minute or two.'
      }[d.status];

      return `
      <article class="draft-card" data-id="${escapeHtml(d.id)}">
        <div class="draft-head">
          <strong>${escapeHtml(d.senderName || d.contactId)}</strong>
          <span class="activity-time">${escapeHtml(new Date(d.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))}</span>
        </div>
        <div class="wa-bubble incoming draft-incoming"><p style="margin:0;">${escapeHtml(d.incomingText)}</p></div>
        ${busy ? `<div class="ios-status-banner" style="margin-top:0;"><div class="spinner"></div><span>${statusLine}</span></div>` : ''}
        ${d.error ? `<p class="field-error">${escapeHtml(d.error)}</p>` : ''}
        ${
          d.status === 'ready' || (d.status === 'failed' && text)
            ? `<textarea class="draft-text" rows="3" aria-label="Draft reply to ${escapeHtml(d.senderName || d.contactId)}">${escapeHtml(text)}</textarea>`
            : ''
        }
        <div class="draft-actions">
          ${d.status === 'ready' ? `<button type="button" class="btn btn-primary btn-sm draft-send-btn"><i data-lucide="send"></i><span>Send</span></button>` : ''}
          ${!busy ? `<button type="button" class="btn btn-secondary btn-sm draft-regen-btn"><i data-lucide="rotate-cw"></i><span>Regenerate</span></button>` : ''}
          <button type="button" class="btn btn-secondary btn-sm draft-dismiss-btn"><span>Dismiss</span></button>
        </div>
      </article>`;
    })
    .join('');

  if (window.lucide) {
    lucide.createIcons();
  }
}

draftsList?.addEventListener('input', (e) => {
  if (!e.target.matches('.draft-text')) return;
  const draft = currentDrafts.find((d) => d.id === e.target.closest('.draft-card').dataset.id);
  if (draft) draftEdits.set(draftKey(draft), e.target.value);
});

draftsList?.addEventListener('focusout', (e) => {
  // Let a click on Send finish first, then apply any update that arrived while typing
  if (e.target.matches('.draft-text')) setTimeout(renderDrafts, 200);
});

draftsList?.addEventListener('click', async (e) => {
  const card = e.target.closest('.draft-card');
  const btn = e.target.closest('button');
  if (!card || !btn) return;
  const { id } = card.dataset;
  const url = `/api/drafts/${encodeURIComponent(id)}`;

  try {
    let res;
    if (btn.matches('.draft-send-btn')) {
      btn.disabled = true;
      res = await fetch(`${url}/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: card.querySelector('.draft-text').value })
      });
    } else if (btn.matches('.draft-regen-btn')) {
      res = await fetch(`${url}/regenerate`, { method: 'POST' });
    } else if (btn.matches('.draft-dismiss-btn')) {
      res = await fetch(url, { method: 'DELETE' });
    } else {
      return;
    }
    const body = await res.json();
    if (!res.ok) throw new Error(body.error);
    if (btn.matches('.draft-send-btn')) showToast('Reply sent');
  } catch (err) {
    btn.disabled = false;
    showToast(`⚠️ ${err.message}`);
  }
});

aiModeSelect?.addEventListener('change', () => {
  const mode = aiModeSelect.value;
  const warning = 'The AI will message your contacts by itself, and it can make things up or promise things you never agreed to. Turn on Auto?';
  if (mode === 'auto' && !confirm(warning)) {
    aiModeSelect.value = appConfig?.ai?.mode || 'off';
    return;
  }
  const labels = { off: 'AI replies turned off', draft: 'AI drafts turned on', auto: 'AI auto-replies turned on' };
  persistConfig({ ai: { mode } }, labels[mode]).then(renderDrafts);
});

aiModelSelect?.addEventListener('change', () => {
  persistConfig({ ai: { model: aiModelSelect.value } }, `Model set to ${aiModelSelect.value}`);
});

aiForm?.addEventListener('input', () => setAiDirty(true));

aiForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const saved = await persistConfig(
    { ai: { persona: aiPersonaInput.value, knowledge: aiKnowledgeInput.value } },
    'AI settings saved'
  );
  if (saved) setAiDirty(false);
});

aiTestForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = aiTestInput.value.trim();
  if (!text || !aiTestResult) return;

  aiTestBtn.disabled = true;
  aiTestResult.classList.remove('hidden', 'failed');
  aiTestResult.textContent = 'Thinking… the first try can take a few minutes while the model loads.';
  try {
    const res = await fetch('/api/ai/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text })
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error);
    aiTestResult.textContent = body.reply;
  } catch (err) {
    aiTestResult.classList.add('failed');
    aiTestResult.textContent = err.message;
  } finally {
    aiTestBtn.disabled = false;
    refreshAiStatus();
  }
});
