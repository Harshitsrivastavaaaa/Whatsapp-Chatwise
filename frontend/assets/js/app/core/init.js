// --- Initialize App ---
async function init() {
  switchTab(`${location.hash.slice(1) || 'overview'}Tab`);
  updateBulkPreview();
  setupEventSource();

  try {
    const [cfgRes, statusRes, bulkRes, logsRes, tplRes, draftsRes, knowledgeRes] = await Promise.all([
      fetch('/api/config'),
      fetch('/api/status'),
      fetch('/api/bulk/status'),
      fetch('/api/logs'),
      fetch('/api/rules/templates'),
      fetch('/api/drafts'),
      fetch('/api/knowledge')
    ]);

    const cfg = await cfgRes.json();
    renderConfig(cfg);

    const st = await statusRes.json();
    renderStatus(st);

    const bulkSt = await bulkRes.json();
    renderBulkStatus(bulkSt);

    allActivityLogs = (await logsRes.json()) || [];
    logsLoaded = true;
    applyLogsFilter();

    cachedTemplates = (await tplRes.json()) || [];

    currentDrafts = (await draftsRes.json()) || [];
    renderDrafts();

    knowledgeItems = (await knowledgeRes.json()).items || [];
    renderKnowledge();

    await restoreBulkImage();
    await refreshBulkSafety();

    if (window.lucide) {
      lucide.createIcons();
    }
  } catch (err) {
    console.error('Initialization error:', err);
  } finally {
    logsLoaded = true;
    renderOverview();
    if (window.lucide) {
      lucide.createIcons();
    }
  }
}

init();
