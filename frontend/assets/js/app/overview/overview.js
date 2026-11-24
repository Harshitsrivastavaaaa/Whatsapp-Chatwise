const CHART_SERIES = [
  { key: 'rule', label: 'Keyword rule', color: 'var(--series-1)' },
  { key: 'ai', label: 'AI', color: 'var(--series-2)' },
  { key: 'away', label: 'Away message', color: 'var(--series-3)' },
  { key: 'skipped', label: 'Not answered', color: 'var(--series-4)' }
];

function logCategory(log) {
  if (log.status === 'skipped' || log.status === 'failed') return 'skipped';
  if (log.status !== 'replied') return null; // Simulator tests aren't real traffic
  if (String(log.source).startsWith('AI')) return 'ai';
  return log.source === 'Away Message' ? 'away' : 'rule';
}

// Oldest first, so the last entry is today
function getRecentDays(count = 7) {
  const days = Array.from({ length: count }, (_, i) => {
    const date = new Date();
    date.setDate(date.getDate() - (count - 1 - i));
    return { date, key: date.toDateString(), rule: 0, ai: 0, away: 0, skipped: 0 };
  });
  const byKey = new Map(days.map((day) => [day.key, day]));
  for (const log of allActivityLogs) {
    const day = byKey.get(new Date(log.timestamp).toDateString());
    const category = logCategory(log);
    if (day && category) day[category]++;
  }
  return days;
}

const dayReplies = (day) => day.rule + day.ai + day.away;
const dayTotal = (day) => dayReplies(day) + day.skipped;

// Counts up to the new value, so a change on the dashboard is noticeable
function animateNumber(el, value, suffix = '') {
  if (!el) return;
  const from = Number(el.dataset.value ?? 0);
  el.dataset.value = value;
  cancelAnimationFrame(el.countFrame);
  if (from === value || prefersReducedMotion || !el.offsetParent) {
    el.textContent = `${value}${suffix}`;
    return;
  }
  if (value > from) {
    el.classList.remove('bump');
    void el.offsetWidth;
    el.classList.add('bump');
  }
  const started = performance.now();
  const tick = (now) => {
    const progress = Math.min((now - started) / 500, 1);
    const eased = 1 - (1 - progress) ** 3;
    el.textContent = `${Math.round(from + (value - from) * eased)}${suffix}`;
    if (progress < 1) el.countFrame = requestAnimationFrame(tick);
  };
  el.countFrame = requestAnimationFrame(tick);
}

function renderDelta(id, today, yesterday) {
  const el = document.getElementById(id);
  if (!el) return;
  const diff = today - yesterday;
  el.textContent = diff === 0 ? 'Same as yesterday' : `${diff > 0 ? '+' : '−'}${Math.abs(diff)} vs yesterday`;
}

function renderSpark(id, values) {
  const svg = document.getElementById(id);
  if (!svg) return;
  const max = Math.max(1, ...values);
  const points = values.map((v, i) => [(i / (values.length - 1)) * 58 + 2, 23 - (v / max) * 20]);
  const [lastX, lastY] = points[points.length - 1];
  svg.innerHTML = `<polyline points="${points.map((p) => p.join(',')).join(' ')}" /><circle cx="${lastX}" cy="${lastY}" r="3" />`;
}

