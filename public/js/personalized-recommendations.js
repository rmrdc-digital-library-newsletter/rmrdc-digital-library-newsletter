(() => {
  if (document.querySelector('script[data-hybrid-recommender]')) return;
  const script = document.createElement("script");
  script.src = "js/hybrid-recommender.js";
  script.dataset.hybridRecommender = "true";
  script.onerror = () => console.error("Could not load the hybrid recommender.");
  document.body.append(script);
})();
