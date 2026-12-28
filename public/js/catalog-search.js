(() => {
  const searchInput = document.querySelector("[data-catalog-search]");
  const cards = [...document.querySelectorAll("[data-catalog-entry]")];
  if (!(searchInput instanceof HTMLInputElement) || !cards.length) return;

  const count = document.querySelector(".seo-catalog-count");
  const emptyState = document.querySelector(".seo-catalog-empty");
  const params = new URLSearchParams(window.location.search);
  searchInput.value = params.get("q") || "";

  function filterCatalog() {
    const query = searchInput.value.trim().toLocaleLowerCase();
    let visibleCount = 0;
    for (const card of cards) {
      const matches = !query || card.textContent.toLocaleLowerCase().includes(query);
      card.hidden = !matches;
      if (matches) visibleCount += 1;
    }
    if (count) count.textContent = `${visibleCount} of ${cards.length} records`;
    if (emptyState) emptyState.hidden = visibleCount !== 0;
  }

  searchInput.addEventListener("input", filterCatalog);
  filterCatalog();
})();
