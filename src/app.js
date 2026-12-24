const gridEl = document.getElementById("grid");
const statusEl = document.getElementById("status");
const syncBtn = document.getElementById("sync-btn");
const searchInput = document.getElementById("search-input");
const filtersEl = document.getElementById("channel-filters");
const modal = document.getElementById("player-modal");
const playerTitle = document.getElementById("player-title");
const playerFrame = document.getElementById("player-frame");
const closeBtn = document.getElementById("close-btn");

const PROGRESS_KEY = "watch_progress_v1";
let ytPlayer = null;
let progressTimer = null;
let currentVideoId = null;

function loadAllProgress() {
  try {
    return JSON.parse(localStorage.getItem(PROGRESS_KEY) || "{}");
  } catch {
    return {};
  }
}

function getProgress(videoId) {
  const all = loadAllProgress();
  return all[videoId] || null;
}

function saveProgress(videoId, currentTime, duration) {
  if (!videoId || !duration || duration <= 0) return;
  const all = loadAllProgress();
  const ratio = currentTime / duration;

  // Если посмотрел меньше 15 секунд — не запоминаем
  if (currentTime < 15) return;

  // Если фильм досмотрен почти до конца (95%+) — сбрасываем прогресс
  if (ratio >= 0.95) {
    delete all[videoId];
  } else {
    all[videoId] = {
      time: Math.floor(currentTime),
      duration: Math.floor(duration),
      updatedAt: Date.now(),
    };
  }

  localStorage.setItem(PROGRESS_KEY, JSON.stringify(all));
}

