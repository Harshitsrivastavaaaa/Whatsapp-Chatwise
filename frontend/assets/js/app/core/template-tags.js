// --- Generic Tag Insertion for any target input ---
document.querySelectorAll('.chip-tag[data-tag]').forEach((chip) => {
  chip.addEventListener('click', () => {
    const tag = chip.dataset.tag;
    const targetId = chip.dataset.inputTarget || 'bulkTemplateInput';
    const inputEl = document.getElementById(targetId);
    if (!inputEl) return;

    const start = inputEl.selectionStart ?? inputEl.value.length;
    const end = inputEl.selectionEnd ?? inputEl.value.length;
    const val = inputEl.value;
    inputEl.value = val.substring(0, start) + tag + val.substring(end);
    inputEl.focus();
    inputEl.selectionStart = inputEl.selectionEnd = start + tag.length;

    // Trigger input event to update previews
    inputEl.dispatchEvent(new Event('input', { bubbles: true }));
  });
});
