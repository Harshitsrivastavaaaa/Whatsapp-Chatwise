// --- SSE Real-Time Sync ---
let serverWasOffline = false;

async function resyncAfterReconnect() {
  try {
    const [cfgRes, logsRes, draftsRes] = await Promise.all([fetch('/api/config'), fetch('/api/logs'), fetch('/api/drafts')]);
    allActivityLogs = (await logsRes.json()) || [];
    currentDrafts = (await draftsRes.json()) || [];
    renderConfig(await cfgRes.json());
    renderDrafts();
  } catch {}
}

function setupEventSource() {
  const evtSource = new EventSource('/api/events');

  // EventSource retries on its own; just tell the user while it's down
  evtSource.onerror = () => {
    serverWasOffline = true;
    serverOfflineBanner?.classList.remove('hidden');
    liveChip?.classList.add('offline');
  };

  evtSource.onopen = () => {
    serverOfflineBanner?.classList.add('hidden');
    liveChip?.classList.remove('offline');
    if (serverWasOffline) {
      serverWasOffline = false;
      resyncAfterReconnect();
      showToast('Reconnected to server');
    }
  };

  evtSource.onmessage = (event) => {
    try {
      const data = JSON.parse(event.data);
      if (data.type === 'status') {
        renderStatus(data.payload);
      } else if (data.type === 'config') {
        renderConfig(data.payload);
      } else if (data.type === 'log') {
        allActivityLogs.unshift(data.payload);
        newestLogId = data.payload.id;
        if (!document.getElementById('logsTab')?.classList.contains('active') && liveUnreadBadge) {
          liveUnread += 1;
          liveUnreadBadge.textContent = liveUnread;
          liveUnreadBadge.classList.remove('hidden');
        }
        applyLogsFilter();
      } else if (data.type === 'restriction') {
        refreshBulkSafety();
      } else if (data.type === 'knowledge') {
        knowledgeItems = data.payload;
        renderKnowledge();
      } else if (data.type === 'drafts') {
        currentDrafts = data.payload;
        renderDrafts();
      } else if (data.type === 'logs_cleared') {
        allActivityLogs = [];
        applyLogsFilter();
      } else if (data.type === 'bulk_status') {
        renderBulkStatus(data.payload);
      } else if (data.type === 'bulk_item') {
        renderBulkStatus(data.payload.status);
      }
    } catch {}
  };
}