function formatTime(sec) {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${pad(m)}:${pad(r)}` : `${m}:${pad(r)}`;
}

function captureCurrentProgress() {
  if (!ytPlayer || !currentVideoId) return;
  if (typeof ytPlayer.getCurrentTime !== "function") return;
  const t = ytPlayer.getCurrentTime();
  const d = ytPlayer.getDuration();
  saveProgress(currentVideoId, t, d);
}


let allMovies = [];
let activeChannel = "all";

function setStatus(text) {
  statusEl.textContent = text;
}

function openPlayer(movie) {
  playerTitle.textContent = movie.title;
  modal.classList.remove("hidden");
  currentVideoId = movie.video_id;

  const saved = getProgress(movie.video_id);
  const startSec = saved ? saved.time : 0;

  const container = document.getElementById("player-container");
  container.innerHTML = '<div id="yt-player-mount"></div>';

  const create = () => {
    ytPlayer = new YT.Player("yt-player-mount", {
      width: "100%",
      height: "100%",
      host: "https://www.youtube-nocookie.com",
      videoId: movie.video_id,
      playerVars: {
        autoplay: 1,
        start: startSec,
        rel: 0,
        modestbranding: 1,
      },
      events: {
        onStateChange: (e) => {
          // 2 = PAUSED, 0 = ENDED
          if (e.data === 2 || e.data === 0) {
            captureCurrentProgress();
          }
        },
      },
    });
  };

  if (window.YT && window.YT.Player) {
    create();
  } else {
    window.onYouTubeIframeAPIReady = create;
  }

  clearInterval(progressTimer);
  progressTimer = setInterval(captureCurrentProgress, 5000);

  setTimeout(() => {
    closeBtn.focus();
  }, 50);
}

function closePlayer() {
  clearInterval(progressTimer);
  progressTimer = null;
  captureCurrentProgress();

  if (ytPlayer && typeof ytPlayer.destroy === "function") {
    ytPlayer.destroy();
    ytPlayer = null;
  }
  currentVideoId = null;

  modal.classList.add("hidden");
  applyFilters(); // Перерисуем карточки, чтобы обновилась полоска прогресса
  if (window.CatalogNav) window.CatalogNav.restoreFocus();
}

function renderChannelFilters() {
  const channels = [];
  allMovies.forEach((m) => {
    if (m.channel_name && !channels.includes(m.channel_name)) {
      channels.push(m.channel_name);
    }
  });

  filtersEl.innerHTML = "";

  const makeBtn = (label, value) => {
    const btn = document.createElement("button");
    btn.className = "filter-btn" + (activeChannel === value ? " active" : "");
    btn.textContent = label;
    btn.addEventListener("click", () => {
      activeChannel = value;
      renderChannelFilters();
      applyFilters();
    });
    return btn;
  };

  filtersEl.appendChild(makeBtn(`Все (${allMovies.length})`, "all"));
  channels.forEach((ch) => {
    const count = allMovies.filter((m) => m.channel_name === ch).length;
    filtersEl.appendChild(makeBtn(`${ch} (${count})`, ch));
  });
}

function applyFilters() {
  const query = searchInput.value.trim().toLowerCase();

  const filtered = allMovies.filter((movie) => {
    const matchChannel =
      activeChannel === "all" || movie.channel_name === activeChannel;
    if (!matchChannel) return false;

    if (!query) return true;
    const titleMatch = movie.title.toLowerCase().includes(query);
    const yearMatch = movie.year && String(movie.year).includes(query);
    return titleMatch || yearMatch;
  });

  renderMovies(filtered);
}

function renderMovies(movies) {
  gridEl.innerHTML = "";
  if (allMovies.length === 0) {
    setStatus("Каталог пуст. Нажми «Обновить каталог», чтобы загрузить фильмы.");
    return;
  }

  if (movies.length === 0) {
    setStatus("По твоему запросу ничего не найдено.");
    return;
  }

  setStatus(`Показано фильмов: ${movies.length} из ${allMovies.length}`);

  movies.forEach((movie) => {
    const card = document.createElement("div");
    card.className = "card";
    card.tabIndex = 0;

    const metaParts = [movie.channel_name];
    if (movie.year) metaParts.push(movie.year);
    if (movie.duration_min) metaParts.push(`${movie.duration_min} мин`);

    const progress = getProgress(movie.video_id);
    let progressHtml = "";
    let resumeHtml = "";
    if (progress && progress.duration > 0) {
      const pct = Math.min(100, (progress.time / progress.duration) * 100);
      progressHtml = `
        <div class="progress-track">
          <div class="progress-fill" style="width: ${pct.toFixed(1)}%"></div>
        </div>
      `;
      resumeHtml = `<div class="card-resume">Продолжить с ${formatTime(progress.time)}</div>`;
    }

    card.innerHTML = `
      <div class="card-poster">
        <img src="${movie.poster_url}" alt="${movie.title}" loading="lazy" />
        ${progressHtml}
      </div>
      <div class="card-info">
        <div class="card-title">${movie.title}</div>
        <div class="card-meta">${metaParts.join(" • ")}</div>
        ${resumeHtml}
      </div>
    `;

    card.addEventListener("click", () => {
      if (window.CatalogNav) window.CatalogNav.rememberCard(card);
      openPlayer(movie);
    });
    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        if (window.CatalogNav) window.CatalogNav.rememberCard(card);
        openPlayer(movie);
      }
    });

    gridEl.appendChild(card);
  });
}

async function loadCatalog() {
  try {
    allMovies = await window.CatalogAPI.getMovies();
    renderChannelFilters();
    applyFilters();
  } catch (err) {
    setStatus(`Ошибка загрузки: ${err}`);
  }
}

searchInput.addEventListener("input", applyFilters);

syncBtn.addEventListener("click", async () => {
  syncBtn.disabled = true;
  setStatus("Синхронизация с YouTube (через yt-dlp)...");
  try {
    const count = await window.CatalogAPI.syncMovies();
    activeChannel = "all";
    setStatus(`Готово! Загружено фильмов: ${count}`);
    await loadCatalog();
  } catch (err) {
    setStatus(`Ошибка синхронизации: ${err}`);
  } finally {
    syncBtn.disabled = false;
  }
});

closeBtn.addEventListener("click", closePlayer);

document.addEventListener("fullscreenchange", () => {
  if (!document.fullscreenElement && !modal.classList.contains("hidden")) {
    setTimeout(() => closeBtn.focus(), 50);
  }
});

document.addEventListener("webkitfullscreenchange", () => {
  if (!document.webkitFullscreenElement && !modal.classList.contains("hidden")) {
    setTimeout(() => closeBtn.focus(), 50);
  }
});

document.addEventListener("keydown", (e) => {
  if (
    (e.key === "Escape" || e.key === "Backspace" || e.keyCode === 461) &&
    !modal.classList.contains("hidden")
  ) {
    // Не закрываем плеер по Backspace, если пользователь печатает в поиске
    if (document.activeElement === searchInput && e.key === "Backspace") return;
    e.preventDefault();
    closePlayer();
  }
});

loadCatalog();