function renderChart(days) {
  if (!activityChart) return;
  const visibleSeries = CHART_SERIES.filter((s) => !hiddenSeries.has(s.key));
  const visibleTotal = (day) => visibleSeries.reduce((sum, s) => sum + day[s.key], 0);

  if (chartLegend) {
    chartLegend.innerHTML = CHART_SERIES.map(
      (s) =>
        `<button type="button" class="legend-item${hiddenSeries.has(s.key) ? ' off' : ''}" data-series="${s.key}" aria-pressed="${!hiddenSeries.has(s.key)}" title="Show or hide ${s.label}"><i style="background:${s.color}"></i>${s.label}</button>`
    ).join('');
  }

  const total = days.reduce((sum, day) => sum + visibleTotal(day), 0);
  if (!total) {
    activityChart.innerHTML = `<div class="chart-empty">${
      hiddenSeries.size ? 'Everything is hidden. Click a label above to show it again.' : 'No messages in this period yet. They will appear here as people write to you.'
    }</div>`;
  } else {
    const width = activityChart.clientWidth || 640;
    const height = activityChart.clientHeight || 220;
    const pad = { top: 8, right: 4, bottom: 24, left: 30 };
    const plotW = width - pad.left - pad.right;
    const plotH = height - pad.top - pad.bottom;
    const rawMax = Math.max(...days.map(visibleTotal));
    const step = Math.max(1, Math.ceil(rawMax / 4));
    const yMax = step * Math.ceil(rawMax / step);
    const y = (value) => pad.top + plotH - (value / yMax) * plotH;
    const band = plotW / days.length;
    const barW = Math.min(24, band * 0.6);
    const labelEvery = band < 44 ? 2 : 1;

    let svg = '';
    for (let tick = 0; tick <= yMax; tick += step) {
      svg += `<line class="chart-grid" x1="${pad.left}" x2="${width - pad.right}" y1="${y(tick)}" y2="${y(tick)}" />`;
      svg += `<text class="chart-axis" x="${pad.left - 8}" y="${y(tick) + 4}" text-anchor="end">${tick}</text>`;
    }

    days.forEach((day, i) => {
      const x = pad.left + band * i + (band - barW) / 2;
      const segments = visibleSeries.filter((s) => day[s.key] > 0);
      let base = 0;
      svg += `<g class="chart-col" data-col="${i}" style="--i:${i}">`;
      segments.forEach((series, index) => {
        const top = base + day[series.key];
        const yTop = y(top);
        // 2px of surface between segments keeps them apart without outlining them
        const yBottom = y(base) - (index > 0 ? 2 : 0);
        const h = Math.max(yBottom - yTop, 1);
        const r = index === segments.length - 1 ? Math.min(4, h, barW / 2) : 0;
        svg += `<path fill="${series.color}" d="M${x},${yTop + h} V${yTop + r} Q${x},${yTop} ${x + r},${yTop} H${x + barW - r} Q${x + barW},${yTop} ${x + barW},${yTop + r} V${yTop + h} Z" />`;
        base = top;
      });
      svg += '</g>';
      if (i % labelEvery === (days.length - 1) % labelEvery) {
        const label = day.date.toLocaleDateString([], days.length > 7 ? { day: 'numeric', month: 'short' } : { weekday: 'short' });
        svg += `<text class="chart-axis" x="${x + barW / 2}" y="${height - 6}" text-anchor="middle">${escapeHtml(label)}</text>`;
      }
    });

    // Hit areas go on top and cover the whole day, so they're easier to reach than the bars
    days.forEach((day, i) => {
      const summary = visibleSeries.map((s) => `${s.label} ${day[s.key]}`).join(', ');
      const name = day.date.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });
      svg += `<rect class="chart-hit" data-day="${i}" x="${pad.left + band * i}" y="${pad.top}" width="${band}" height="${plotH}" rx="4" tabindex="0" role="img" aria-label="${escapeHtml(name)}: ${escapeHtml(summary)}" />`;
    });

    const animated = chartShouldAnimate && !prefersReducedMotion ? ' class="chart-animate"' : '';
    chartShouldAnimate = false;
    activityChart.innerHTML = `<svg${animated} viewBox="0 0 ${width} ${height}" preserveAspectRatio="none">${svg}</svg><div class="chart-tip hidden"></div>`;

    const chartSvg = activityChart.querySelector('svg');
    const tip = activityChart.querySelector('.chart-tip');
    const showTip = (e) => {
      const index = e.target.dataset?.day;
      if (index === undefined) return;
      const day = days[Number(index)];
      chartSvg.classList.add('focused');
      chartSvg.querySelectorAll('.chart-col').forEach((col) => col.classList.toggle('active', col.dataset.col === index));
      tip.innerHTML =
        `<strong>${escapeHtml(day.date.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }))}</strong>` +
        visibleSeries.map((s) => `<div><i style="background:${s.color}"></i>${s.label}<b>${day[s.key]}</b></div>`).join('');
      tip.classList.remove('hidden');
      const center = pad.left + band * Number(index) + band / 2;
      const tipWidth = tip.offsetWidth;
      const side = center + tipWidth + 16 > width ? center - tipWidth - 16 : center + 16;
      tip.style.left = `${Math.max(0, side)}px`;
      tip.style.top = '8px';
    };
    const hideTip = () => {
      tip.classList.add('hidden');
      chartSvg.classList.remove('focused');
    };
    activityChart.querySelectorAll('.chart-hit').forEach((hit) => {
      hit.addEventListener('mouseenter', showTip);
      hit.addEventListener('focus', showTip);
      hit.addEventListener('mouseleave', hideTip);
      hit.addEventListener('blur', hideTip);
    });
  }

  if (activityTable) {
    activityTable.innerHTML =
      `<table><thead><tr><th>Day</th>${CHART_SERIES.map((s) => `<th>${s.label}</th>`).join('')}</tr></thead><tbody>` +
      days
        .map(
          (day) =>
            `<tr><td>${escapeHtml(day.date.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' }))}</td>` +
            CHART_SERIES.map((s) => `<td>${day[s.key]}</td>`).join('') +
            '</tr>'
        )
        .join('') +
      '</tbody></table>';
  }
}

