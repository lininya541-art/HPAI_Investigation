(() => {
  "use strict";

  const STORAGE_SUBS = "hpai_manual_subtitles_on";
  const STORAGE_SPEED = "hpai_manual_playback_speed";

  let manualData = null;
  let currentPlatform = "app";
  let currentItem = null;
  let subtitlesOn = localStorage.getItem(STORAGE_SUBS) !== "false";
  let playbackSpeed = parseFloat(localStorage.getItem(STORAGE_SPEED) || "1") || 1;
  let searchQuery = "";
  let isNativeFullscreen = false;

  // DOM references
  const tabApp = document.getElementById("tabApp");
  const tabWeb = document.getElementById("tabWeb");
  const countApp = document.getElementById("countApp");
  const countWeb = document.getElementById("countWeb");
  const sidebar = document.getElementById("sidebar");
  const drawerBackdrop = document.getElementById("drawerBackdrop");
  const mobileMenuBtn = document.getElementById("mobileMenuBtn");
  const closeDrawerBtn = document.getElementById("closeDrawerBtn");
  const sidebarPlatformName = document.getElementById("sidebarPlatformName");
  const sidebarPlatformDesc = document.getElementById("sidebarPlatformDesc");
  const searchInput = document.getElementById("searchInput");
  const clearSearchBtn = document.getElementById("clearSearchBtn");
  const chapterNav = document.getElementById("chapterNav");
  const mobileTopicSelect = document.getElementById("mobileTopicSelect");

  const bcPlatform = document.getElementById("bcPlatform");
  const bcChapter = document.getElementById("bcChapter");
  const topicTitle = document.getElementById("topicTitle");
  const topicMeta = document.getElementById("topicMeta");

  const videoPlayer = document.getElementById("videoPlayer");
  const subtitleBar = document.getElementById("subtitleBar");
  const subtitleText = document.getElementById("subtitleText");
  const toggleSubtitleBtn = document.getElementById("toggleSubtitleBtn");
  const toggleSubtitleLabel = document.getElementById("toggleSubtitleLabel");
  const speedPills = document.getElementById("speedPills");
  const downloadVideoBtn = document.getElementById("downloadVideoBtn");
  const downloadVideoLabel = document.getElementById("downloadVideoLabel");
  const downloadVttBtn = document.getElementById("downloadVttBtn");

  const topicPurpose = document.getElementById("topicPurpose");
  const topicSteps = document.getElementById("topicSteps");
  const topicTip = document.getElementById("topicTip");
  const cueList = document.getElementById("cueList");

  const prevBtn = document.getElementById("prevBtn");
  const nextBtn = document.getElementById("nextBtn");
  const prevTitle = document.getElementById("prevTitle");
  const nextTitle = document.getElementById("nextTitle");
  const ipNotice = document.getElementById("ipNotice");

  function fmtTime(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  }

  function openDrawer() {
    sidebar.classList.add("open");
    drawerBackdrop.hidden = false;
    mobileMenuBtn.setAttribute("aria-expanded", "true");
    document.body.style.overflow = "hidden";
  }

  function closeDrawer() {
    sidebar.classList.remove("open");
    drawerBackdrop.hidden = true;
    mobileMenuBtn.setAttribute("aria-expanded", "false");
    document.body.style.overflow = "";
  }

  function syncNativeTrackMode() {
    if (!videoPlayer.textTracks) return;
    for (let i = 0; i < videoPlayer.textTracks.length; i++) {
      // Outside native fullscreen, our crisp dedicated subtitle bar renders captions without obscuring video UI.
      // Inside native fullscreen (including iOS Safari), native WebVTT track takes over cleanly if subtitlesOn is true.
      videoPlayer.textTracks[i].mode = (isNativeFullscreen && subtitlesOn) ? "showing" : "hidden";
    }
  }

  function updateSubtitleToggleUI() {
    toggleSubtitleBtn.classList.toggle("active", subtitlesOn);
    toggleSubtitleBtn.setAttribute("aria-pressed", String(subtitlesOn));
    toggleSubtitleLabel.textContent = subtitlesOn ? "字幕：開啟" : "字幕：關閉";
    subtitleBar.classList.toggle("is-hidden", !subtitlesOn);
    syncNativeTrackMode();
  }

  function updateSpeedUI() {
    const pills = speedPills.querySelectorAll(".speed-pill");
    pills.forEach((btn) => {
      const val = parseFloat(btn.dataset.speed);
      btn.classList.toggle("active", Math.abs(val - playbackSpeed) < 0.01);
    });
    videoPlayer.playbackRate = playbackSpeed;
  }

  function updateActiveCue(timeSec) {
    if (!currentItem || !currentItem.cues || currentItem.cues.length === 0) return;

    const cues = currentItem.cues;
    let activeIdx = -1;
    for (let i = 0; i < cues.length; i++) {
      if (timeSec >= cues[i].start && (timeSec < cues[i].end || i === cues.length - 1)) {
        activeIdx = i;
        break;
      }
    }

    if (videoPlayer.currentTime === 0 && videoPlayer.paused) {
      subtitleText.textContent = cues[0].text;
      subtitleText.classList.remove("is-idle");
      activeIdx = 0;
    } else if (activeIdx >= 0) {
      subtitleText.textContent = cues[activeIdx].text;
      subtitleText.classList.remove("is-idle");
    } else {
      subtitleText.textContent = "";
      subtitleText.classList.add("is-idle");
    }

    const cueButtons = cueList.querySelectorAll(".cue-btn");
    cueButtons.forEach((btn, idx) => {
      btn.classList.toggle("active", idx === activeIdx);
    });
  }

  function getPlatformObj(platformId) {
    return manualData.platforms[platformId];
  }

  function findItemById(itemId) {
    for (const pid of ["app", "web"]) {
      const found = manualData.platforms[pid].items.find((x) => x.id === itemId);
      if (found) return { platform: pid, item: found };
    }
    return null;
  }

  function renderSidebar() {
    const plat = getPlatformObj(currentPlatform);
    sidebarPlatformName.textContent = `${plat.name}（${plat.version}）`;
    sidebarPlatformDesc.textContent = plat.description;

    tabApp.classList.toggle("active", currentPlatform === "app");
    tabApp.setAttribute("aria-selected", String(currentPlatform === "app"));
    tabWeb.classList.toggle("active", currentPlatform === "web");
    tabWeb.setAttribute("aria-selected", String(currentPlatform === "web"));

    const q = searchQuery.trim().toLowerCase();
    clearSearchBtn.hidden = q.length === 0;

    chapterNav.innerHTML = "";
    let matchCount = 0;

    plat.chapters.forEach((ch) => {
      const chItems = plat.items.filter((it) => {
        if (it.chapterId !== ch.id) return false;
        if (!q) return true;
        const hay = [
          it.title,
          it.purpose,
          it.tip,
          it.chapterNum,
          it.chapterTitle,
          ...it.steps,
          ...it.cues.map((c) => c.text),
        ]
          .join(" ")
          .toLowerCase();
        return hay.includes(q);
      });

      if (chItems.length === 0) return;
      matchCount += chItems.length;

      const group = document.createElement("div");
      group.className = "chapter-group";

      const heading = document.createElement("div");
      heading.className = "chapter-heading";
      heading.innerHTML = `<span class="chapter-num-tag">${ch.num}</span><span>${ch.title}</span>`;
      group.appendChild(heading);

      const ul = document.createElement("ul");
      ul.className = "nav-item-list";

      chItems.forEach((it) => {
        const li = document.createElement("li");
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "nav-item-btn" + (currentItem && currentItem.id === it.id ? " active" : "");
        btn.dataset.id = it.id;
        btn.innerHTML = `
          <span class="nav-item-num">${String(it.num).padStart(2, "0")}</span>
          <span class="nav-item-text">${it.title}</span>
          <span class="nav-item-dur">${Math.round(it.duration)}s</span>
        `;
        btn.addEventListener("click", () => {
          selectItem(it.id, true);
          closeDrawer();
        });
        li.appendChild(btn);
        ul.appendChild(li);
      });

      group.appendChild(ul);
      chapterNav.appendChild(group);
    });

    if (matchCount === 0) {
      const empty = document.createElement("div");
      empty.className = "search-empty";
      empty.textContent = `找不到符合「${searchQuery}」的教學項目`;
      chapterNav.appendChild(empty);
    }

    // Sync mobile quick-jump dropdown
    mobileTopicSelect.innerHTML = "";
    plat.chapters.forEach((ch) => {
      const optgroup = document.createElement("optgroup");
      optgroup.label = `${ch.num}：${ch.title}`;
      plat.items
        .filter((it) => it.chapterId === ch.id)
        .forEach((it) => {
          const opt = document.createElement("option");
          opt.value = it.id;
          opt.textContent = `${String(it.num).padStart(2, "0")}. ${it.title}（${Math.round(it.duration)}秒）`;
          if (currentItem && currentItem.id === it.id) opt.selected = true;
          optgroup.appendChild(opt);
        });
      mobileTopicSelect.appendChild(optgroup);
    });
  }

  function renderCurrentItem() {
    const plat = getPlatformObj(currentPlatform);
    const it = currentItem;
    if (!it) return;

    // Header breadcrumb & title
    bcPlatform.textContent = plat.name;
    bcChapter.textContent = `${it.chapterNum}：${it.chapterTitle}`;
    topicTitle.textContent = `${String(it.num).padStart(2, "0")}. ${it.title}`;
    topicMeta.textContent = `片長 ${it.duration} 秒 ｜ 檔案大小 ${it.sizeMb} MB`;
    document.title = `${it.title}｜HPAI Investigation 操作手冊`;

    // Video & WebVTT track
    videoPlayer.pause();
    while (videoPlayer.firstChild) {
      videoPlayer.removeChild(videoPlayer.firstChild);
    }
    videoPlayer.poster = it.poster;
    videoPlayer.src = it.video;

    const track = document.createElement("track");
    track.kind = "subtitles";
    track.label = "繁體中文";
    track.srclang = "zh-Hant";
    track.src = it.subtitle;
    track.default = true;
    videoPlayer.appendChild(track);
    videoPlayer.load();
    videoPlayer.playbackRate = playbackSpeed;

    // Ensure native track stays hidden outside fullscreen so it doesn't double-render
    requestAnimationFrame(() => syncNativeTrackMode());

    // Download buttons
    downloadVideoBtn.href = it.video;
    downloadVideoBtn.setAttribute("download", it.downloadName);
    downloadVideoLabel.textContent = `下載影片 (${it.sizeMb} MB)`;

    downloadVttBtn.href = it.subtitle;
    downloadVttBtn.setAttribute("download", it.downloadName.replace(/\.mp4$/i, ".vtt"));

    // Purpose, Steps, Tip
    topicPurpose.textContent = it.purpose;
    topicSteps.innerHTML = "";
    it.steps.forEach((st, idx) => {
      const li = document.createElement("li");
      li.innerHTML = `<span class="step-num">${idx + 1}</span><span>${st}</span>`;
      topicSteps.appendChild(li);
    });
    topicTip.textContent = it.tip;

    // Interactive Cue Timeline
    cueList.innerHTML = "";
    it.cues.forEach((cue, idx) => {
      const li = document.createElement("li");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cue-btn" + (idx === 0 ? " active" : "");
      btn.innerHTML = `<span class="cue-time">${fmtTime(cue.start)}</span><span>${cue.text}</span>`;
      btn.addEventListener("click", () => {
        videoPlayer.currentTime = Math.max(0, cue.start + 0.02);
        videoPlayer.playbackRate = playbackSpeed;
        videoPlayer.play().catch(() => {});
        updateActiveCue(cue.start + 0.02);
      });
      li.appendChild(btn);
      cueList.appendChild(li);
    });

    updateActiveCue(0);

    // Pager (Prev / Next within current platform)
    const idx = plat.items.findIndex((x) => x.id === it.id);
    const prevIt = idx > 0 ? plat.items[idx - 1] : null;
    const nextIt = idx < plat.items.length - 1 ? plat.items[idx + 1] : null;

    prevBtn.disabled = !prevIt;
    prevTitle.textContent = prevIt ? `${String(prevIt.num).padStart(2, "0")}. ${prevIt.title}` : "已是本系統第一個功能";
    prevBtn.onclick = prevIt ? () => selectItem(prevIt.id, true) : null;

    nextBtn.disabled = !nextIt;
    nextTitle.textContent = nextIt ? `${String(nextIt.num).padStart(2, "0")}. ${nextIt.title}` : "已是本系統最後一個功能";
    nextBtn.onclick = nextIt ? () => selectItem(nextIt.id, true) : null;

    // Highlight active item in sidebar & select
    chapterNav.querySelectorAll(".nav-item-btn").forEach((btn) => {
      const active = btn.dataset.id === it.id;
      btn.classList.toggle("active", active);
      if (active) {
        btn.scrollIntoView({ block: "nearest", behavior: "smooth" });
      }
    });
    if (mobileTopicSelect.value !== it.id) {
      mobileTopicSelect.value = it.id;
    }
  }

  function selectItem(itemId, updateHash) {
    const found = findItemById(itemId);
    if (!found) return;

    const platformChanged = found.platform !== currentPlatform;
    currentPlatform = found.platform;
    currentItem = found.item;

    if (updateHash && window.location.hash !== `#${itemId}`) {
      history.pushState(null, "", `#${itemId}`);
    }

    if (platformChanged) {
      searchQuery = "";
      searchInput.value = "";
      renderSidebar();
    }
    renderCurrentItem();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function switchPlatform(platformId) {
    if (platformId === currentPlatform && currentItem) return;
    currentPlatform = platformId;
    searchQuery = "";
    searchInput.value = "";
    const first = getPlatformObj(platformId).items[0];
    currentItem = first;
    history.pushState(null, "", `#${first.id}`);
    renderSidebar();
    renderCurrentItem();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function bindEvents() {
    tabApp.addEventListener("click", () => switchPlatform("app"));
    tabWeb.addEventListener("click", () => switchPlatform("web"));

    mobileMenuBtn.addEventListener("click", openDrawer);
    closeDrawerBtn.addEventListener("click", closeDrawer);
    drawerBackdrop.addEventListener("click", closeDrawer);

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && sidebar.classList.contains("open")) {
        closeDrawer();
      }
    });

    searchInput.addEventListener("input", (e) => {
      searchQuery = e.target.value;
      renderSidebar();
    });

    clearSearchBtn.addEventListener("click", () => {
      searchQuery = "";
      searchInput.value = "";
      renderSidebar();
      searchInput.focus();
    });

    mobileTopicSelect.addEventListener("change", (e) => {
      selectItem(e.target.value, true);
    });

    toggleSubtitleBtn.addEventListener("click", () => {
      subtitlesOn = !subtitlesOn;
      localStorage.setItem(STORAGE_SUBS, String(subtitlesOn));
      updateSubtitleToggleUI();
    });

    speedPills.addEventListener("click", (e) => {
      const btn = e.target.closest(".speed-pill");
      if (!btn) return;
      playbackSpeed = parseFloat(btn.dataset.speed) || 1;
      localStorage.setItem(STORAGE_SPEED, String(playbackSpeed));
      updateSpeedUI();
    });

    videoPlayer.addEventListener("timeupdate", () => {
      updateActiveCue(videoPlayer.currentTime);
    });

    videoPlayer.addEventListener("loadedmetadata", () => {
      videoPlayer.playbackRate = playbackSpeed;
      syncNativeTrackMode();
    });

    videoPlayer.addEventListener("play", () => {
      videoPlayer.playbackRate = playbackSpeed;
    });

    // Fullscreen detection (Desktop + Android + iOS Safari)
    const onFsChange = () => {
      isNativeFullscreen = Boolean(document.fullscreenElement || document.webkitFullscreenElement);
      syncNativeTrackMode();
    };
    document.addEventListener("fullscreenchange", onFsChange);
    document.addEventListener("webkitfullscreenchange", onFsChange);
    videoPlayer.addEventListener("webkitbeginfullscreen", () => {
      isNativeFullscreen = true;
      syncNativeTrackMode();
    });
    videoPlayer.addEventListener("webkitendfullscreen", () => {
      isNativeFullscreen = false;
      syncNativeTrackMode();
    });

    window.addEventListener("hashchange", () => {
      const hashId = window.location.hash.replace(/^#/, "");
      if (hashId && (!currentItem || currentItem.id !== hashId)) {
        selectItem(hashId, false);
      }
    });
  }

  async function init() {
    try {
      const resp = await fetch("data/manual_data.json");
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      manualData = await resp.json();

      countApp.textContent = manualData.platforms.app.items.length;
      countWeb.textContent = manualData.platforms.web.items.length;
      if (manualData.ipOwner) {
        ipNotice.textContent = manualData.ipOwner;
      }

      bindEvents();
      updateSubtitleToggleUI();
      updateSpeedUI();

      const hashId = window.location.hash.replace(/^#/, "");
      const initial = hashId ? findItemById(hashId) : null;
      if (initial) {
        currentPlatform = initial.platform;
        currentItem = initial.item;
      } else {
        currentPlatform = "app";
        currentItem = manualData.platforms.app.items[0];
      }

      renderSidebar();
      renderCurrentItem();
    } catch (err) {
      topicTitle.textContent = "操作手冊資料載入失敗";
      topicPurpose.textContent = `請透過網頁伺服器或 GitHub Pages 開啟本網站（錯誤訊息：${err.message}）。`;
    }
  }

  init();
})();
