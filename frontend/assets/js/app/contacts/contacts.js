// --- Contacts Operations ---
function renderContacts() {
  if (!contactItemsList || !appConfig) return;
  const list = appConfig.contactFilter?.[activeContactTab] || [];

  if (!list.length) {
    contactItemsList.innerHTML = `<p class="field-hint" style="text-align:center; padding:20px;">No contacts in ${activeContactTab}.</p>`;
    return;
  }

  contactItemsList.innerHTML = list
    .map(
      (c, idx) => `
      <div class="activity-entry">
        <div class="activity-meta">
          <strong style="font-size:0.9rem;">+${escapeHtml(c.phone)}</strong>
          ${c.label ? `<span class="field-hint">${escapeHtml(c.label)}</span>` : ''}
        </div>
        <button type="button" class="btn btn-danger btn-sm contact-remove-btn" data-index="${idx}">
          <i data-lucide="trash-2"></i>
          <span>Remove</span>
        </button>
      </div>
    `
    )
    .join('');

  if (window.lucide) {
    lucide.createIcons();
  }

  contactItemsList.querySelectorAll('.contact-remove-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.index);
      const currentList = [...(appConfig.contactFilter[activeContactTab] || [])];
      currentList.splice(idx, 1);
      persistConfig({
        contactFilter: {
          ...appConfig.contactFilter,
          [activeContactTab]: currentList
        }
      });
    });
  });
}

tabBlacklistBtn?.addEventListener('click', () => {
  activeContactTab = 'blacklist';
  tabBlacklistBtn.classList.add('active');
  tabWhitelistBtn.classList.remove('active');
  renderContacts();
});

tabWhitelistBtn?.addEventListener('click', () => {
  activeContactTab = 'whitelist';
  tabWhitelistBtn.classList.add('active');
  tabBlacklistBtn.classList.remove('active');
  renderContacts();
});

contactFilterMode?.addEventListener('change', () => {
  persistConfig({
    contactFilter: {
      ...appConfig.contactFilter,
      mode: contactFilterMode.value
    }
  });
});

addContactForm?.addEventListener('submit', (e) => {
  e.preventDefault();
  const phone = contactPhoneInput.value.replace(/\D/g, '');
  const label = contactLabelInput.value.trim();
  if (!phone) return;

  const currentList = [...(appConfig.contactFilter?.[activeContactTab] || [])];
  currentList.push({ phone, label });
  contactPhoneInput.value = '';
  contactLabelInput.value = '';

  persistConfig({
    contactFilter: {
      ...appConfig.contactFilter,
      [activeContactTab]: currentList
    }
  });
});
