(() => {
  function prepareImage(image) {
    if (!image.hasAttribute("alt") && !image.hasAttribute("aria-hidden") &&
        image.getAttribute("role") !== "presentation") {
      const source = image.getAttribute("src") || image.getAttribute("data-src") || "";
      const filename = source.split(/[/?#]/).filter(Boolean).pop() || "";
      const description = filename.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").trim();
      image.alt = description ? `${description} image` : "RMRDC resource image";
    }

    const isEagerContent = image.getAttribute("fetchpriority") === "high" ||
      image.getAttribute("loading") === "eager" ||
      image.matches(".hero-image, .hero img") ||
      Boolean(image.closest(".hero, .pilot-update-feature"));
    if (!image.hasAttribute("loading") && !isEagerContent) image.loading = "lazy";
  }

  function prepareImages(root) {
    if (root instanceof HTMLImageElement) prepareImage(root);
    root.querySelectorAll?.("img").forEach(prepareImage);
  }

  prepareImages(document);
  new MutationObserver(records => {
    for (const record of records) {
      record.addedNodes.forEach(node => {
        if (node instanceof Element) prepareImages(node);
      });
    }
  }).observe(document.documentElement, { childList: true, subtree: true });
})();