chartLegend?.addEventListener('click', (e) => {
  const item = e.target.closest('.legend-item');
  if (!item) return;
  const { series } = item.dataset;
  if (hiddenSeries.has(series)) hiddenSeries.delete(series);
  else hiddenSeries.add(series);
  chartShouldAnimate = true;
  renderOverview();
});

document.querySelector('.range-toggle')?.addEventListener('click', (e) => {
  const button = e.target.closest('[data-range]');
  if (!button) return;
  chartRange = Number(button.dataset.range);
  document.querySelectorAll('.range-toggle button').forEach((b) => {
    b.classList.toggle('active', b === button);
    b.setAttribute('aria-pressed', String(b === button));
  });
  const title = document.getElementById('chartTitle');
  if (title) title.textContent = `Messages, last ${chartRange} days`;
  chartShouldAnimate = true;
  renderOverview();
});

function renderSystemStatus() {
  const setRow = (id, html) => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = html;
  };
  const dot = (state) => `<span class="status-dot ${state}"></span>`;
  const labels = { connected: 'Connected', qr_ready: 'Waiting for QR scan', connecting: 'Connecting', disconnected: 'Disconnected' };
  const status = lastStatus?.status || 'disconnected';
  setRow('statusWhatsapp', `${dot(status)}${labels[status] || status}`);
  if (!appConfig) return;
  setRow('statusMaster', appConfig.masterEnabled ? `${dot('connected')}On` : `${dot('disconnected')}Off`);
  const ai = appConfig.ai || {};
  const modes = { off: 'Off', draft: 'Draft', auto: 'Auto' };
  setRow('statusAi', ai.mode === 'off' ? 'Off' : `${modes[ai.mode]} · ${escapeHtml(ai.model)}`);
}

function getAttentionItems() {
  const items = [];
  const ai = appConfig?.ai || {};
  if (lastStatus && lastStatus.status !== 'connected') {
    items.push({ level: 'critical', icon: 'wifi-off', title: "WhatsApp isn't connected", text: 'No replies can go out until it is linked.', go: 'settingsTab', action: 'Connect' });
  }
  if (appConfig && !appConfig.masterEnabled) {
    items.push({ level: 'warning', icon: 'pause-circle', title: 'Auto-Reply is off', text: 'Nothing is sent automatically right now.' });
  }
  if (bulkRestriction) {
    items.push({ level: 'critical', icon: 'octagon-alert', title: 'WhatsApp restricted this number', text: `Broadcast is blocked until ${formatRestrictionEnd(bulkRestriction.until)}.`, go: 'bulkTab', action: 'View' });
  }
  const waiting = currentDrafts.filter((d) => d.status === 'ready').length;
  if (waiting) {
    items.push({ level: 'warning', icon: 'inbox', title: `${waiting} AI ${waiting === 1 ? 'draft' : 'drafts'} waiting`, text: 'Read and send them when you can.', go: 'aiTab', action: 'Review' });
  }
  const failedDrafts = currentDrafts.filter((d) => d.status === 'failed').length;
  if (failedDrafts) {
    items.push({ level: 'critical', icon: 'alert-triangle', title: `${failedDrafts} AI ${failedDrafts === 1 ? 'reply' : 'replies'} failed`, text: 'The model could not answer.', go: 'aiTab', action: 'Open' });
  }
  if (ai.mode !== 'off' && !String(ai.knowledge || '').trim() && !knowledgeItems.length) {
    items.push({ level: 'warning', icon: 'book-open', title: 'The AI has no facts about you', text: 'Without them it can only reply generally, or guess.', go: 'aiTab', action: 'Add facts' });
  }
  if (ai.mode === 'auto' && !appConfig?.manualPauseMinutes) {
    items.push({ level: 'warning', icon: 'message-circle', title: 'The AI can reply in chats you are using', text: 'Pause When You Chat is off.', go: 'settingsTab', action: 'Change' });
  }
  return items;
}

