/**
 * CourtLog 主应用逻辑
 */
(() => {
  'use strict';

  const CHECKLIST_DEF = [
    { id: 'lens', label: '日抛硅水凝胶隐形眼镜（Hydron Slim）' },
    { id: 'grip', label: '干性手胶（检查当前吸汗状态 / 备新胶）' },
    { id: 'ankle', label: 'Mizuno 护踝' },
    { id: 'wristband', label: '棉质护腕 / 头带' },
    { id: 'shoes', label: '网球鞋 + ZAMST Footcraft AGILITY GRIP 鞋垫' },
    { id: 'hydration', label: '2L 电解质水（自制 WHO 盐水 / 宝矿力 / 补水啦）' },
    { id: 'balls', label: '网球 / 辅助器材（TopspinPro / SwitchedOn）' }
  ];

  const FOOTWEAR_LIST = [
    { name: 'ASICS Gel-Challenger', role: '网球鞋 · 稳定支撑' },
    { name: 'ASICS Gel-Resolution X', role: '网球鞋 · 高强度底线滑步' },
    { name: 'Mizuno Wave Exceed Tour 5', role: '网球鞋 · 轻量启动提速' },
    { name: 'ZAMST Footcraft AGILITY GRIP', role: '鞋垫 · 足弓锁定防滑' },
    { name: 'Mizuno 护踝', role: '护具 · 变向防崴保护' }
  ];

  const CLEARANCE_DESC = {
    1: '1 分 · 频繁下网，击球太低',
    2: '2 分 · 偏低，容错率不足',
    3: '3 分 · 一般，偶有触网',
    4: '4 分 · 良好，稳定过网留余量',
    5: '5 分 · 极佳，高度与深度兼顾'
  };

  const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

  const state = {
    activeTab: 'home',
    rackets: [],
    supplies: [],
    logs: [],
    checklist: { rackets: [], items: {} },
    theme: 'dark',
    reminderCollapsed: false,
    timer: {
      running: false,
      startTime: null,
      accumulatedSec: 0,
      netErrors: 0,
      racketId: '',
      sessionType: '底线对拉'
    },
    logFormRatings: {
      clearance: 3,
      depth: 3,
      sliceVolley: 3,
      footwork: 3
    },
    logFormNetErrors: 0
  };

  let timerInterval = null;
  let toastTimer = null;

  // ================= 工具函数 =================
  const $ = (id) => document.getElementById(id);

  function showToast(msg = '数据已暂存') {
    const el = $('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
  }

  function formatWeekday(dateStr) {
    if (!dateStr) return '';
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return WEEKDAYS[dt.getDay()] || '';
  }

  function formatClock(totalSec) {
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = Math.floor(totalSec % 60);
    return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
  }

  function getElapsedSeconds() {
    let sec = state.timer.accumulatedSec || 0;
    if (state.timer.running && state.timer.startTime) {
      sec += Math.floor((Date.now() - state.timer.startTime) / 1000);
    }
    return Math.max(0, sec);
  }

  function uid(prefix) {
    return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getRacketName(racketId) {
    const found = state.rackets.find((r) => r.id === racketId);
    return found ? found.name : '未知球拍';
  }

  function calcRacketStringHours(racket) {
    const logged = state.logs
      .filter((l) => l.racketId === racket.id && l.stringSessionId === racket.stringSessionId)
      .reduce((sum, l) => sum + Number(l.duration || 0), 0);
    return Number((Number(racket.baseHours || 0) + logged).toFixed(1));
  }

  // ================= 数据加载与持久化 =================
  async function loadAllData() {
    await CourtDB.initIfEmpty();
    const [rackets, supplies, logs, checklist, theme, reminderCollapsed, savedTimer] = await Promise.all([
      CourtDB.getAll('rackets'),
      CourtDB.getAll('supplies'),
      CourtDB.getAll('logs'),
      CourtDB.getMeta('checklist', { rackets: [], items: {} }),
      CourtDB.getMeta('theme', 'dark'),
      CourtDB.getMeta('reminderCollapsed', false),
      CourtDB.getMeta('timerState', null)
    ]);

    state.rackets = rackets;
    state.supplies = supplies;
    state.logs = logs.sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.id || '').localeCompare(a.id || ''));
    state.checklist = checklist || { rackets: [], items: {} };
    state.theme = theme || 'dark';
    state.reminderCollapsed = Boolean(reminderCollapsed);

    if (savedTimer) {
      state.timer = { ...state.timer, ...savedTimer };
    }
    if (!state.timer.racketId && state.rackets.length > 0) {
      state.timer.racketId = state.rackets[0].id;
    }

    applyTheme(state.theme);
    applyReminderState();
    renderAll();

    if (state.timer.running) {
      startTimerLoop();
    } else {
      updateTimerUI();
    }
  }

  async function saveTimerState() {
    await CourtDB.setMeta('timerState', state.timer);
  }

  // ================= 主题与提醒卡片 =================
  function applyTheme(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    $('theme-icon').textContent = theme === 'dark' ? '☀️' : '🌙';
    $('meta-theme-color').setAttribute('content', theme === 'dark' ? '#0D1117' : '#F3F6FA');
  }

  async function toggleTheme() {
    state.theme = state.theme === 'dark' ? 'light' : 'dark';
    applyTheme(state.theme);
    await CourtDB.setMeta('theme', state.theme);
    showToast(state.theme === 'light' ? '已切换户外强光浅色模式' : '已切换护眼深色模式');
  }

  function applyReminderState() {
    const card = $('reminder-card');
    const btn = $('btn-toggle-reminder');
    card.classList.toggle('collapsed', state.reminderCollapsed);
    btn.setAttribute('aria-expanded', String(!state.reminderCollapsed));
  }

  async function toggleReminder() {
    state.reminderCollapsed = !state.reminderCollapsed;
    applyReminderState();
    await CourtDB.setMeta('reminderCollapsed', state.reminderCollapsed);
  }

  // ================= 导航与 FAB =================
  function switchTab(tabName) {
    state.activeTab = tabName;
    document.querySelectorAll('.tab-view').forEach((el) => {
      el.classList.toggle('active', el.dataset.tab === tabName);
    });
    document.querySelectorAll('.nav-item').forEach((el) => {
      el.classList.toggle('active', el.dataset.target === tabName);
    });
    $('btn-fab').setAttribute('aria-label', tabName === 'gear' ? '新增球拍' : '新增训练日志');
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  // ================= 渲染总控 =================
  function renderAll() {
    renderRacketSelects();
    renderHomeChecklist();
    renderLogs();
    renderGear();
    renderStats();
    updateTimerUI();
  }

  function renderRacketSelects() {
    const homeSel = $('home-racket-select');
    const filterSel = $('filter-racket');
    const logSel = $('log-racket');

    const prevFilter = filterSel.value || 'all';
    const optionsHtml = state.rackets
      .map((r) => `<option value="${escapeHtml(r.id)}">${escapeHtml(r.name)}</option>`)
      .join('');

    homeSel.innerHTML = optionsHtml || '<option value="">请先添加球拍</option>';
    if (state.timer.racketId && state.rackets.some((r) => r.id === state.timer.racketId)) {
      homeSel.value = state.timer.racketId;
    } else if (state.rackets[0]) {
      state.timer.racketId = state.rackets[0].id;
      homeSel.value = state.timer.racketId;
    }

    $('home-session-type').value = state.timer.sessionType || '底线对拉';

    filterSel.innerHTML = '<option value="all">全部球拍</option>' + optionsHtml;
    filterSel.value = state.rackets.some((r) => r.id === prevFilter) ? prevFilter : 'all';

    logSel.innerHTML = optionsHtml || '<option value="">未选择</option>';
  }

  // ================= Tab 1: 计时器 & 赛前清单 =================
  function updateTimerUI() {
    const sec = getElapsedSeconds();
    $('timer-clock').textContent = formatClock(sec);
    const targetSec = 7200; // 默认 2 小时
    const pct = Math.min(100, (sec / targetSec) * 100);
    $('timer-progress').style.width = `${pct.toFixed(1)}%`;

    $('home-net-count').textContent = String(state.timer.netErrors || 0);

    const startBtn = $('btn-timer-start');
    const pauseBtn = $('btn-timer-pause');
    const statusText = $('timer-status-text');

    if (state.timer.running) {
      startBtn.classList.add('hidden');
      pauseBtn.classList.remove('hidden');
      statusText.textContent = '训练进行中…';
    } else {
      startBtn.classList.remove('hidden');
      pauseBtn.classList.add('hidden');
      startBtn.textContent = sec > 0 ? '继续训练' : '开始训练';
      statusText.textContent = sec > 0 ? '已暂停' : '待开始';
    }

    // 补水提醒：每 25 分钟提示一次
    const mins = Math.floor(sec / 60);
    if (mins >= 25) {
      const rounds = Math.floor(mins / 25);
      $('hydration-tip').textContent = `💧 已练 ${mins} 分钟 · 第 ${rounds} 次补水提醒（电解质水）`;
    } else {
      $('hydration-tip').textContent = '💧 建议每 25 分钟补电解质水';
    }
  }

  function startTimerLoop() {
    clearInterval(timerInterval);
    updateTimerUI();
    timerInterval = setInterval(updateTimerUI, 1000);
  }

  async function startTimer() {
    if (state.timer.running) return;
    state.timer.running = true;
    state.timer.startTime = Date.now();
    await saveTimerState();
    startTimerLoop();
    showToast('开始计时，注意过网高度！');
  }

  async function pauseTimer() {
    if (!state.timer.running) return;
    state.timer.accumulatedSec = getElapsedSeconds();
    state.timer.running = false;
    state.timer.startTime = null;
    clearInterval(timerInterval);
    await saveTimerState();
    updateTimerUI();
    showToast('计时已暂停');
  }

  async function resetTimer() {
    if (getElapsedSeconds() > 0 || state.timer.netErrors > 0) {
      if (!confirm('确认重置当前训练计时和下网计数吗？')) return;
    }
    clearInterval(timerInterval);
    state.timer.running = false;
    state.timer.startTime = null;
    state.timer.accumulatedSec = 0;
    state.timer.netErrors = 0;
    await saveTimerState();
    updateTimerUI();
    showToast('计时器已重置');
  }

  async function finishTimerToLog() {
    const elapsedSec = getElapsedSeconds();
    if (state.timer.running) {
      await pauseTimer();
    }
    // 将已练秒数换算为最接近的 0.5 小时（至少 0.5h，若未开始默认 2h）
    let duration = 2;
    if (elapsedSec >= 300) {
      duration = Math.max(0.5, Math.round((elapsedSec / 3600) * 2) / 2);
    }

    openLogModal(null, {
      date: CourtDB.todayOffset(0),
      duration,
      type: state.timer.sessionType || '底线对拉',
      racketId: state.timer.racketId || (state.rackets[0] && state.rackets[0].id) || '',
      netErrors: state.timer.netErrors || 0,
      fromTimer: true
    });
  }

  function renderHomeChecklist() {
    const selectedRackets = new Set(state.checklist.rackets || []);
    const checkedItems = state.checklist.items || {};

    $('home-racket-chips').innerHTML = state.rackets
      .map((r) => {
        const checked = selectedRackets.has(r.id);
        return `
          <button type="button" class="check-chip ${checked ? 'checked' : ''}" data-check-racket="${escapeHtml(r.id)}">
            <span>${checked ? '✓' : '○'}</span>
            <span>${escapeHtml(r.name)}</span>
          </button>
        `;
      })
      .join('');

    $('home-checklist-items').innerHTML = CHECKLIST_DEF.map((item) => {
      const checked = Boolean(checkedItems[item.id]);
      return `
        <button type="button" class="check-item ${checked ? 'checked' : ''}" data-check-item="${item.id}">
          <span class="check-box">${checked ? '✓' : ''}</span>
          <span class="check-text">${escapeHtml(item.label)}</span>
        </button>
      `;
    }).join('');

    const total = CHECKLIST_DEF.length + (selectedRackets.size > 0 ? 1 : 0);
    const doneItems = CHECKLIST_DEF.filter((i) => checkedItems[i.id]).length;
    const racketDone = selectedRackets.size > 0 ? 1 : 0;
    $('checklist-progress-text').textContent = `已准备 ${doneItems + racketDone} / ${CHECKLIST_DEF.length + 1} 项（已选 ${selectedRackets.size} 把球拍）`;
  }

  // ================= Tab 2: 训练日志与复盘 =================
  function renderLogs() {
    const fRacket = $('filter-racket').value || 'all';
    const fType = $('filter-type').value || 'all';

    const filtered = state.logs.filter((log) => {
      if (fRacket !== 'all' && log.racketId !== fRacket) return false;
      if (fType !== 'all' && log.type !== fType) return false;
      return true;
    });

    const totalHours = filtered.reduce((s, l) => s + Number(l.duration || 0), 0);
    const avgClearance = filtered.length
      ? (filtered.reduce((s, l) => s + Number(l.clearanceScore || 0), 0) / filtered.length).toFixed(1)
      : '-';
    const totalNet = filtered.reduce((s, l) => s + Number(l.netErrors || 0), 0);

    $('log-summary-strip').innerHTML = `
      <span>共 <strong>${filtered.length}</strong> 次 · <strong>${totalHours.toFixed(1)}h</strong></span>
      <span>均过网 <strong>${avgClearance}</strong> 分 · 总下网 <strong>${totalNet}</strong> 次</span>
    `;

    const container = $('log-list');
    if (filtered.length === 0) {
      container.innerHTML = `
        <div class="empty-state">
          <p>暂无符合条件的训练日志</p>
          <p class="card-sub">点击右下角 + 按钮开始记录本次练球</p>
        </div>
      `;
      return;
    }

    container.innerHTML = filtered
      .map((log) => {
        const weekday = formatWeekday(log.date);
        const highNet = Number(log.netErrors || 0) >= 10;
        return `
          <article class="log-card">
            <div class="log-card-top">
              <div>
                <div class="log-date">${escapeHtml(log.date)} ${weekday}</div>
                <div class="log-meta-line">${escapeHtml(getRacketName(log.racketId))} · ${escapeHtml(log.location || '球场')}</div>
              </div>
              <div style="display:flex;gap:6px;align-items:center;">
                <span class="badge badge-accent">${escapeHtml(log.type)}</span>
                <span class="pill">${Number(log.duration || 0)}h</span>
              </div>
            </div>

            <div class="log-metrics">
              <div class="metric-pill">
                <span>过网高度控制</span>
                <strong>${log.clearanceScore || 3} / 5</strong>
              </div>
              <div class="metric-pill ${highNet ? 'high-net' : ''}">
                <span>下网失误</span>
                <strong>${log.netErrors ?? 0} 次</strong>
              </div>
            </div>

            <div class="log-sub-scores">
              <span>深度与变线：<strong>${log.depthScore || 3}</strong>/5</span>
              <span>切削/截击：<strong>${log.sliceVolleyScore || 3}</strong>/5</span>
              <span>脚步垫步：<strong>${log.footworkScore || 3}</strong>/5</span>
            </div>

            ${log.notes ? `<div class="log-notes">${escapeHtml(log.notes)}</div>` : ''}

            <div class="log-card-actions">
              <button type="button" class="btn btn-secondary btn-sm" data-edit-log="${escapeHtml(log.id)}">编辑 / 复盘</button>
            </div>
          </article>
        `;
      })
      .join('');
  }

  // ================= Tab 3: 装备与线床管理 =================
  function renderGear() {
    // 球拍列表
    const racketList = $('racket-list');
    if (state.rackets.length === 0) {
      racketList.innerHTML = '<div class="empty-state">暂未添加球拍，点击右上角 + 球拍添加</div>';
    } else {
      racketList.innerHTML = state.rackets
        .map((r) => {
          const hours = calcRacketStringHours(r);
          const threshold = Number(r.thresholdHours || 18);
          const pct = Math.min(100, (hours / threshold) * 100);
          const isAlert = hours >= threshold;
          const isWarn = !isAlert && pct >= 75;
          const barClass = isAlert ? 'danger' : isWarn ? 'warn' : '';

          return `
            <article class="racket-card ${isAlert ? 'alert-restring' : ''}">
              <div class="racket-top">
                <div>
                  <div class="racket-name">${escapeHtml(r.name)}</div>
                  <div class="racket-specs">${r.weight ? `${r.weight}g · ` : ''}${escapeHtml(r.stringModel || '未填球线')} · ${escapeHtml(r.tension || '未填磅数')}</div>
                </div>
                ${
                  isAlert
                    ? '<span class="badge badge-danger">⚠️ 建议检查掉磅/换线</span>'
                    : `<span class="pill">穿线 ${escapeHtml(r.stringDate || '-')}</span>`
                }
              </div>

              <div class="racket-hours-row">
                <span>当前线床累计</span>
                <span><strong class="racket-hours-big">${hours}</strong> / ${threshold} 小时</span>
              </div>

              <div class="progress-track" style="margin-bottom:4px;">
                <div class="progress-fill ${barClass}" style="width:${pct.toFixed(1)}%"></div>
              </div>

              ${r.note ? `<div class="card-sub">${escapeHtml(r.note)}</div>` : ''}

              <div class="racket-actions">
                <button type="button" class="btn btn-secondary btn-sm flex-1" data-edit-racket="${escapeHtml(r.id)}">编辑线床</button>
                <button type="button" class="btn btn-accent btn-sm flex-1" data-restring-racket="${escapeHtml(r.id)}">已换新线（归零）</button>
              </div>
            </article>
          `;
        })
        .join('');
    }

    // 消耗品库存
    const supplyList = $('supply-list');
    supplyList.innerHTML = state.supplies
      .map((s) => {
        const isLow = Number(s.qty) <= Number(s.minQty);
        return `
          <article class="supply-card ${isLow ? 'low-stock' : ''}">
            <div class="supply-info">
              <div class="supply-name">
                <span>${escapeHtml(s.name)}</span>
                ${isLow ? '<span class="badge badge-danger">需补货</span>' : ''}
              </div>
              <div class="supply-sub">警戒值：≤ ${s.minQty} ${escapeHtml(s.unit)} · <button type="button" class="btn btn-ghost" style="padding:0;font-size:12px;text-decoration:underline;" data-edit-supply="${escapeHtml(s.id)}">编辑</button></div>
            </div>
            <div class="supply-controls">
              <button type="button" class="btn-qty" data-supply-delta="${escapeHtml(s.id)}" data-delta="-1" aria-label="减少">−</button>
              <span class="supply-qty">${s.qty}<small style="font-size:12px;font-weight:500;">${escapeHtml(s.unit)}</small></span>
              <button type="button" class="btn-qty" data-supply-delta="${escapeHtml(s.id)}" data-delta="1" aria-label="增加">+</button>
            </div>
          </article>
        `;
      })
      .join('');

    // 球鞋与护具参考清单
    $('footwear-list').innerHTML = FOOTWEAR_LIST.map(
      (f) => `
      <div class="static-gear-item">
        <strong>${escapeHtml(f.name)}</strong>
        <span class="card-sub">${escapeHtml(f.role)}</span>
      </div>
    `
    ).join('');
  }

  // ================= Tab 4: 统计与图表 =================
  function renderStats() {
    const now = new Date();
    const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const monthLogs = state.logs.filter((l) => (l.date || '').startsWith(ym));

    const monthHours = monthLogs.reduce((s, l) => s + Number(l.duration || 0), 0);
    const totalHours = state.logs.reduce((s, l) => s + Number(l.duration || 0), 0);
    const avgClearance = state.logs.length
      ? (state.logs.reduce((s, l) => s + Number(l.clearanceScore || 0), 0) / state.logs.length).toFixed(1)
      : '0.0';
    const totalNetErrors = state.logs.reduce((s, l) => s + Number(l.netErrors || 0), 0);
    const avgNetErrors = state.logs.length ? (totalNetErrors / state.logs.length).toFixed(1) : '0.0';

    $('stats-kpi-grid').innerHTML = `
      <div class="kpi-card">
        <span class="kpi-label">本月累计训练</span>
        <span class="kpi-value">${monthHours.toFixed(1)}h</span>
        <span class="kpi-sub">本月 ${monthLogs.length} 次 · 总计 ${totalHours.toFixed(1)}h</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">平均过网评分</span>
        <span class="kpi-value">${avgClearance}</span>
        <span class="kpi-sub">满分 5 分（越高容错越好）</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">场均下网失误</span>
        <span class="kpi-value" style="color:var(--warn);">${avgNetErrors}</span>
        <span class="kpi-sub">累计下网 ${totalNetErrors} 次</span>
      </div>
      <div class="kpi-card">
        <span class="kpi-label">需关注线床 / 库存</span>
        <span class="kpi-value" style="color:var(--danger);">${
          state.rackets.filter((r) => calcRacketStringHours(r) >= Number(r.thresholdHours || 18)).length +
          state.supplies.filter((s) => Number(s.qty) <= Number(s.minQty)).length
        }</span>
        <span class="kpi-sub">待换线或需补货提醒项</span>
      </div>
    `;

    // 近 10 次记录（按时间正序用于趋势图）
    const recent = [...state.logs].slice(0, 10).reverse();
    renderClearanceChart(recent);
    renderNetErrorChart(recent);
    renderRacketShare();
  }

  function renderClearanceChart(logs) {
    const box = $('chart-clearance');
    if (logs.length === 0) {
      box.innerHTML = '<div class="empty-state">暂无训练记录</div>';
      return;
    }
    const w = 360;
    const h = 165;
    const padX = 28;
    const padY = 24;
    const plotW = w - padX * 2;
    const plotH = h - padY * 2;

    const points = logs.map((l, idx) => {
      const x = logs.length === 1 ? w / 2 : padX + (idx / (logs.length - 1)) * plotW;
      const val = Math.max(1, Math.min(5, Number(l.clearanceScore || 3)));
      const y = padY + plotH - ((val - 1) / 4) * plotH;
      return { x, y, val, label: (l.date || '').slice(5) };
    });

    const polyPoints = points.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
    const gridLines = [1, 2, 3, 4, 5]
      .map((v) => {
        const y = padY + plotH - ((v - 1) / 4) * plotH;
        return `
          <line x1="${padX}" y1="${y}" x2="${w - padX}" y2="${y}" stroke="var(--border)" stroke-dasharray="3 3" />
          <text x="6" y="${y + 4}" fill="var(--text-muted)" font-size="11">${v}</text>
        `;
      })
      .join('');

    const dots = points
      .map(
        (p) => `
        <circle cx="${p.x}" cy="${p.y}" r="5" fill="var(--accent)" stroke="var(--surface)" stroke-width="2" />
        <text x="${p.x}" y="${p.y - 9}" text-anchor="middle" fill="var(--text)" font-size="11" font-weight="700">${p.val}</text>
        <text x="${p.x}" y="${h - 4}" text-anchor="middle" fill="var(--text-muted)" font-size="10">${p.label}</text>
      `
      )
      .join('');

    box.innerHTML = `
      <svg class="chart-svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
        ${gridLines}
        <polyline fill="none" stroke="var(--accent)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round" points="${polyPoints}" />
        ${dots}
      </svg>
    `;
  }

  function renderNetErrorChart(logs) {
    const box = $('chart-net-errors');
    if (logs.length === 0) {
      box.innerHTML = '<div class="empty-state">暂无训练记录</div>';
      return;
    }
    const w = 360;
    const h = 165;
    const padX = 20;
    const padTop = 24;
    const padBottom = 24;
    const plotW = w - padX * 2;
    const plotH = h - padTop - padBottom;
    const maxVal = Math.max(10, ...logs.map((l) => Number(l.netErrors || 0)));
    const barGap = 8;
    const barW = Math.min(34, (plotW - barGap * (logs.length - 1)) / logs.length);
    const totalBarsW = barW * logs.length + barGap * (logs.length - 1);
    const startX = (w - totalBarsW) / 2;

    const bars = logs
      .map((l, idx) => {
        const val = Number(l.netErrors || 0);
        const bh = Math.max(4, (val / maxVal) * plotH);
        const x = startX + idx * (barW + barGap);
        const y = padTop + (plotH - bh);
        const color = val >= 10 ? 'var(--danger)' : val >= 6 ? 'var(--warn)' : 'var(--ok)';
        return `
          <rect x="${x}" y="${y}" width="${barW}" height="${bh}" rx="6" fill="${color}" />
          <text x="${x + barW / 2}" y="${y - 6}" text-anchor="middle" fill="var(--text)" font-size="11" font-weight="700">${val}</text>
          <text x="${x + barW / 2}" y="${h - 6}" text-anchor="middle" fill="var(--text-muted)" font-size="10">${(l.date || '').slice(5)}</text>
        `;
      })
      .join('');

    box.innerHTML = `
      <svg class="chart-svg" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none">
        <line x1="${padX}" y1="${padTop + plotH}" x2="${w - padX}" y2="${padTop + plotH}" stroke="var(--border)" />
        ${bars}
      </svg>
    `;
  }

  function renderRacketShare() {
    const box = $('chart-racket-share');
    const totals = new Map();
    let grandTotal = 0;

    for (const l of state.logs) {
      const h = Number(l.duration || 0);
      grandTotal += h;
      totals.set(l.racketId, (totals.get(l.racketId) || 0) + h);
    }

    if (grandTotal <= 0) {
      box.innerHTML = '<div class="empty-state">暂无训练时长统计</div>';
      return;
    }

    const rows = state.rackets
      .map((r) => ({
        name: r.name,
        hours: totals.get(r.id) || 0
      }))
      .sort((a, b) => b.hours - a.hours);

    box.innerHTML = rows
      .map((row) => {
        const pct = ((row.hours / grandTotal) * 100).toFixed(0);
        return `
          <div>
            <div class="bar-item-head">
              <strong>${escapeHtml(row.name)}</strong>
              <span>${row.hours.toFixed(1)}h (${pct}%)</span>
            </div>
            <div class="progress-track" style="margin-bottom:0;">
              <div class="progress-fill" style="width:${pct}%"></div>
            </div>
          </div>
        `;
      })
      .join('');
  }

  // ================= 弹窗控制：日志 =================
  let pendingClearTimerOnSave = false;

  function setRatingGroupUI(group, val) {
    state.logFormRatings[group] = val;
    document.querySelectorAll(`.rating-buttons[data-rating-group="${group}"] .rate-btn`).forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.val) === val);
    });
    if (group === 'clearance') {
      $('rating-clearance-desc').textContent = CLEARANCE_DESC[val] || `${val} 分`;
    }
  }

  function updateLogWeekdayHint() {
    $('log-weekday-hint').textContent = formatWeekday($('log-date').value);
  }

  function openLogModal(existingLog = null, prefill = null) {
    pendingClearTimerOnSave = Boolean(prefill && prefill.fromTimer);
    $('modal-log-title').textContent = existingLog ? '编辑训练日志' : '新增训练日志';
    $('btn-delete-log').classList.toggle('hidden', !existingLog);

    if (existingLog) {
      $('log-id').value = existingLog.id;
      $('log-date').value = existingLog.date || CourtDB.todayOffset(0);
      $('log-duration').value = existingLog.duration || 2;
      $('log-type').value = existingLog.type || '底线对拉';
      $('log-racket').value = existingLog.racketId || (state.rackets[0] && state.rackets[0].id) || '';
      $('log-location').value = existingLog.location || '广宁县体育中心网球场';
      $('log-notes').value = existingLog.notes || '';
      state.logFormNetErrors = Number(existingLog.netErrors || 0);
      setRatingGroupUI('clearance', Number(existingLog.clearanceScore || 3));
      setRatingGroupUI('depth', Number(existingLog.depthScore || 3));
      setRatingGroupUI('sliceVolley', Number(existingLog.sliceVolleyScore || 3));
      setRatingGroupUI('footwork', Number(existingLog.footworkScore || 3));
    } else {
      $('log-id').value = '';
      $('log-date').value = (prefill && prefill.date) || CourtDB.todayOffset(0);
      $('log-duration').value = (prefill && prefill.duration) || 2;
      $('log-type').value = (prefill && prefill.type) || '底线对拉';
      $('log-racket').value = (prefill && prefill.racketId) || state.timer.racketId || (state.rackets[0] && state.rackets[0].id) || '';
      $('log-location').value = '广宁县体育中心网球场';
      $('log-notes').value = '';
      state.logFormNetErrors = (prefill && prefill.netErrors) || 0;
      setRatingGroupUI('clearance', 3);
      setRatingGroupUI('depth', 3);
      setRatingGroupUI('sliceVolley', 3);
      setRatingGroupUI('footwork', 3);
    }

    $('log-net-count').textContent = String(state.logFormNetErrors);
    updateLogWeekdayHint();
    syncDurationChips($('log-duration').value);
    $('modal-log').classList.remove('hidden');
  }

  function syncDurationChips(val) {
    document.querySelectorAll('.quick-duration-chips .chip-btn').forEach((btn) => {
      btn.classList.toggle('active', Number(btn.dataset.dur) === Number(val));
    });
  }

  async function saveLogForm(e) {
    e.preventDefault();
    const id = $('log-id').value || uid('log');
    const existing = state.logs.find((l) => l.id === id);
    const racketId = $('log-racket').value;
    const racket = state.rackets.find((r) => r.id === racketId);

    const record = {
      id,
      date: $('log-date').value,
      duration: Number($('log-duration').value || 2),
      type: $('log-type').value,
      location: $('log-location').value.trim() || '广宁县体育中心网球场',
      racketId,
      // 编辑已有记录且未更换球拍时保留原 stringSessionId，否则绑定到该拍当前线床周期
      stringSessionId:
        existing && existing.racketId === racketId
          ? existing.stringSessionId
          : (racket && racket.stringSessionId) || 'default',
      clearanceScore: state.logFormRatings.clearance,
      netErrors: state.logFormNetErrors,
      depthScore: state.logFormRatings.depth,
      sliceVolleyScore: state.logFormRatings.sliceVolley,
      footworkScore: state.logFormRatings.footwork,
      notes: $('log-notes').value.trim()
    };

    await CourtDB.put('logs', record);

    if (pendingClearTimerOnSave) {
      state.timer.running = false;
      state.timer.startTime = null;
      state.timer.accumulatedSec = 0;
      state.timer.netErrors = 0;
      await saveTimerState();
      pendingClearTimerOnSave = false;
    }

    closeModal('modal-log');
    await loadAllData();
    showToast('训练日志已保存，球拍线床时长已同步更新');
  }

  async function deleteLogRecord() {
    const id = $('log-id').value;
    if (!id || !confirm('确定删除这条训练日志吗？')) return;
    await CourtDB.remove('logs', id);
    closeModal('modal-log');
    await loadAllData();
    showToast('日志已删除，数据已暂存');
  }

  // ================= 弹窗控制：球拍与消耗品 =================
  function openRacketModal(racket = null) {
    $('modal-racket-title').textContent = racket ? '编辑球拍与线床' : '新增球拍';
    $('btn-delete-racket').classList.toggle('hidden', !racket);

    if (racket) {
      $('racket-id').value = racket.id;
      $('racket-name').value = racket.name || '';
      $('racket-weight').value = racket.weight || '';
      $('racket-threshold').value = racket.thresholdHours || 18;
      $('racket-string').value = racket.stringModel || '';
      $('racket-tension').value = racket.tension || '';
      $('racket-string-date').value = racket.stringDate || CourtDB.todayOffset(0);
      $('racket-base-hours').value = racket.baseHours || 0;
      $('racket-note').value = racket.note || '';
    } else {
      $('racket-id').value = '';
      $('racket-name').value = '';
      $('racket-weight').value = 305;
      $('racket-threshold').value = 18;
      $('racket-string').value = '';
      $('racket-tension').value = '48 lbs';
      $('racket-string-date').value = CourtDB.todayOffset(0);
      $('racket-base-hours').value = 0;
      $('racket-note').value = '';
    }

    $('modal-racket').classList.remove('hidden');
  }

  async function saveRacketForm(e) {
    e.preventDefault();
    const id = $('racket-id').value || uid('rk');
    const existing = state.rackets.find((r) => r.id === id);

    const record = {
      id,
      name: $('racket-name').value.trim(),
      weight: Number($('racket-weight').value || 0),
      thresholdHours: Number($('racket-threshold').value || 18),
      stringModel: $('racket-string').value.trim(),
      tension: $('racket-tension').value.trim(),
      stringDate: $('racket-string-date').value || CourtDB.todayOffset(0),
      baseHours: Number($('racket-base-hours').value || 0),
      note: $('racket-note').value.trim(),
      stringSessionId: existing ? existing.stringSessionId : uid('ss')
    };

    await CourtDB.put('rackets', record);
    closeModal('modal-racket');
    await loadAllData();
    showToast('球拍信息已保存，数据已暂存');
  }

  async function restringRacket(racketId) {
    const racket = state.rackets.find((r) => r.id === racketId);
    if (!racket) return;
    if (!confirm(`确认「${racket.name}」已更换新线？\n将更新穿线日期为今天，并重置当前线床计时为 0 小时（历史训练日志仍完整保留）。`)) {
      return;
    }
    const updated = {
      ...racket,
      stringDate: CourtDB.todayOffset(0),
      baseHours: 0,
      stringSessionId: uid('ss')
    };
    await CourtDB.put('rackets', updated);
    await loadAllData();
    showToast(`${racket.name} 已开启新线床计时`);
  }

  async function deleteRacketRecord() {
    const id = $('racket-id').value;
    if (!id || !confirm('确定删除这把球拍吗？关联的历史日志不会被删除。')) return;
    await CourtDB.remove('rackets', id);
    closeModal('modal-racket');
    await loadAllData();
    showToast('球拍已删除');
  }

  function openSupplyModal(supply = null) {
    $('modal-supply-title').textContent = supply ? '编辑消耗品' : '新增消耗品';
    $('btn-delete-supply').classList.toggle('hidden', !supply);

    if (supply) {
      $('supply-id').value = supply.id;
      $('supply-name').value = supply.name || '';
      $('supply-qty').value = supply.qty ?? 0;
      $('supply-unit').value = supply.unit || '个';
      $('supply-min').value = supply.minQty ?? 2;
    } else {
      $('supply-id').value = '';
      $('supply-name').value = '';
      $('supply-qty').value = 5;
      $('supply-unit').value = '条';
      $('supply-min').value = 2;
    }

    $('modal-supply').classList.remove('hidden');
  }

  async function saveSupplyForm(e) {
    e.preventDefault();
    const id = $('supply-id').value || uid('sp');
    const record = {
      id,
      name: $('supply-name').value.trim(),
      qty: Math.max(0, Number($('supply-qty').value || 0)),
      unit: $('supply-unit').value.trim() || '个',
      minQty: Math.max(0, Number($('supply-min').value || 0))
    };
    await CourtDB.put('supplies', record);
    closeModal('modal-supply');
    await loadAllData();
    showToast('消耗品库存已保存，数据已暂存');
  }

  async function deleteSupplyRecord() {
    const id = $('supply-id').value;
    if (!id || !confirm('确定删除这项消耗品吗？')) return;
    await CourtDB.remove('supplies', id);
    closeModal('modal-supply');
    await loadAllData();
    showToast('消耗品已删除');
  }

  function closeModal(modalId) {
    $(modalId).classList.add('hidden');
  }

  // ================= 备份导出与导入 =================
  async function exportBackup() {
    const payload = await CourtDB.exportAll();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `courtlog-backup-${CourtDB.todayOffset(0)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast('JSON 备份文件已导出');
  }

  async function importBackup(file) {
    if (!file) return;
    try {
      const text = await file.text();
      const json = JSON.parse(text);
      await CourtDB.importAll(json);
      await loadAllData();
      showToast('备份已成功恢复！');
    } catch (err) {
      alert(`导入失败：${err.message || '请检查是否为正确的 JSON 备份文件'}`);
    }
  }

  // ================= 事件绑定 =================
  function bindEvents() {
    // 底部导航
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.target));
    });

    // 顶部主题切换 & 设置页主题切换
    $('btn-theme-toggle').addEventListener('click', toggleTheme);
    $('btn-settings-theme').addEventListener('click', toggleTheme);

    // 提醒卡片折叠
    $('btn-toggle-reminder').addEventListener('click', toggleReminder);

    // 计时器与首页下网计数
    $('btn-timer-start').addEventListener('click', startTimer);
    $('btn-timer-pause').addEventListener('click', pauseTimer);
    $('btn-timer-reset').addEventListener('click', resetTimer);
    $('btn-timer-finish').addEventListener('click', finishTimerToLog);

    $('home-racket-select').addEventListener('change', async (e) => {
      state.timer.racketId = e.target.value;
      await saveTimerState();
    });

    $('home-session-type').addEventListener('change', async (e) => {
      state.timer.sessionType = e.target.value;
      await saveTimerState();
    });

    $('btn-home-net-plus').addEventListener('click', async () => {
      state.timer.netErrors = (state.timer.netErrors || 0) + 1;
      updateTimerUI();
      await saveTimerState();
    });

    $('btn-home-net-minus').addEventListener('click', async () => {
      state.timer.netErrors = Math.max(0, (state.timer.netErrors || 0) - 1);
      updateTimerUI();
      await saveTimerState();
    });

    // 赛前清单委托点击
    $('home-racket-chips').addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-check-racket]');
      if (!btn) return;
      const rkId = btn.dataset.checkRacket;
      const set = new Set(state.checklist.rackets || []);
      if (set.has(rkId)) set.delete(rkId);
      else set.add(rkId);
      state.checklist.rackets = [...set];
      renderHomeChecklist();
      await CourtDB.setMeta('checklist', state.checklist);
      showToast('清单已暂存');
    });

    $('home-checklist-items').addEventListener('click', async (e) => {
      const btn = e.target.closest('[data-check-item]');
      if (!btn) return;
      const itemId = btn.dataset.checkItem;
      state.checklist.items = state.checklist.items || {};
      state.checklist.items[itemId] = !state.checklist.items[itemId];
      renderHomeChecklist();
      await CourtDB.setMeta('checklist', state.checklist);
    });

    $('btn-reset-checklist').addEventListener('click', async () => {
      state.checklist.items = {};
      renderHomeChecklist();
      await CourtDB.setMeta('checklist', state.checklist);
      showToast('今日清单已重置');
    });

    // 日志筛选与编辑
    $('filter-racket').addEventListener('change', renderLogs);
    $('filter-type').addEventListener('change', renderLogs);
    $('log-list').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-edit-log]');
      if (!btn) return;
      const log = state.logs.find((l) => l.id === btn.dataset.editLog);
      if (log) openLogModal(log);
    });

    // 装备页操作委托
    $('btn-add-racket').addEventListener('click', () => openRacketModal(null));
    $('btn-add-supply').addEventListener('click', () => openSupplyModal(null));

    $('racket-list').addEventListener('click', (e) => {
      const editBtn = e.target.closest('[data-edit-racket]');
      if (editBtn) {
        const rk = state.rackets.find((r) => r.id === editBtn.dataset.editRacket);
        if (rk) openRacketModal(rk);
        return;
      }
      const restringBtn = e.target.closest('[data-restring-racket]');
      if (restringBtn) {
        restringRacket(restringBtn.dataset.restringRacket);
      }
    });

    $('supply-list').addEventListener('click', async (e) => {
      const deltaBtn = e.target.closest('[data-supply-delta]');
      if (deltaBtn) {
        const sp = state.supplies.find((s) => s.id === deltaBtn.dataset.supplyDelta);
        if (!sp) return;
        const delta = Number(deltaBtn.dataset.delta);
        const updated = { ...sp, qty: Math.max(0, Number(sp.qty) + delta) };
        await CourtDB.put('supplies', updated);
        await loadAllData();
        showToast(`${sp.name}：剩余 ${updated.qty} ${sp.unit}`);
        return;
      }
      const editBtn = e.target.closest('[data-edit-supply]');
      if (editBtn) {
        const sp = state.supplies.find((s) => s.id === editBtn.dataset.editSupply);
        if (sp) openSupplyModal(sp);
      }
    });

    // FAB 快捷新增
    $('btn-fab').addEventListener('click', () => {
      if (state.activeTab === 'gear') {
        openRacketModal(null);
      } else {
        openLogModal(null);
      }
    });

    // 日志表单交互
    $('log-date').addEventListener('change', updateLogWeekdayHint);
    $('log-duration').addEventListener('input', (e) => syncDurationChips(e.target.value));
    document.querySelectorAll('.quick-duration-chips .chip-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        $('log-duration').value = btn.dataset.dur;
        syncDurationChips(btn.dataset.dur);
      });
    });

    $('btn-log-net-plus').addEventListener('click', () => {
      state.logFormNetErrors += 1;
      $('log-net-count').textContent = String(state.logFormNetErrors);
    });
    $('btn-log-net-minus').addEventListener('click', () => {
      state.logFormNetErrors = Math.max(0, state.logFormNetErrors - 1);
      $('log-net-count').textContent = String(state.logFormNetErrors);
    });

    document.querySelectorAll('.rating-buttons').forEach((groupEl) => {
      groupEl.addEventListener('click', (e) => {
        const btn = e.target.closest('.rate-btn');
        if (!btn) return;
        setRatingGroupUI(groupEl.dataset.ratingGroup, Number(btn.dataset.val));
      });
    });

    $('form-log').addEventListener('submit', saveLogForm);
    $('btn-delete-log').addEventListener('click', deleteLogRecord);

    // 球拍 & 消耗品表单
    $('form-racket').addEventListener('submit', saveRacketForm);
    $('btn-delete-racket').addEventListener('click', deleteRacketRecord);
    $('form-supply').addEventListener('submit', saveSupplyForm);
    $('btn-delete-supply').addEventListener('click', deleteSupplyRecord);

    // 关闭弹窗
    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.close));
    });
    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) backdrop.classList.add('hidden');
      });
    });

    // 备份 & 重置
    $('btn-export-json').addEventListener('click', exportBackup);
    $('btn-import-json').addEventListener('click', () => $('input-import-file').click());
    $('input-import-file').addEventListener('change', (e) => {
      importBackup(e.target.files[0]);
      e.target.value = '';
    });
    $('btn-reset-demo').addEventListener('click', async () => {
      if (!confirm('确认恢复默认初始数据吗？当前所有自定义日志和修改将被覆盖。')) return;
      await CourtDB.resetToDefault();
      await loadAllData();
      showToast('已恢复默认初始数据');
    });
  }

  // ================= Service Worker 注册 =================
  function registerSW() {
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch(() => {});
      });
    }
  }

  // ================= 启动 =================
  document.addEventListener('DOMContentLoaded', () => {
    bindEvents();
    loadAllData();
    registerSW();
  });
})();
