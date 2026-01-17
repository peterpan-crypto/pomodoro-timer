(() => {
  // Key lưu dữ liệu trong localStorage
  const STORAGE_KEY = "pomodoroApp_v2";

  // Khai báo các chế độ và nhãn hiển thị
  const MODES = {
    focus: { label: "TẬP TRUNG", badge: "focus" },
    short: { label: "NGHỈ NGẮN", badge: "short" },
    long:  { label: "NGHỈ DÀI",  badge: "long"  },
  };

  // Giá trị mặc định 
  const DEFAULTS = {
    config: {
      focusMin: 25,
      shortMin: 5,
      longMin: 15,
      longEvery: 4,
      soundEnabled: true,
      autoStartBreaks: true,
      autoStartPomodoros: false,
    },
    state: {
      mode: "focus",
      isRunning: false,

      // durationSec là tổng thời lượng của phiên hiện tại
      // endTimeMs giúp đếm giờ không bị lệch theo thời gian
      // remainingSec dùng khi tạm dừng để nhớ còn lại bao nhiêu giây
      durationSec: 25 * 60,
      endTimeMs: null,
      remainingSec: 25 * 60,

      // Theo dõi theo ngày
      todayISO: isoDate(new Date()),
      sessionsToday: 0,
      focusMinutesToday: 0,
      historyToday: [],

      // Theo dõi mọi thời gian
      totalSessionsAllTime: 0,

      // Dùng để tính streak ngày liên tiếp
      dailyFocusCounts: {},
    }
  };

  // Lấy element theo id
  const $ = (id) => document.getElementById(id);

  // Các element của đồng hồ
  const timeDisplay = $("timeDisplay");
  const modeLabel = $("modeLabel");
  const progressBar = $("progressBar");

  // Các nút điều khiển
  const startBtn = $("startBtn");
  const pauseBtn = $("pauseBtn");
  const resetBtn = $("resetBtn");
  const skipBtn = $("skipBtn");

  // Hiển thị số phiên focus và streak
  const cycleCount = $("cycleCount");
  const streakCount = $("streakCount");

  // Thống kê hôm nay và tổng mọi thời gian
  const sessionsTodayEl = $("sessionsToday");
  const focusMinutesTodayEl = $("focusMinutesToday");
  const totalSessionsAllTimeEl = $("totalSessionsAllTime");

  // Danh sách lịch sử và nút xóa lịch sử
  const historyList = $("historyList");
  const clearHistoryBtn = $("clearHistoryBtn");

  // Toggle tự chạy
  const autoStartBreaksEl = $("autoStartBreaks");
  const autoStartPomodorosEl = $("autoStartPomodoros");

  // Modal cài đặt
  const openSettingsBtn = $("openSettingsBtn");
  const closeSettingsBtn = $("closeSettingsBtn");
  const settingsModal = $("settingsModal");
  const settingsBackdrop = $("settingsBackdrop");
  const saveSettingsBtn = $("saveSettingsBtn");
  const resetDefaultsBtn = $("resetDefaultsBtn");

  // Input cài đặt thời gian
  const focusInput = $("focusInput");
  const shortInput = $("shortInput");
  const longInput = $("longInput");
  const longEveryInput = $("longEveryInput");
  const soundEnabledEl = $("soundEnabled");

  // Toast thông báo nhanh
  const toast = $("toast");
  let toastTimer = null;

  // Các tab chế độ
  const tabs = Array.from(document.querySelectorAll(".tab"));

  // Âm báo khi hết giờ 
  const alarmSound = new Audio("./music/alarm.mp3");
  alarmSound.preload = "auto";

  // Dữ liệu app lấy từ localStorage
  let app = loadApp();

  // Interval để cập nhật đồng hồ
  let tickInterval = null;

  // Khởi tạo: kiểm tra đổi ngày, đồng bộ UI, vẽ giao diện, gắn sự kiện
  ensureTodayRollOver();
  syncConfigToUI();
  renderAll();
  bindEvents();

  // Tạo chuỗi ngày dạng YYYY-MM-DD theo thời gian local
  function isoDate(d) {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
  }

  // Ép giá trị input thành số nguyên trong khoảng min max
  // Nếu không hợp lệ thì dùng fallback
  function clampInt(value, min, max, fallback) {
    const n = Number.parseInt(value, 10);
    if (Number.isNaN(n)) return fallback;
    return Math.min(max, Math.max(min, n));
  }

  // Đổi giây thành mm:ss để hiển thị
  function formatTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    const mm = String(Math.floor(s / 60)).padStart(2, "0");
    const ss = String(s % 60).padStart(2, "0");
    return `${mm}:${ss}`;
  }

  // Hiện toast và tự ẩn sau vài giây
  // kind dùng đổi màu chấm tròn trong toast
  function showToast(message, kind = "info") {
    if (toastTimer) clearTimeout(toastTimer);

    toast.innerHTML = `<span class="dot"></span><span>${escapeHtml(message)}</span>`;
    toast.classList.remove("is-hidden");

    const dot = toast.querySelector(".dot");
    if (dot) {
      if (kind === "danger") dot.style.background = "var(--danger)";
      else if (kind === "primary") dot.style.background = "var(--primary)";
      else dot.style.background = "var(--primary-2)";
    }

    toastTimer = setTimeout(() => {
      toast.classList.add("is-hidden");
    }, 2400);
  }

  // Chống chèn HTML khi render nội dung từ dữ liệu
  function escapeHtml(str) {
    return String(str)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#039;");
  }

  // Lấy tổng thời lượng theo chế độ
  function durationForMode(mode) {
    const c = app.config;
    if (mode === "focus") return c.focusMin * 60;
    if (mode === "short") return c.shortMin * 60;
    return c.longMin * 60;
  }

  // Bật tắt nút theo trạng thái chạy
  function setButtonsState() {
    startBtn.disabled = app.state.isRunning;
    pauseBtn.disabled = !app.state.isRunning;
  }

  function setTabActive(mode) {
    tabs.forEach(t => {
      const isActive = t.dataset.mode === mode;
      t.classList.toggle("is-active", isActive);
      t.setAttribute("aria-selected", isActive ? "true" : "false");
    });
  }
  function progressPercent() {
    const total = app.state.durationSec || 1;
    const remain = getRemainingSec();
    const done = total - remain;
    return Math.max(0, Math.min(100, Math.round((done / total) * 100)));
  }

  // Tính số giây còn lại
  // Nếu đang chạy thì lấy endTimeMs trừ Date.now để chống lệch
  // Nếu đang pause thì dùng remainingSec
  function getRemainingSec() {
    if (!app.state.isRunning || !app.state.endTimeMs) {
      return app.state.remainingSec;
    }
    const diffMs = app.state.endTimeMs - Date.now();
    return Math.max(0, Math.ceil(diffMs / 1000));
  }

  // Set remainingSec và đảm bảo không âm
  function setRemainingSec(sec) {
    app.state.remainingSec = Math.max(0, Math.floor(sec));
  }

  // Đọc dữ liệu từ localStorage
  // Nếu thiếu key hoặc lỗi parse thì dùng DEFAULTS
  function loadApp() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return structuredClone(DEFAULTS);

      const parsed = JSON.parse(raw);
      return deepMerge(structuredClone(DEFAULTS), parsed);
    } catch {
      return structuredClone(DEFAULTS);
    }
  }

  // Lưu dữ liệu hiện tại xuống localStorage
  function saveApp() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(app));
    } catch {
      // Không làm gì nếu trình duyệt chặn hoặc đầy dung lượng
    }
  }
  function deepMerge(base, incoming) {
    if (typeof incoming !== "object" || incoming === null) return base;

    for (const key of Object.keys(incoming)) {
      const v = incoming[key];
      if (Array.isArray(v)) base[key] = v.slice();
      else if (typeof v === "object" && v !== null) {
        if (typeof base[key] !== "object" || base[key] === null) base[key] = {};
        base[key] = deepMerge(base[key], v);
      } else {
        base[key] = v;
      }
    }
    return base;
  }

  // Kiểm tra nếu sang ngày mới thì reset thống kê ngày
  function ensureTodayRollOver() {
    const nowISO = isoDate(new Date());
    if (app.state.todayISO !== nowISO) {
      stopTick();
      app.state.isRunning = false;
      app.state.endTimeMs = null;

      app.state.todayISO = nowISO;
      app.state.sessionsToday = 0;
      app.state.focusMinutesToday = 0;
      app.state.historyToday = [];

      app.state.mode = "focus";
      app.state.durationSec = durationForMode("focus");
      app.state.remainingSec = app.state.durationSec;

      saveApp();
    }

    if (!app.state.dailyFocusCounts) app.state.dailyFocusCounts = {};
    if (!app.state.dailyFocusCounts[app.state.todayISO]) {
      app.state.dailyFocusCounts[app.state.todayISO] = 0;
    }
  }

  // Tính streak 
  function computeStreak() {
    const map = app.state.dailyFocusCounts || {};
    let streak = 0;

    let cursor = new Date();
    while (true) {
      const key = isoDate(cursor);
      const count = Number(map[key] || 0);
      if (count > 0) {
        streak += 1;
        cursor.setDate(cursor.getDate() - 1);
      } else {
        break;
      }
    }
    return streak;
  }

  // Render toàn bộ UI từ state hiện tại
  function renderAll() {
    const remain = getRemainingSec();
    timeDisplay.textContent = formatTime(remain);

    modeLabel.textContent = MODES[app.state.mode]?.label || "POMODORO";
    setTabActive(app.state.mode);

    progressBar.style.width = `${progressPercent()}%`;

    timeDisplay.classList.toggle("pulse", app.state.isRunning);

    cycleCount.textContent = String(app.state.dailyFocusCounts?.[app.state.todayISO] || 0);
    streakCount.textContent = String(computeStreak());

    sessionsTodayEl.textContent = String(app.state.sessionsToday);
    focusMinutesTodayEl.textContent = String(app.state.focusMinutesToday);
    totalSessionsAllTimeEl.textContent = String(app.state.totalSessionsAllTime);

    autoStartBreaksEl.checked = !!app.config.autoStartBreaks;
    autoStartPomodorosEl.checked = !!app.config.autoStartPomodoros;

    renderHistory();

    setButtonsState();
    saveApp();
  }

  // Render danh sách lịch sử của hôm nay
  // dùng escapeHtml để tránh hiển thị sai nếu có ký tự đặc biệt
  function renderHistory() {
    const items = app.state.historyToday || [];
    historyList.innerHTML = "";

    if (items.length === 0) {
      const li = document.createElement("li");
      li.className = "history-item";
      li.innerHTML = `<span style="color: rgba(255,255,255,0.62);">Chưa có phiên nào hôm nay.</span>`;
      historyList.appendChild(li);
      return;
    }

    for (const it of items.slice().reverse()) {
      const li = document.createElement("li");
      li.className = "history-item";
      const badgeClass = MODES[it.mode]?.badge || "focus";
      li.innerHTML = `
        <div style="display:flex; align-items:center; gap:10px;">
          <span class="badge ${badgeClass}">${escapeHtml(it.modeLabel)}</span>
          <span>${escapeHtml(it.text)}</span>
        </div>
        <span style="color: rgba(255,255,255,0.62); font-family: var(--mono); font-size: 12px;">
          ${escapeHtml(it.time)}
        </span>
      `;
      historyList.appendChild(li);
    }
  }

  // Đưa config hiện tại lên UI input
  function syncConfigToUI() {
    focusInput.value = String(app.config.focusMin);
    shortInput.value = String(app.config.shortMin);
    longInput.value = String(app.config.longMin);
    longEveryInput.value = String(app.config.longEvery);
    soundEnabledEl.checked = !!app.config.soundEnabled;

    autoStartBreaksEl.checked = !!app.config.autoStartBreaks;
    autoStartPomodorosEl.checked = !!app.config.autoStartPomodoros;
  }

  // Bắt đầu chạy timer
  // endTimeMs được set theo thời điểm hiện tại để chống lệch
  function start() {
    ensureTodayRollOver();
    if (app.state.isRunning) return;

    app.state.isRunning = true;
    const remain = getRemainingSec();
    app.state.endTimeMs = Date.now() + remain * 1000;

    startTick();

    showToast("Đang chạy…", "primary");
    renderAll();
  }

  // Tạm dừng timer
  function pause() {
    if (!app.state.isRunning) return;

    const remain = getRemainingSec();
    stopTick();

    app.state.isRunning = false;
    app.state.endTimeMs = null;
    setRemainingSec(remain);

    showToast("Đã tạm dừng.", "info");
    renderAll();
  }

  // Reset phiên hiện tại về thời lượng mặc định theo mode
  function resetTimer() {
    stopTick();
    app.state.isRunning = false;
    app.state.endTimeMs = null;

    app.state.durationSec = durationForMode(app.state.mode);
    setRemainingSec(app.state.durationSec);

    showToast("Đã đặt lại.", "info");
    renderAll();
  }

  // Chuyển mode khi bấm tab
  function switchMode(mode, { reset = true } = {}) {
    const valid = Object.keys(MODES).includes(mode);
    if (!valid) return;

    stopTick();
    app.state.isRunning = false;
    app.state.endTimeMs = null;

    app.state.mode = mode;
    app.state.durationSec = durationForMode(mode);

    if (reset) setRemainingSec(app.state.durationSec);

    showToast(`Chế độ: ${MODES[mode].label}`, "info");
    renderAll();
  }

  // Bỏ qua phiên hiện tại
  function skipSession() {
    const cur = app.state.mode;

    stopTick();
    app.state.isRunning = false;
    app.state.endTimeMs = null;

    if (cur === "focus") {
      const nextBreak = getNextBreakMode();
      app.state.mode = nextBreak;
      app.state.durationSec = durationForMode(nextBreak);
      setRemainingSec(app.state.durationSec);
      showToast("Đã bỏ qua phiên tập trung.", "info");
    } else {
      app.state.mode = "focus";
      app.state.durationSec = durationForMode("focus");
      setRemainingSec(app.state.durationSec);
      showToast("Đã bỏ qua phiên nghỉ.", "info");
    }

    renderAll();
  }

  // Xác định sau khi xong focus sẽ nghỉ ngắn hay nghỉ dài
  function getNextBreakMode() {
    const today = app.state.todayISO;
    const doneFocus = Number(app.state.dailyFocusCounts?.[today] || 0);
    const longEvery = Math.max(2, Number(app.config.longEvery || 4));

    const nextCount = doneFocus + 1;
    return (nextCount % longEvery === 0) ? "long" : "short";
  }

  // Bắt interval cập nhật UI
  function startTick() {
    stopTick();
    tickInterval = setInterval(() => {
      ensureTodayRollOver();
      const remain = getRemainingSec();

      timeDisplay.textContent = formatTime(remain);
      progressBar.style.width = `${progressPercent()}%`;

      if (remain <= 0) {
        onTimeUp();
      }
    }, 250);
  }

  // Dừng interval
  function stopTick() {
    if (tickInterval) {
      clearInterval(tickInterval);
      tickInterval = null;
    }
    timeDisplay.classList.remove("pulse");
  }

  // Khi hết giờ
  async function onTimeUp() {
    stopTick();
    app.state.isRunning = false;

    const finishedMode = app.state.mode;

    app.state.endTimeMs = null;
    setRemainingSec(0);

    if (app.config.soundEnabled) {
      try {
        await alarmSound.play();
      } catch {
        
      }
    }

    recordSession(finishedMode);

    let nextMode = "focus";
    if (finishedMode === "focus") {
      nextMode = getNextBreakMode();
    } else {
      nextMode = "focus";
    }

    app.state.mode = nextMode;
    app.state.durationSec = durationForMode(nextMode);
    setRemainingSec(app.state.durationSec);

    showToast("Hết giờ! Đã chuyển phiên tiếp theo.", "primary");

    renderAll();

    const shouldAuto =
      (nextMode !== "focus" && app.config.autoStartBreaks) ||
      (nextMode === "focus" && app.config.autoStartPomodoros);

    if (shouldAuto) {
      setTimeout(() => start(), 600);
    }
  }

  // Ghi lịch sử phiên và cập nhật thống kê

  function recordSession(mode) {
    const now = new Date();
    const hh = String(now.getHours()).padStart(2, "0");
    const mm = String(now.getMinutes()).padStart(2, "0");
    const time = `${hh}:${mm}`;

    const modeLabelText = MODES[mode]?.label || mode.toUpperCase();
    const durationMin = Math.round(
      mode === "focus"
        ? app.config.focusMin
        : (mode === "short" ? app.config.shortMin : app.config.longMin)
    );

    app.state.historyToday = app.state.historyToday || [];
    app.state.historyToday.push({
      mode,
      modeLabel: modeLabelText,
      time,
      text: `${durationMin} phút`,
    });

    if (mode === "focus") {
      ensureTodayRollOver();

      app.state.sessionsToday += 1;
      app.state.focusMinutesToday += Number(app.config.focusMin);

      app.state.totalSessionsAllTime += 1;

      const d = app.state.todayISO;
      if (!app.state.dailyFocusCounts) app.state.dailyFocusCounts = {};
      app.state.dailyFocusCounts[d] = Number(app.state.dailyFocusCounts[d] || 0) + 1;
    }
  }

  // Mở modal cài đặt
  function openSettings() {
    syncConfigToUI();
    settingsBackdrop.classList.remove("is-hidden");
    settingsModal.classList.remove("is-hidden");
  }

  // Đóng modal cài đặt
  function closeSettings() {
    settingsBackdrop.classList.add("is-hidden");
    settingsModal.classList.add("is-hidden");
  }

  // Lưu cài đặt từ modal
  function saveSettings() {
    const newFocus = clampInt(focusInput.value, 1, 180, app.config.focusMin);
    const newShort = clampInt(shortInput.value, 1, 60, app.config.shortMin);
    const newLong = clampInt(longInput.value, 1, 120, app.config.longMin);
    const newLongEvery = clampInt(longEveryInput.value, 2, 12, app.config.longEvery);

    app.config.focusMin = newFocus;
    app.config.shortMin = newShort;
    app.config.longMin = newLong;
    app.config.longEvery = newLongEvery;
    app.config.soundEnabled = !!soundEnabledEl.checked;

    app.config.autoStartBreaks = !!autoStartBreaksEl.checked;
    app.config.autoStartPomodoros = !!autoStartPomodorosEl.checked;

    if (!app.state.isRunning) {
      app.state.durationSec = durationForMode(app.state.mode);
      setRemainingSec(app.state.durationSec);
    }

    showToast("Đã lưu cài đặt.", "primary");
    closeSettings();
    renderAll();
  }

  // Reset config về mặc định
  function resetDefaults() {
    app.config = structuredClone(DEFAULTS.config);

    syncConfigToUI();

    if (!app.state.isRunning) {
      app.state.mode = "focus";
      app.state.durationSec = durationForMode("focus");
      setRemainingSec(app.state.durationSec);
    }

    showToast("Đã về mặc định.", "info");
    renderAll();
  }

  // Gắn sự kiện cho nút, tab, toggle, modal, phím tắt
  function bindEvents() {
    startBtn.addEventListener("click", start);
    pauseBtn.addEventListener("click", pause);
    resetBtn.addEventListener("click", resetTimer);
    skipBtn.addEventListener("click", skipSession);

    tabs.forEach(t => {
      t.addEventListener("click", () => {
        const mode = t.dataset.mode;
        switchMode(mode, { reset: true });
      });
    });

    autoStartBreaksEl.addEventListener("change", () => {
      app.config.autoStartBreaks = !!autoStartBreaksEl.checked;
      renderAll();
    });

    autoStartPomodorosEl.addEventListener("change", () => {
      app.config.autoStartPomodoros = !!autoStartPomodorosEl.checked;
      renderAll();
    });

    openSettingsBtn.addEventListener("click", openSettings);
    closeSettingsBtn.addEventListener("click", closeSettings);
    settingsBackdrop.addEventListener("click", closeSettings);

    saveSettingsBtn.addEventListener("click", saveSettings);
    resetDefaultsBtn.addEventListener("click", resetDefaults);

    // Xóa lịch sử hôm nay
    clearHistoryBtn.addEventListener("click", () => {
      ensureTodayRollOver();
      app.state.historyToday = [];
      app.state.sessionsToday = 0;
      app.state.focusMinutesToday = 0;
      app.state.totalSessionsAllTime = 0;

      if (!app.state.dailyFocusCounts) app.state.dailyFocusCounts = {};
      app.state.dailyFocusCounts[app.state.todayISO] = 0;

      showToast("Đã xóa lịch sử hôm nay.", "danger");
      renderAll();
    });

    // Phím tắt
    document.addEventListener("keydown", (e) => {
      const isModalOpen = !settingsModal.classList.contains("is-hidden");
      if (isModalOpen && e.key === "Escape") closeSettings();

      const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : "";
      const typing = tag === "input" || tag === "textarea";

      if (!typing && e.code === "Space") {
        e.preventDefault();
        if (app.state.isRunning) pause();
        else start();
      }
    });

    // Khi đổi tab trình duyệt, render lại để đồng hồ cập nhật đúng
    document.addEventListener("visibilitychange", () => {
      renderAll();
    });
  }
})();