function renderAttention() {
  if (!attentionList) return;
  const items = getAttentionItems();
  attentionList.innerHTML = items.length
    ? items
        .map(
          (item) => `
        <div class="attention-item ${item.level}">
          <i data-lucide="${item.icon}"></i>
          <div><strong>${escapeHtml(item.title)}</strong><small>${escapeHtml(item.text)}</small></div>
          ${item.go ? `<button type="button" class="link-btn" data-goto="${item.go}">${escapeHtml(item.action)}</button>` : ''}
        </div>`
        )
        .join('')
    : `<div class="attention-item good"><i data-lucide="check-circle-2"></i><div><strong>All good</strong><small>Nothing needs you right now.</small></div></div>`;
  if (window.lucide) lucide.createIcons();
}

function renderRecent() {
  if (!recentList) return;
  const recent = allActivityLogs.filter((log) => logCategory(log)).slice(0, 5);
  if (!recent.length) {
    recentList.innerHTML = '<p class="field-hint">No messages yet.</p>';
    return;
  }
  const outcome = { rule: 'Keyword rule', ai: 'AI', away: 'Away message', skipped: 'Not answered' };
  recentList.innerHTML = recent
    .map((log) => {
      const name = log.senderName || `+${log.phone}`;
      const when = new Date(log.timestamp);
      const isToday = when.toDateString() === new Date().toDateString();
      const time = isToday
        ? when.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
        : when.toLocaleDateString([], { month: 'short', day: 'numeric' });
      return `
      <div class="recent-row${log.id === newestLogId ? ' is-new' : ''}">
        <span class="recent-avatar" style="--hue:${[...name].reduce((sum, ch) => sum + ch.charCodeAt(0), 0) * 47 % 360}" aria-hidden="true">${escapeHtml(name.charAt(0).toUpperCase())}</span>
        <div class="recent-body">
          <strong>${escapeHtml(name)}</strong>
          <small>${escapeHtml(log.incomingText)}</small>
        </div>
        <span class="tag-badge">${outcome[logCategory(log)]}</span>
        <span class="activity-time">${escapeHtml(time)}</span>
      </div>`;
    })
    .join('');
}

function renderWelcome() {
  const title = document.getElementById('welcomeTitle');
  const text = document.getElementById('welcomeText');
  if (!title || !text) return;
  const hour = new Date().getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  const name = lastStatus?.user?.name?.split(' ')[0];
  title.textContent = name ? `${greeting}, ${name}` : greeting;

  if (!lastStatus || !appConfig) return;
  if (lastStatus.status !== 'connected') {
    text.textContent = 'WhatsApp is not connected, so no replies can go out right now.';
  } else if (!appConfig.masterEnabled) {
    text.textContent = 'WhatsApp is connected, but Auto-Reply is switched off.';
  } else {
    const modes = { auto: 'the AI is answering by itself', draft: 'the AI is writing drafts for you', off: 'keyword rules and away mode are on duty' };
    text.textContent = `Everything is running, and ${modes[appConfig.ai?.mode] || modes.off}.`;
  }
}

function renderOverview() {
  renderWelcome();
  renderSystemStatus();
  renderAttention();
  if (!logsLoaded || !document.getElementById('overviewTab')?.classList.contains('active')) return;
  renderChart(getRecentDays(chartRange));
  renderRecent();
}

function renderStats() {
  const days = getRecentDays();
  const today = days[6];
  const yesterday = days[5];
  animateNumber(statReplied, dayReplies(today));
  animateNumber(statSkipped, today.skipped);
  animateNumber(document.getElementById('statAi'), today.ai);
  if (statRules) statRules.textContent = (appConfig?.rules || []).filter((r) => r.enabled).length;

  renderDelta('statRepliedDelta', dayReplies(today), dayReplies(yesterday));
  renderDelta('statAiDelta', today.ai, yesterday.ai);
  renderDelta('statSkippedDelta', today.skipped, yesterday.skipped);
  renderSpark('sparkReplied', days.map(dayReplies));
  renderSpark('sparkAi', days.map((day) => day.ai));
  renderSpark('sparkSkipped', days.map((day) => day.skipped));

  const handled = days.reduce((sum, day) => sum + dayReplies(day), 0);
  const total = days.reduce((sum, day) => sum + dayTotal(day), 0);
  const rate = document.getElementById('statRate');
  const rateNote = document.getElementById('statRateNote');
  if (rate && total) animateNumber(rate, Math.round((handled / total) * 100), '%');
  else if (rate) rate.textContent = '–';
  if (rateNote) rateNote.textContent = total ? `${handled} of ${total} messages` : 'No messages yet';

  renderOverview();
}

if (activityChart && window.ResizeObserver) {
  let lastWidth = 0;
  new ResizeObserver(([entry]) => {
    const width = Math.round(entry.contentRect.width);
    if (width && width !== lastWidth) {
      lastWidth = width;
      renderOverview();
    }
  }).observe(activityChart);
}
