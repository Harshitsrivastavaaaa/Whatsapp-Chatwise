// --- Product Knowledge ---
let knowledgeItems = [];

function setKnowledgeNote(message, tone = '') {
  knowledgeNote.textContent = message;
  knowledgeNote.className = `import-note ${tone}`;
}

function renderKnowledgeModeHint() {
  if (!knowledgeModeHint) return;
  const mode = appConfig?.ai?.mode;
  const hints = {
    off: ['AI replies are off, so this won\'t be used yet. Turn them on in AI Assistant.', 'warning'],
    draft: ['AI replies are in Draft mode: you approve each answer before it goes out.', ''],
    auto: ['AI replies are in Auto mode: answers go out by themselves, so keep this accurate.', '']
  };
  const [text, tone] = hints[mode] || hints.off;
  knowledgeModeHint.textContent = text;
  knowledgeModeHint.className = `import-note ${tone}`;
}

function renderKnowledge() {
  if (knowledgeCountBadge) knowledgeCountBadge.textContent = knowledgeItems.length;
  renderAttention();
  if (!knowledgeList) return;
  if (!knowledgeItems.length) {
    knowledgeList.innerHTML = '<p class="field-hint" style="text-align:center; padding:16px;">Nothing here yet. Add a product above, or upload a price list.</p>';
    return;
  }
  knowledgeList.innerHTML = knowledgeItems
    .map(
      (item) => `
      <article class="knowledge-item" data-id="${escapeHtml(item.id)}">
        <div class="knowledge-body">
          <strong>${escapeHtml(item.title)}</strong>
          <p>${escapeHtml(item.content)}</p>
        </div>
        <div class="rule-actions">
          <button type="button" class="btn btn-secondary btn-sm knowledge-edit-btn" aria-label="Edit ${escapeHtml(item.title)}"><i data-lucide="edit-2"></i></button>
          <button type="button" class="btn btn-danger btn-sm knowledge-delete-btn" aria-label="Delete ${escapeHtml(item.title)}"><i data-lucide="trash-2"></i></button>
        </div>
      </article>`
    )
    .join('');
  if (window.lucide) lucide.createIcons();
}

function resetKnowledgeForm() {
  knowledgeForm.reset();
  knowledgeEditId.value = '';
  knowledgeSaveBtn.textContent = 'Add to knowledge';
  knowledgeCancelBtn.classList.add('hidden');
}

async function sendKnowledge(url, options) {
  const res = await fetch(url, options);
  const body = await res.json();
  if (!res.ok) throw new Error(body.error);
  knowledgeItems = body.items;
  renderKnowledge();
  return body;
}

knowledgeForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const id = knowledgeEditId.value;
  try {
    await sendKnowledge(id ? `/api/knowledge/${encodeURIComponent(id)}` : '/api/knowledge', {
      method: id ? 'PUT' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: knowledgeTitleInput.value, content: knowledgeContentInput.value })
    });
    resetKnowledgeForm();
    setKnowledgeNote(id ? 'Entry updated.' : 'Added to your product knowledge.', 'success');
  } catch (err) {
    setKnowledgeNote(err.message, 'error');
  }
});

knowledgeCancelBtn?.addEventListener('click', resetKnowledgeForm);

knowledgeList?.addEventListener('click', async (e) => {
  const button = e.target.closest('button');
  const card = e.target.closest('.knowledge-item');
  if (!button || !card) return;
  const item = knowledgeItems.find((entry) => entry.id === card.dataset.id);
  if (!item) return;

  if (button.matches('.knowledge-edit-btn')) {
    knowledgeEditId.value = item.id;
    knowledgeTitleInput.value = item.title;
    knowledgeContentInput.value = item.content;
    knowledgeSaveBtn.textContent = 'Save changes';
    knowledgeCancelBtn.classList.remove('hidden');
    knowledgeTitleInput.focus();
    knowledgeForm.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'center' });
  } else if (button.matches('.knowledge-delete-btn')) {
    if (!confirm(`Delete "${item.title}"?`)) return;
    try {
      await sendKnowledge(`/api/knowledge/${encodeURIComponent(item.id)}`, { method: 'DELETE' });
    } catch (err) {
      setKnowledgeNote(err.message, 'error');
    }
  }
});

knowledgeFileInput?.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  e.target.value = '';
  if (!file) return;
  setKnowledgeNote(`Reading ${file.name}…`);
  const url = `/api/knowledge/import?name=${encodeURIComponent(file.name)}`;
  const isPdf = file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
  try {
    const body = await sendKnowledge(
      url,
      isPdf
        ? { method: 'POST', headers: { 'Content-Type': 'application/pdf' }, body: file }
        : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text: await file.text() }) }
    );
    setKnowledgeNote(`Added ${body.added} ${body.added === 1 ? 'entry' : 'entries'} from ${file.name}. Check them below.`, 'success');
  } catch (err) {
    setKnowledgeNote(err.message, 'error');
  }
});

knowledgeTestForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const text = knowledgeTestInput.value.trim();
  if (!text) return;
  knowledgeTestBtn.disabled = true;
  knowledgeTestResult.classList.remove('hidden', 'failed');
  knowledgeTestSources.classList.add('hidden');
  knowledgeTestResult.textContent = 'Thinking… this can take a minute.';
  try {
    const res = await fetch('/api/ai/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text })
    });
    const body = await res.json();
    if (!res.ok) throw new Error(body.error);
    knowledgeTestResult.textContent = body.reply;
    knowledgeTestSources.textContent = body.sources.length ? `Used: ${body.sources.join(', ')}` : 'No matching product information was found.';
    knowledgeTestSources.classList.remove('hidden');
  } catch (err) {
    knowledgeTestResult.classList.add('failed');
    knowledgeTestResult.textContent = err.message;
  } finally {
    knowledgeTestBtn.disabled = false;
  }
});

document.getElementById('jumpKnowledgeBtn')?.addEventListener('click', () => {
  document.getElementById('knowledgeCard')?.scrollIntoView({ behavior: prefersReducedMotion ? 'auto' : 'smooth', block: 'start' });
});
