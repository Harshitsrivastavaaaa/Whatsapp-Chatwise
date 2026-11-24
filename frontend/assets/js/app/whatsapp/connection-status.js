// --- WhatsApp Status Rendering ---
function renderStatus(snapshot) {
  const { status, qrDataUrl, user, error } = snapshot;
  lastStatus = snapshot;
  if (sidebarDot) sidebarDot.className = `status-dot ${status}`;
  if (sidebarAccountName) sidebarAccountName.textContent = user?.name || 'Not connected';
  if (sidebarAccountSub) sidebarAccountSub.textContent = user?.phone ? `+${user.phone}` : 'WhatsApp';
  renderOverview();

  islandDot.className = `status-dot ${status}`;
  const labelMap = {
    connected: 'Connected',
    qr_ready: 'Scan QR to Link',
    connecting: 'Connecting...',
    disconnected: 'Disconnected'
  };
  islandStatusText.textContent = labelMap[status] || status;

  if (status === 'connected' && user) {
    qrPlaceholder?.classList.add('hidden');
    qrReadyWrap?.classList.add('hidden');
    connectedInfo?.classList.remove('hidden');
    if (connectedName) connectedName.textContent = user.name || 'WhatsApp Account';
    if (connectedPhone) connectedPhone.textContent = user.phone ? `+${user.phone}` : '';
  } else if (status === 'qr_ready' && qrDataUrl) {
    qrPlaceholder?.classList.add('hidden');
    connectedInfo?.classList.add('hidden');
    if (qrImage) qrImage.src = qrDataUrl;
    qrReadyWrap?.classList.remove('hidden');
  } else {
    qrReadyWrap?.classList.add('hidden');
    connectedInfo?.classList.add('hidden');
    qrPlaceholder?.classList.remove('hidden');
    if (qrStatusMessage) {
      qrStatusMessage.textContent =
        status === 'connecting'
          ? 'Generating QR code...'
          : error
            ? `Offline (${error})`
            : 'Waiting for WhatsApp connection...';
    }
  }
}
