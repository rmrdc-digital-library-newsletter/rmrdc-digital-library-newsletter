(function () {
  const toggle = document.getElementById('portalNavToggle');
  const dropdown = toggle?.closest('.portal-nav-dropdown');
  if (!toggle || !dropdown) return;

  function closeMenu() {
    toggle.setAttribute('aria-expanded', 'false');
    dropdown.setAttribute('data-dismissed', 'true');
  }

  toggle.addEventListener('click', () => {
    const isOpening = toggle.getAttribute('aria-expanded') !== 'true';
    toggle.setAttribute('aria-expanded', String(isOpening));
    if (isOpening) dropdown.removeAttribute('data-dismissed');
    else dropdown.setAttribute('data-dismissed', 'true');
  });

  dropdown.addEventListener('focusin', () => dropdown.removeAttribute('data-dismissed'));

  document.addEventListener('click', event => {
    if (!dropdown.contains(event.target)) closeMenu();
  });

  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      toggle.focus();
      closeMenu();
    }
  });

  dropdown.querySelectorAll('a').forEach(link => link.addEventListener('click', closeMenu));
})();
