(function () {
  const portalLinks = [
    ['User Dashboard', 'login.html?role=library_user'],
    ['Researcher Portal', 'login.html?role=researcher'],
    ['Investor Portal', 'login.html?role=investor'],
    ['Fabricator Portal', 'login.html?role=fabricator'],
    ['Raw Material Profiles', 'raw-materials/index.html'],
    ['AI Librarian', 'ai-librarian.html']
  ];

  function sitePrefix() {
    return /\/(raw-materials|admin)(\/|$)/.test(location.pathname) ? '../' : '';
  }

  function standardizeBrand(header) {
    const brand = header.querySelector('.brand-wrap');
    if (!brand) return;

    const eyebrow = brand.querySelector('.eyebrow');
    const title = brand.querySelector('h1');
    if (eyebrow) eyebrow.textContent = 'Raw Materials Research and Development Council • Nigeria';
    if (title) title.textContent = 'Current Awareness Service';

    let subtitle = brand.querySelector('.brand-subtitle');
    if (!subtitle && title) {
      subtitle = document.createElement('p');
      subtitle.className = 'brand-subtitle';
      title.insertAdjacentElement('afterend', subtitle);
    }
    if (subtitle) subtitle.textContent = 'Research-to-Industry Intelligence Platform';
  }

  function standardizeNavigation(header) {
    const nav = header.querySelector('.top-nav');
    if (!nav || nav.dataset.siteNavigation === 'true') return;
    if (nav.querySelector('.portal-nav-dropdown')) {
      nav.dataset.siteNavigation = 'true';
      return;
    }

    const menuToggle = nav.querySelector('.site-menu-toggle');
    nav.replaceChildren();
    if (menuToggle) nav.appendChild(menuToggle);

    const prefix = sitePrefix();
    const home = document.createElement('a');
    home.href = `${prefix}index.html`;
    home.className = 'active';
    home.textContent = 'Home';
    nav.appendChild(home);

    const dropdown = document.createElement('div');
    dropdown.className = 'portal-nav-dropdown';
    const toggle = document.createElement('button');
    toggle.id = 'portalNavToggle';
    toggle.type = 'button';
    toggle.setAttribute('aria-expanded', 'false');
    toggle.setAttribute('aria-controls', 'portalNavMenu');
    toggle.innerHTML = 'Portals <span aria-hidden="true">⌄</span>';
    const menu = document.createElement('div');
    menu.className = 'portal-nav-menu';
    menu.id = 'portalNavMenu';
    for (const [label, href] of portalLinks) {
      const link = document.createElement('a');
      link.href = `${prefix}${href}`;
      link.textContent = label;
      menu.appendChild(link);
    }
    dropdown.append(toggle, menu);
    nav.appendChild(dropdown);

    const signIn = document.createElement('a');
    signIn.href = `${prefix}index.html#portals`;
    signIn.textContent = 'Sign In';
    nav.appendChild(signIn);
    nav.dataset.siteNavigation = 'true';
  }

  document.querySelectorAll('.site-header').forEach(header => {
    standardizeBrand(header);
    standardizeNavigation(header);
  });
})();
