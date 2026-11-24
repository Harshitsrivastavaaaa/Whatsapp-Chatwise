// --- Refresh QR & Logout ---
refreshQrBtn?.addEventListener('click', async () => {
  try {
    showToast('Requesting new QR Code...');
    await fetch('/api/whatsapp/reconnect', { method: 'POST' });
  } catch {}
});

logoutBtn?.addEventListener('click', async () => {
  if (!confirm('Unlink this WhatsApp device and reset credentials?')) return;
  try {
    showToast('Unlinking WhatsApp session...');
    await fetch('/api/whatsapp/logout', { method: 'POST' });
  } catch {}
});
