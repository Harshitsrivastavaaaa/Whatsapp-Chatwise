// --- Helper Functions ---

let toastTimer = null;
function showToast(msg) {
  if (!toastEl) return;
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.add('hidden'), 2800);
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function getGreetingNow() {
  const h = new Date().getHours();
  if (h >= 5 && h < 12) return 'Good morning';
  if (h >= 12 && h < 17) return 'Good afternoon';
  if (h >= 17 && h < 22) return 'Good evening';
  return 'Good evening';
}

function renderFormattedPreview(rawTemplate, sampleName = 'Alex') {
  if (!rawTemplate) return '';
  const now = new Date();
  const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const dateStr = now.toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' });
  const dayStr = now.toLocaleDateString([], { weekday: 'long' });

  // Resolve spintax
  let text = rawTemplate.replace(/\{([^{}]+)\}/g, (match, choices) => {
    if (!choices.includes('|')) return match;
    const parts = choices.split('|');
    return parts[0].trim();
  });

  return text
    .replace(/\{greeting\}/gi, getGreetingNow())
    .replace(/\{salutation\}/gi, getGreetingNow())
    .replace(/\{name\}/gi, sampleName)
    .replace(/\{first_name\}/gi, sampleName.split(' ')[0])
    .replace(/\{phone\}/gi, '+919876543210')
    .replace(/\{day\}/gi, dayStr)
    .replace(/\{time\}/gi, timeStr)
    .replace(/\{date\}/gi, dateStr)
    .replace(/\{random_code\}/gi, 'LC8K2')
    .replace(/\{incoming_text\}/gi, 'hi');
}
