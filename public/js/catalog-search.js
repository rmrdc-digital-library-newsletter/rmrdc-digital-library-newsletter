(() => {
  const searchInput = document.querySelector("[data-catalog-search]");
  const cards = [...document.querySelectorAll("[data-catalog-entry]")];
  if (!(searchInput instanceof HTMLInputElement) || !cards.length) return;

  const count = document.querySelector(".seo-catalog-count");
  const emptyState = document.querySelector(".seo-catalog-empty");
  const pagination = document.querySelector(".seo-catalog-pagination");
  const pageStatus = document.querySelector("#catalogPageStatus");
  const previousButton = document.querySelector("#catalogPrevious");
  const nextButton = document.querySelector("#catalogNext");
  const pageSize = 6;
  const params = new URLSearchParams(window.location.search);
  searchInput.value = params.get("q") || "";
  let currentPage = 0;

  function renderCatalog() {
    const query = searchInput.value.trim().toLocaleLowerCase();
    const matches = cards.filter(card => !query || card.textContent.toLocaleLowerCase().includes(query));
    const pageCount = Math.ceil(matches.length / pageSize);
    currentPage = Math.min(currentPage, Math.max(pageCount - 1, 0));
    const firstItem = currentPage * pageSize;
    const lastItem = Math.min(firstItem + pageSize, matches.length);
    const pageCards = new Set(matches.slice(firstItem, lastItem));

    for (const card of cards) card.hidden = !pageCards.has(card);
    if (count) count.textContent = `${pageCards.size} of ${matches.length} patents`;
    if (emptyState) emptyState.hidden = matches.length > 0;
    if (pagination) pagination.hidden = pageCount <= 1;
    if (pageStatus) {
      pageStatus.textContent = matches.length
        ? `Page ${currentPage + 1} of ${pageCount} · Showing ${firstItem + 1}–${lastItem} of ${matches.length} patents`
        : "No patents to show";
    }
    if (previousButton) previousButton.disabled = currentPage === 0;
    if (nextButton) nextButton.disabled = currentPage >= pageCount - 1;
  }

  searchInput.addEventListener("input", () => {
    currentPage = 0;
    renderCatalog();
  });
  previousButton?.addEventListener("click", () => {
    if (currentPage > 0) currentPage -= 1;
    renderCatalog();
  });
  nextButton?.addEventListener("click", () => {
    currentPage += 1;
    renderCatalog();
  });
  renderCatalog();
})();
