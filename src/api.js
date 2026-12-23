(() => {
  const hasTauri = Boolean(window.__TAURI__ && window.__TAURI__.core);

  window.CatalogAPI = {
    async getMovies() {
      if (hasTauri) {
        return await window.__TAURI__.core.invoke("get_movies");
      }
      const res = await fetch("data/movies.json");
      return await res.json();
    },

    async syncMovies() {
      if (hasTauri) {
        return await window.__TAURI__.core.invoke("sync_movies");
      }
      return 0;
    },
  };
})();