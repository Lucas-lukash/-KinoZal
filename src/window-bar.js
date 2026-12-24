(function initWindowTopbar() {
  // Работает только внутри Tauri — на webOS/в браузере плашка вообще не появится
  if (!window.__TAURI__ || !window.__TAURI__.window) return;

  const topbar = document.getElementById("window-topbar");
  if (!topbar) return;
  topbar.classList.remove("hidden");

  const appWindow = window.__TAURI__.window.getCurrentWindow();
  let hideTimer = null;

  function showBar() {
    clearTimeout(hideTimer);
    topbar.classList.add("visible");
  }

  function scheduleHide(delay = 250) {
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      topbar.classList.remove("visible");
    }, delay);
  }

  document.addEventListener("mousemove", (e) => {
    if (e.clientY <= 10) {
      showBar();
    } else if (e.clientY > 56 && !topbar.matches(":hover")) {
      scheduleHide();
    }
  });

  topbar.addEventListener("mouseenter", showBar);
  topbar.addEventListener("mouseleave", () => scheduleHide(200));

  document.getElementById("win-minimize").addEventListener("click", () => {
    appWindow.minimize();
  });

  document.getElementById("win-fullscreen").addEventListener("click", async () => {
    const isFull = await appWindow.isFullscreen();
    await appWindow.setFullscreen(!isFull);
  });

  document.getElementById("win-close").addEventListener("click", () => {
    appWindow.close();
  });

  // F11 — быстрое переключение полного экрана с клавиатуры
  document.addEventListener("keydown", async (e) => {
    if (e.key === "F11") {
      e.preventDefault();
      const isFull = await appWindow.isFullscreen();
      await appWindow.setFullscreen(!isFull);
    }
  });
})();