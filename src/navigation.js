(() => {
  let lastFocusedCard = null;

  function getCards() {
    return Array.from(document.querySelectorAll("#grid .card"));
  }

  function getColumnsCount(cards) {
    if (cards.length < 2) return 1;
    const firstTop = cards[0].getBoundingClientRect().top;
    const count = cards.findIndex(
      (card) => Math.abs(card.getBoundingClientRect().top - firstTop) > 10
    );
    return count === -1 ? cards.length : count;
  }

  function focusElement(el) {
    if (!el) return;
    el.focus({ preventScroll: false });
    el.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }

  document.addEventListener("keydown", (e) => {
    const modal = document.getElementById("player-modal");
    // Если открыт плеер — навигацией по сетке не мешаем
    if (modal && !modal.classList.contains("hidden")) return;

    const active = document.activeElement;

    // Открытие фильма по Enter на выбранной карточке
    if (e.key === "Enter" && active && active.classList.contains("card")) {
      e.preventDefault();
      lastFocusedCard = active;
      active.click();
      return;
    }

    const arrowKeys = ["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp"];
    if (!arrowKeys.includes(e.key)) return;

    const cards = getCards();
    if (cards.length === 0) return;

    const syncBtn = document.getElementById("sync-btn");
    const index = cards.indexOf(active);

    // Если фокус ещё не на карточках — прыгаем на первую
    if (index === -1) {
      if (e.key === "ArrowDown" || e.key === "ArrowRight") {
        e.preventDefault();
        focusElement(cards[0]);
      }
      return;
    }

    e.preventDefault();
    const cols = getColumnsCount(cards);
    let nextIndex = index;

    if (e.key === "ArrowRight") {
      nextIndex = Math.min(cards.length - 1, index + 1);
    } else if (e.key === "ArrowLeft") {
      nextIndex = Math.max(0, index - 1);
    } else if (e.key === "ArrowDown") {
      nextIndex = Math.min(cards.length - 1, index + cols);
    } else if (e.key === "ArrowUp") {
      if (index - cols < 0) {
        focusElement(syncBtn);
        return;
      }
      nextIndex = index - cols;
    }

    lastFocusedCard = cards[nextIndex];
    focusElement(lastFocusedCard);
  });

  window.CatalogNav = {
    rememberCard(card) {
      lastFocusedCard = card;
    },
    restoreFocus() {
      if (lastFocusedCard && document.body.contains(lastFocusedCard)) {
        focusElement(lastFocusedCard);
      } else {
        const first = getCards()[0];
        if (first) focusElement(first);
      }
    },
  };
})();