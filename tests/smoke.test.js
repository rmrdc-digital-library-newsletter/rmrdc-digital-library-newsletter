const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');

const root = path.resolve(__dirname, '..');
const authScript = fs.readFileSync(path.join(root, 'public', 'js', 'user-auth.js'), 'utf8');
const aiAssistantScript = fs.readFileSync(path.join(root, 'public', 'js', 'ai-librarian.js'), 'utf8');
const hybridRecommenderScript = fs.readFileSync(path.join(root, 'public', 'js', 'hybrid-recommender.js'), 'utf8');
const hybridRecommenderMigration = fs.readFileSync(
  path.join(root, 'supabase', 'migrations', '20261227100000_hybrid_recommender.sql'),
  'utf8'
);
const approvalFunction = fs.readFileSync(
  path.join(root, 'supabase', 'functions', 'on-technology-approved', 'index.ts'),
  'utf8'
);
const staticCatalogueImporter = fs.readFileSync(
  path.join(root, 'public', 'js', 'admin-static-catalogue-import.js'),
  'utf8'
);
const adminGeminiScript = fs.readFileSync(path.join(root, 'public', 'js', 'admin-gemini.js'), 'utf8');
const viewerScript = fs.readFileSync(path.join(root, 'public', 'js', 'viewer.js'), 'utf8');
const pilotMediaScript = fs.readFileSync(path.join(root, 'public', 'js', 'pilot-media.js'), 'utf8');
const kpisScript = fs.readFileSync(path.join(root, 'js', 'kpis.js'), 'utf8');
const startPdfUpload = require(path.join(root, 'netlify', 'functions', 'start-pdf-upload.js'));
const startAdminGeminiUpload = require(path.join(root, 'netlify', 'functions', 'start-admin-gemini-upload.js'));
const startAdminGeminiFileUpload = require(path.join(root, 'netlify', 'functions', 'start-admin-gemini-file-upload.js'));
const deleteAdminGeminiDocument = require(path.join(root, 'netlify', 'functions', 'delete-admin-gemini-doc.js'));
const platformAuthScripts = [
  path.join(root, 'js', 'platform-auth.js'),
  path.join(root, 'public', 'js', 'platform-auth.js')
].map(file => fs.readFileSync(file, 'utf8'));
let server;
let baseUrl;

async function findFreePort() {
  const listener = net.createServer();
  await new Promise((resolve, reject) => {
    listener.once('error', reject);
    listener.listen(0, '127.0.0.1', resolve);
  });
  const { port } = listener.address();
  await new Promise((resolve, reject) => listener.close(error => error ? reject(error) : resolve()));
  return port;
}

async function waitForServer() {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (server.exitCode !== null) throw new Error(`Next.js exited with code ${server.exitCode}.`);
    try {
      const response = await fetch(baseUrl);
      if (response.ok) return;
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  server.kill();
  throw new Error('Next.js did not become ready within 30 seconds.');
}

test.before(async () => {
  if (process.env.SMOKE_SKIP_NEXT_SERVER === '1') {
    baseUrl = 'http://127.0.0.1';
    return;
  }
  const port = await findFreePort();
  baseUrl = `http://127.0.0.1:${port}`;
  server = spawn(process.execPath, [
    path.join(root, 'node_modules', 'next', 'dist', 'bin', 'next'),
    'dev',
    '--hostname',
    '127.0.0.1',
    '--port',
    String(port)
  ], {
    cwd: root,
    env: { ...process.env, NEXT_TELEMETRY_DISABLED: '1' },
    stdio: 'ignore'
  });
  await waitForServer();
});

test.after(async () => {
  if (!server || server.exitCode !== null) return;
  server.kill();
  await Promise.race([
    once(server, 'exit'),
    new Promise(resolve => setTimeout(resolve, 3000))
  ]);
});

test('pilot media uses official images only for matching RMRDC catalogue entries', () => {
  const window = {};
  vm.runInNewContext(pilotMediaScript, { window });
  const media = window.RMRDCPilotMedia;
  assert.equal(media.forDeal({ id: 'patent-catalog-15' }).src, '/images/pilot-plants/copper-sulphate-pilot.png');
  assert.equal(media.forDeal({ id: 'patent-catalog-15' }).note, '');
  assert.equal(media.forDeal({ id: 'patent-catalog-21' }).src, '/images/pilot-plants/moringa-pilot.jpg');
  assert.equal(media.forDeal({ id: 'patent-catalog-34', isPatentRecord: true, title: '10 Tons/Day Hydrated Lime Plant' }).isReference, true);
  assert.equal(media.forDeal({ id: 'kaolin-01' }).src, '/images/pilot-plants/kaolin-pilot.jpg');
  assert.equal(media.forDeal({ id: 'chitosan-02' }).src, '/images/pilot-plants/demo-laboratory.jpg');
  assert.equal(media.forDeal({ id: 'rice-husk-06' }).src, '/images/pilot-plants/demo-chemical-engineer.jpg');
});

function createLoginPage(search) {
  const elements = new Map();
  const makeElement = id => {
    const element = {
      id,
      hidden: false,
      textContent: '',
      value: '',
      href: '',
      disabled: false,
      handlers: {},
      classList: {
        add() {},
        remove() {},
        toggle() {}
      },
      addEventListener(type, handler) {
        this.handlers[type] = handler;
      },
      focus() {}
    };
    elements.set(id, element);
    return element;
  };

  const loginForm = makeElement('loginForm');
  const loginButton = makeElement('loginButton');
  makeElement('loginEmail');
  makeElement('loginPassword');
  loginForm.querySelector = () => loginButton;

  const document = {
    title: 'Choose your workspace | RMRDC',
    getElementById(id) {
      return elements.get(id) || makeElement(id);
    }
  };
  const window = {
    location: {
      search,
      href: `${baseUrl}/login.html${search}`,
      replace(destination) {
        this.redirectedTo = destination;
      }
    },
    db: {
      auth: {
        getSession: async () => ({ data: { session: null }, error: null }),
        signInWithPassword: async credentials => ({
          data: { session: { user: { email: credentials.email } } },
          error: null
        })
      }
    },
    RMRDCAuth: {
      routeAfterLogin: async () => {
        window.routeAfterLoginCalled = true;
      }
    }
  };

  vm.runInNewContext(authScript, {
    document,
    window,
    URL,
    URLSearchParams,
    encodeURIComponent,
    console
  });

  return { document, elements, window };
}

async function getPlatformRedirect(script, role, next) {
  const user = {
    id: `${role}-user`,
    email: `${role}@example.org`,
    user_metadata: { role, full_name: 'Test User' }
  };
  const profile = { id: user.id, role, full_name: user.user_metadata.full_name };
  const location = {
    pathname: '/login.html',
    search: `?next=${encodeURIComponent(next)}`,
    hash: '',
    href: `http://127.0.0.1/login.html?next=${encodeURIComponent(next)}`,
    replace(destination) {
      this.replaced = destination;
    }
  };
  const functionCalls = [];
  const localStorage = {
    getItem() {
      return null;
    },
    setItem() {},
    removeItem() {}
  };
  const window = {
    location,
    db: {
      auth: {
        onAuthStateChange() {},
        async getSession() {
          return { data: { session: { user } }, error: null };
        },
        async getUser() {
          return { data: { user }, error: null };
        }
      },
      functions: {
        async invoke(name) {
          functionCalls.push(name);
          return { data: { sent: false }, error: null };
        }
      },
      from(table) {
        const query = {
          select() {
            return this;
          },
          eq() {
            return this;
          },
          async maybeSingle() {
            return { data: table === 'profiles' ? profile : null, error: null };
          },
          then(resolve, reject) {
            return Promise.resolve({
              data: table === 'user_roles' ? [] : null,
              error: null
            }).then(resolve, reject);
          }
        };
        return query;
      }
    }
  };

  vm.runInNewContext(script, {
    window,
    localStorage,
    URL,
    URLSearchParams,
    console
  });
  await window.RMRDCAuth.routeAfterLogin();
  return { location, functionCalls };
}

test('workspace portal routes are served', async () => {
  const routes = [
    '/',
    '/researcher-login.html',
    '/researcher-portal.html',
    '/researcher-profile.html',
    '/reset-password.html',
    '/investor-portal.html',
    '/fabricator-portal.html',
    '/user-dashboard.html',
    '/interested-investors.html',
    '/dealroom-researcher.html',
    '/admin/index.html'
  ];

  for (const route of routes) {
    const response = await fetch(new URL(route, baseUrl));
    assert.equal(response.status, 200, `${route} should be available`);
  }
});

test('public researcher profile lists approved work without exposing private profile data', async () => {
  const response = await fetch(new URL('/researcher-profile.html', baseUrl));
  assert.equal(response.status, 200);
  const html = await response.text();
  const portfolioSql = fs.readFileSync(path.join(root, 'sql', 'SUPABASE_PUBLIC_RESEARCHER_PORTFOLIO.sql'), 'utf8');
  const profileScript = fs.readFileSync(path.join(root, 'public', 'js', 'researcher-profile.js'), 'utf8');

  assert.match(html, /Research impact/);
  assert.match(html, /Featured technologies/);
  assert.match(html, /Copy profile link/);
  assert.match(html, /js\/researcher-profile\.js/);
  assert.match(profileScript, /public_researcher_portfolio/);
  assert.match(portfolioSql, /where visibility = 'approved'/i);
  assert.doesNotMatch(portfolioSql, /\b(email|phone|bio|dealroom|investor_requests)\b/i);
});

test('landing page links directly to the selected portal login pages', async () => {
  const response = await fetch(new URL('/', baseUrl));
  const html = await response.text();

  for (const role of ['library_user', 'researcher', 'investor', 'fabricator']) {
    assert.ok(html.includes(`login.html?role=${role}`), `homepage should link directly to the ${role} login`);
  }
  assert.doesNotMatch(html, /href="login\.html"/, 'generic sign-in links should not loop back through login');
  assert.match(html, /<a href="index\.html#portals">Sign In<\/a>/, 'header sign-in should scroll to portal selection');
  assert.match(html, /<a href="index\.html" class="active">Home<\/a>/);
  assert.match(html, /<h1>Current Awareness Service<\/h1>/);
  assert.match(html, /class="brand-subtitle">Research-to-Industry Intelligence Platform<\/p>/);
  assert.match(html, /portal-nav-menu/);
  assert.equal((html.match(/data-portal-icon=/g) || []).length, 6);
  for (const icon of ['layout-grid', 'flask', 'trending-up', 'wrench', 'layers', 'sparkles']) {
    assert.match(html, new RegExp(`data-portal-icon="${icon}"`));
  }
  assert.match(html, /class="service-float-card c5" href="raw-materials\/index\.html"/);
  assert.match(html, /New Arrivals RMRDC Knowledge Base/);
  assert.doesNotMatch(html, /Featured Research &amp; Knowledge|Publications in Knowledge Base|Explore the full RMRDC Knowledge Base/);
  for (const portal of [
    'login.html?role=library_user',
    'login.html?role=researcher',
    'login.html?role=investor',
    'login.html?role=fabricator',
    'raw-materials/index.html',
    'ai-librarian.html'
  ]) assert.ok(html.includes(`href="${portal}"`), `portal menu should link to ${portal}`);
  for (const [href, label] of [
    ['login.html?role=library_user', 'User Dashboard'],
    ['login.html?role=researcher', 'Researcher Portal'],
    ['login.html?role=investor', 'Investor Portal'],
    ['login.html?role=fabricator', 'Fabricator Portal'],
    ['raw-materials/index.html', 'Raw Material Profiles'],
    ['ai-librarian.html', 'AI Librarian']
  ]) {
    assert.match(html, new RegExp(`service-float-card[^>]*href="${href.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"[^>]*>[\\s\\S]*?<h2>${label}</h2>`));
  }
  assert.match(html, /class="site-footer landing-site-footer"/);
  assert.match(html, /mailto:info@rmrdc\.gov\.ng/);
  assert.match(html, /https:\/\/rmrdc\.gov\.ng\/privacy-policy/);
});

test('Knowledge Base KPI uses the exact publication count and reports unavailable counts', async () => {
  async function loadKpi(publicationCount) {
    const elements = new Map();
    for (const id of ['knowledgeBasePublicationCount', 'kpiPublications', 'kpiReaders', 'kpiDownloads', 'kpiMostRead']) {
      elements.set(id, { textContent: '' });
    }
    let onReady;
    let frameTime = 0;
    const document = {
      getElementById: id => elements.get(id),
      addEventListener: (name, handler) => {
        if (name === 'DOMContentLoaded') onReady = handler;
      }
    };
    const window = {
      db: {
        from(table) {
          return {
            select() {
              return Promise.resolve({
                count: table === 'publications' ? publicationCount : 24,
                error: null
              });
            }
          };
        }
      }
    };
    vm.runInNewContext(kpisScript, {
      document,
      window,
      requestAnimationFrame(callback) {
        frameTime += 1200;
        callback(frameTime);
      },
      console: { warn() {} }
    });
    await onReady();
    return elements.get('knowledgeBasePublicationCount').textContent;
  }

  assert.equal(await loadKpi(1234), '1,234');
  assert.equal(await loadKpi(null), 'Unavailable');
});

test('shared site header branding and portal navigation are injected on content pages', async () => {
  for (const route of ['/about.html', '/ai-librarian.html', '/raw-materials/index.html', '/researcher-portal.html']) {
    const response = await fetch(new URL(route, baseUrl));
    assert.equal(response.status, 200, `${route} should load`);
    const html = await response.text();
    assert.match(html, /href="\/css\/site-branding\.css"/, `${route} should load shared header styling`);
    assert.match(html, /src="\/js\/site-branding\.js"/, `${route} should load shared header behavior`);
    assert.match(html, /src="\/js\/portal-dropdown\.js"/, `${route} should load the portal dropdown`);
  }

  const scriptResponse = await fetch(new URL('/js/site-branding.js', baseUrl));
  assert.equal(scriptResponse.status, 200);
  const script = await scriptResponse.text();
  assert.match(script, /Current Awareness Service/);
  assert.match(script, /Researcher Portal/);
  assert.match(script, /dataset\.siteNavigation/);
});

test('SEO metadata, structured data, sitemap, and catalogue pages are available', async () => {
  const portalRoutes = [
    '/',
    '/dashboard.html',
    '/researcher-portal.html',
    '/investor-portal.html',
    '/fabricator-portal.html',
    '/raw-materials/index.html',
    '/ai-librarian.html'
  ];
  for (const route of portalRoutes) {
    const response = await fetch(new URL(route, baseUrl));
    assert.equal(response.status, 200, `${route} should load`);
    const html = (await response.text()).replace(/<script\b[\s\S]*?<\/script>/gi, '');
    assert.match(html, /<title>[^<]+<\/title>/i, `${route} should have a title`);
    assert.match(html, /<meta name="description" content="[^"]+"/i, `${route} should have a description`);
    assert.match(html, /<link rel="canonical" href="https:\/\/rmrdc-cas\.com\.ng\/[^"]*"/i, `${route} should have a canonical`);
    for (const property of ['og:title', 'og:description', 'og:type', 'og:url', 'og:image', 'og:site_name']) {
      assert.match(html, new RegExp(`property="${property}"`), `${route} should include ${property}`);
    }
    for (const name of ['twitter:card', 'twitter:title', 'twitter:description', 'twitter:image']) {
      assert.match(html, new RegExp(`name="${name}"`), `${route} should include ${name}`);
    }
    assert.equal((html.match(/<h1\b/gi) || []).length, 1, `${route} should have one primary heading`);
    for (const image of html.match(/<img\b[^>]*>/gi) || []) {
      assert.match(image, /\balt\s*=/i, `${route} images should have alt text`);
      assert.ok(/\bloading\s*=|\bfetchpriority\s*=|\bclass=["'][^"']*\bhero(?:-image)?\b/i.test(image),
        `${route} images should be lazy loaded unless marked as high-priority or hero content`);
    }
    let priorLevel = 0;
    for (const match of html.matchAll(/<h([1-6])\b/gi)) {
      const level = Number(match[1]);
      assert.ok(level <= priorLevel + 1, `${route} should not skip heading levels`);
      priorLevel = level;
    }
  }

  const homeResponse = await fetch(new URL('/', baseUrl));
  const homeHtml = await homeResponse.text();
  const jsonLd = homeHtml.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/i)?.[1];
  assert.ok(jsonLd, 'homepage should include JSON-LD');
  const homeSchema = JSON.parse(jsonLd);
  assert.ok(homeSchema['@graph'].some(item => item['@type'] === 'GovernmentOrganization'));
  assert.ok(homeSchema['@graph'].some(item => item['@type'] === 'WebSite' && item.potentialAction?.['@type'] === 'SearchAction'));
  assert.match(homeHtml, /name="google-site-verification" content="YOUR_VERIFICATION_CODE"/);
  assert.match(homeHtml, /href="\/pilot-plants\.html"/);
  assert.match(homeHtml, /href="\/patent-catalog\.html"/);

  const robotsResponse = await fetch(new URL('/robots.txt', baseUrl));
  assert.equal(robotsResponse.status, 200);
  const robots = await robotsResponse.text();
  assert.match(robots, /Disallow: \/admin\//);
  assert.match(robots, /Disallow: \/dashboard\//);
  assert.match(robots, /Sitemap: https:\/\/rmrdc-cas\.com\.ng\/sitemap\.xml/);

  const verificationResponse = await fetch(new URL('/googlef249c90fbd836302.html', baseUrl));
  assert.equal(verificationResponse.status, 200);
  assert.equal((await verificationResponse.text()).trim(), 'google-site-verification: googlef249c90fbd836302.html');

  const sitemapResponse = await fetch(new URL('/sitemap.xml', baseUrl));
  assert.equal(sitemapResponse.status, 200);
  const sitemap = await sitemapResponse.text();
  for (const route of ['/pilot-plants.html', '/patent-catalog.html', '/pilot-plants/kaolin-01.html', '/patents/45.html']) {
    assert.ok(sitemap.includes(`https://rmrdc-cas.com.ng${route}`), `sitemap should include ${route}`);
  }

  const catalogResponse = await fetch(new URL('/patent-catalog.html', baseUrl));
  assert.equal(catalogResponse.status, 200);
  const catalog = await catalogResponse.text();
  assert.match(catalog, /Patent and Technology Catalogue/);
  assert.match(catalog, /TechArticle|CollectionPage/);
  assert.match(catalog, /class="seo-catalog-grid pilot-deal-grid" aria-label="RMRDC patents"/);
  assert.equal((catalog.match(/class="pilot-deal-card patent-catalog-card" data-catalog-entry/g) || []).length, 40);
  assert.match(catalog, /class="pilot-image-frame pilot-deal-image is-image-fallback"/);
  assert.match(catalog, /href="\/css\/pilot-plants\.css"/);
  assert.equal((catalog.match(/data-catalog-entry(?! hidden)/g) || []).length, 6);
  assert.equal((catalog.match(/data-catalog-entry hidden/g) || []).length, 34);
  assert.match(catalog, /id="catalogPrevious" type="button" aria-label="Previous page" disabled/);
  assert.match(catalog, /id="catalogNext" type="button" aria-label="Next page"/);

  const imageResponse = await fetch(new URL('/assets/og-image.png', baseUrl));
  assert.equal(imageResponse.status, 200);
  const imageBytes = Buffer.from(await imageResponse.arrayBuffer());
  assert.equal(imageBytes.readUInt32BE(16), 1200);
  assert.equal(imageBytes.readUInt32BE(20), 630);
});

test('patent catalogue paginates six cards and resets to the first page when searched', () => {
  const searchScript = fs.readFileSync(path.join(root, 'public', 'js', 'catalog-search.js'), 'utf8');
  class MockHTMLInputElement {
    constructor() {
      this.value = '';
      this.listeners = {};
    }

    addEventListener(type, listener) {
      this.listeners[type] = listener;
    }
  }
  const makeButton = () => ({
    disabled: false,
    listeners: {},
    addEventListener(type, listener) {
      this.listeners[type] = listener;
    }
  });
  const searchInput = new MockHTMLInputElement();
  const count = { textContent: '' };
  const emptyState = { hidden: true };
  const pagination = { hidden: false };
  const pageStatus = { textContent: '' };
  const previousButton = makeButton();
  const nextButton = makeButton();
  const cards = Array.from({ length: 40 }, (_, index) => ({
    textContent: `Patent ${index + 1}`,
    hidden: index >= 6
  }));
  const elements = new Map([
    ['[data-catalog-search]', searchInput],
    ['.seo-catalog-count', count],
    ['.seo-catalog-empty', emptyState],
    ['.seo-catalog-pagination', pagination],
    ['#catalogPageStatus', pageStatus],
    ['#catalogPrevious', previousButton],
    ['#catalogNext', nextButton]
  ]);
  const document = {
    querySelector(selector) {
      return elements.get(selector) || null;
    },
    querySelectorAll(selector) {
      return selector === '[data-catalog-entry]' ? cards : [];
    }
  };
  const window = { location: { search: '' } };
  vm.runInNewContext(searchScript, { document, window, HTMLInputElement: MockHTMLInputElement, URLSearchParams });

  const visibleCards = () => cards.filter(card => !card.hidden);
  assert.equal(visibleCards().length, 6);
  assert.equal(count.textContent, '6 of 40 patents');
  assert.equal(previousButton.disabled, true);
  assert.equal(nextButton.disabled, false);

  nextButton.listeners.click();
  assert.deepEqual(visibleCards().map(card => card.textContent), cards.slice(6, 12).map(card => card.textContent));
  previousButton.listeners.click();
  assert.deepEqual(visibleCards().map(card => card.textContent), cards.slice(0, 6).map(card => card.textContent));

  for (let page = 0; page < 6; page += 1) nextButton.listeners.click();
  assert.equal(visibleCards().length, 4);
  assert.equal(pageStatus.textContent, 'Page 7 of 7 · Showing 37–40 of 40 patents');
  assert.equal(nextButton.disabled, true);

  searchInput.value = 'Patent 40';
  searchInput.listeners.input();
  assert.deepEqual(visibleCards().map(card => card.textContent), ['Patent 40']);
  assert.equal(pagination.hidden, true);
  assert.equal(previousButton.disabled, true);
  assert.equal(nextButton.disabled, true);
});

test('pilot deal flow includes SDI, pitchbook, NDA, and private data room integration', () => {
  const migration = fs.readFileSync(path.join(root, 'supabase', 'migrations', '20261230000000_pilot_deal_flow.sql'), 'utf8');
  assert.match(migration, /create table if not exists public\.investor_sdi_mandates/);
  assert.match(migration, /create table if not exists public\.nda_agreements/);
  assert.match(migration, /create table if not exists public\.data_room_files/);
  assert.match(migration, /create table if not exists public\.media_assets/);
  assert.match(migration, /create table if not exists public\.site_visits/);
  assert.match(migration, /'nda-data-rooms'/);
  assert.match(migration, /sign_nda_agreement/);
  assert.match(migration, /queue_approved_pilot_notifications/);

  const seed = fs.readFileSync(path.join(root, 'supabase', 'seed_pilot_plants.sql'), 'utf8');
  assert.equal((seed.match(/^  \(\s*$/gm) || []).length, 4);
  assert.match(seed, /Pharmaceutical and Industrial Grade Talc Beneficiation Pilot Plant/);
  assert.match(seed, /Kaolin Beneficiation Pilot Plant/);
  assert.match(seed, /Modular Solar Cassava Dryer Pilot Plant/);
  assert.match(seed, /Bio-Waste to Biogas Reactor Unit/);

  const deals = JSON.parse(fs.readFileSync(path.join(root, 'public', 'data', 'deals.json'), 'utf8'));
  assert.equal(deals.length, 3);
  for (const deal of deals) {
    assert.match(deal.media.hero_photo_url, /^\/images\/pilot-plants\/.+/);
    assert.match(deal.media.cover_photo_url, /^\/images\/pilot-plants\/.+/);
    assert.equal(deal.media.gallery_photos.length, 3);
  }

  const dealScript = fs.readFileSync(path.join(root, 'public', 'js', 'deal-engine.js'), 'utf8');
  assert.match(dealScript, /Active SDI Mandate/);
  assert.match(dealScript, /Pitch Book currently closed/);
  assert.match(dealScript, /Data Room currently closed/);
  assert.match(dealScript, /Investor access is disabled pending RMRDC review/);
  assert.match(dealScript, /Digital NDA & Data Room/);
  assert.match(dealScript, /page-flip@2\.0\.7/);
  assert.match(dealScript, /sign_nda_agreement/);

  const dealStyles = fs.readFileSync(path.join(root, 'public', 'css', 'deal-engine.css'), 'utf8');
  assert.match(dealStyles, /\.deals-grid\{grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(dealStyles, /\.deal-card-cover\{position:relative;aspect-ratio:16\/10/);

  const bookStyles = fs.readFileSync(path.join(root, 'public', 'css', 'pilot-book.css'), 'utf8');
  assert.match(bookStyles, /\.pilot-book-body\s*\{[^}]*overflow-y:\s*auto/s);
  assert.match(bookStyles, /\.pilot-book-shell\s*\{[^}]*min-height:\s*clamp\(440px/);
  assert.match(bookStyles, /\.pilot-book-shell\s*\{[^}]*box-sizing:\s*border-box/s);

  const ndaFunction = fs.readFileSync(path.join(root, 'supabase', 'functions', 'nda-data-room', 'index.ts'), 'utf8');
  assert.match(ndaFunction, /createSignedUrl\(file\.storage_path, 900\)/);
  assert.match(ndaFunction, /is_data_room_admin/);
  assert.match(ndaFunction, /Admin or editor access is required/);

  const accessMigration = fs.readFileSync(path.join(root, 'supabase', 'migrations', '20261230130000_admin_only_pilot_data_room.sql'), 'utf8');
  assert.match(accessMigration, /create or replace function public\.is_data_room_admin/);
  assert.match(accessMigration, /Admins and editors manage private data room files/);
  assert.match(accessMigration, /Admins and editors read private NDA room objects/);
  assert.match(accessMigration, /revoke execute on function public\.sign_nda_agreement/);

  const privateRoom = fs.readFileSync(path.join(root, 'legacy-pages', 'admin', 'pilot-data-room.html'), 'utf8');
  assert.match(privateRoom, /name="robots" content="noindex,nofollow"/);
  assert.match(privateRoom, /no sign-in required/i);
  assert.match(privateRoom, /data-room-notice/);
  assert.match(privateRoom, /Confidential investor documents remain restricted/);
  assert.doesNotMatch(privateRoom, /platform-auth\.js|supabase-client\.js/);
  assert.match(privateRoom, /pilot-data-room\.js/);
  const privateRoomScript = fs.readFileSync(path.join(root, 'public', 'js', 'pilot-data-room.js'), 'utf8');
  assert.doesNotMatch(privateRoomScript, /guardPage|RMRDCAuth/);
  assert.match(privateRoomScript, /Not provided in the current pilot record/);
  assert.match(privateRoomScript, /id: "demo-natural-fibre-panels"/);
  assert.match(privateRoomScript, /title: "01 · Business Model"/);
  assert.match(privateRoomScript, /title: "02 · Import Substitution"/);
  assert.match(privateRoomScript, /title: "10 · NDA & Evidence Vault"/);
  assert.match(privateRoomScript, /title: "10 · NDA & Investor Access"/);
  assert.match(privateRoomScript, /title: "05 · Trade & Raw Materials"/);
  assert.match(privateRoomScript, /title: "06 · Pilot Evidence & Media"/);
  assert.match(privateRoomScript, /function patentChaptersFor\(deal\)/);
  assert.match(privateRoomScript, /media\?\.isReference \? `<figure class="pilot-room-cover-image">/);
  assert.match(privateRoomScript, /src="\$\{escapeHtml\(media\.src\)\}" alt="\$\{escapeHtml\(media\.alt\)\}"/);
  assert.match(privateRoomScript, /isPatentRecord: true/);
  assert.match(privateRoomScript, /data\.patentCatalog/);
  assert.match(privateRoomScript, /patent-catalog-\$\{record\.sn\}/);
  assert.match(privateRoomScript, /function tradeReferenceMarkup\(deal\)/);
  assert.match(privateRoomScript, /function ngsaMapMarkup\(\)/);
  assert.match(privateRoomScript, /function bindTradePanels\(container\)/);
  assert.match(privateRoomScript, /\/api\/raw-materials\/trade/);
  assert.match(privateRoomScript, /RMRDC-approved NDA agreement for review and signature/);
  assert.match(privateRoomScript, /Pilot-plant walkthrough video and operating footage/);
  assert.match(privateRoomScript, /Login \/ Sign up to view full data room/);
  assert.match(privateRoomScript, /creating an account does not sign the NDA or automatically unlock confidential documents/i);
  assert.match(privateRoomScript, /This demo's figures, charts, map and statuses are illustrative/);
  assert.match(privateRoomScript, /figures are not independently validated/);
  assert.match(privateRoomScript, /function importChart\(\)/);
  assert.match(privateRoomScript, /const ngsaStateMaps = \[/);
  assert.match(privateRoomScript, /function loadTradeData\(panel\)/);
  assert.match(privateRoomScript, /nigerianstat\.gov\.ng\/elibrary/);
  assert.match(privateRoomScript, /ngsa\.gov\.ng\/geological-maps/);
  assert.doesNotMatch(privateRoomScript, /NISSRAMP|nissramp/);
  assert.match(privateRoomScript, /DEMO mode · all Natural Fibre Composite Panels figures and scenarios are illustrative/);
  assert.match(privateRoomScript, /showCover: false/);
  assert.match(privateRoomScript, /if \(!stage\.isConnected\)/);
  assert.match(privateRoomScript, /confidential investor files remain restricted/i);
  assert.doesNotMatch(privateRoomScript, /public\/data\/deals\.json/);

  const mediaGuard = fs.readFileSync(path.join(root, 'public', 'js', 'admin-static-catalogue-import.js'), 'utf8');
  assert.match(mediaGuard, /resizeImageFile/);
  assert.match(mediaGuard, /300 characters/);
  assert.match(mediaGuard, /gallery_photos/);
});

test('GA4 activates with its configured ID and emits only allowlisted event names', () => {
  const script = fs.readFileSync(path.join(root, 'public', 'js', 'privacy-analytics.js'), 'utf8');
  const measurementIdMatch = script.match(/const GA_MEASUREMENT_ID = "(G-[A-Z0-9]{6,})";/);
  assert.ok(measurementIdMatch, 'GA4 must have a valid configured measurement ID');
  const measurementId = measurementIdMatch[1];
  const placeholderScript = script.replace(measurementId, 'G-XXXXXXXXXX');
  const inertWindow = { location: { pathname: '/patent-catalog.html', origin: 'https://rmrdc-cas.com.ng' } };
  const inertDocument = { head: { append() { throw new Error('placeholder must not load Google Analytics'); } } };
  vm.runInNewContext(placeholderScript, { window: inertWindow, document: inertDocument });
  assert.equal(typeof inertWindow.gtag, 'undefined');
  inertWindow.RMRDCAnalytics.track('search_catalog');

  const window = { location: { pathname: '/', origin: 'https://rmrdc-cas.com.ng' }, dataLayer: [] };
  const appendedScripts = [];
  const document = {
    head: { append(element) { appendedScripts.push(element); } },
    createElement(tagName) { return { tagName }; },
    addEventListener() {}
  };
  vm.runInNewContext(script, { window, document });
  window.RMRDCAnalytics.track('search_catalog');
  window.RMRDCAnalytics.track('unapproved_event');
  assert.equal(appendedScripts.length, 1);
  assert.equal(appendedScripts[0].src, `https://www.googletagmanager.com/gtag/js?id=${measurementId}`);
  assert.equal(window.dataLayer.find(args => args[0] === 'config')[1], measurementId);
  const trackedEvents = window.dataLayer.filter(args => args[0] === 'event');
  assert.deepEqual(trackedEvents.map(args => args[1]), ['page_view', 'search_catalog']);
  assert.equal(trackedEvents[1].length, 2, 'custom analytics events must not include search terms or identifiers');
});

test('all legacy HTML routes have one primary heading and consistent image handling', async () => {
  function collectHtmlFiles(directory, relative = '') {
    return fs.readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
      const nextRelative = path.join(relative, entry.name);
      const fullPath = path.join(directory, entry.name);
      if (entry.isDirectory()) return collectHtmlFiles(fullPath, nextRelative);
      return entry.isFile() && entry.name.endsWith('.html') ? [nextRelative] : [];
    });
  }

  const pages = collectHtmlFiles(path.join(root, 'legacy-pages'));
  for (const page of pages) {
    const route = `/${page.split(path.sep).join('/')}`;
    const response = await fetch(new URL(route, baseUrl));
    assert.equal(response.status, 200, `${route} should load`);
    const html = (await response.text()).replace(/<script\b[\s\S]*?<\/script>/gi, '');
    assert.equal((html.match(/<h1\b/gi) || []).length, 1, `${route} should have exactly one h1`);

    let priorLevel = 0;
    for (const match of html.matchAll(/<h([1-6])\b/gi)) {
      const level = Number(match[1]);
      assert.ok(level <= priorLevel + 1, `${route} should not skip heading levels`);
      priorLevel = level;
    }
    for (const image of html.match(/<img\b[^>]*>/gi) || []) {
      assert.match(image, /\balt\s*=/i, `${route} images should have alt text`);
      assert.ok(/\bloading\s*=|\bfetchpriority\s*=|\bclass=["'][^"']*\bhero(?:-image)?\b/i.test(image),
        `${route} images should be lazy loaded unless marked as high-priority or hero content`);
    }
  }
});

test('homepage replaces the promotional pipeline with a sliding Nigeria clock', async () => {
  const response = await fetch(new URL('/', baseUrl));
  assert.equal(response.status, 200);
  const html = await response.text();

  assert.match(html, /class="homepage-clock-strip" aria-label="Current date and time in Nigeria"/);
  assert.equal((html.match(/<time class="homepage-clock-item" data-home-clock/g) || []).length, 2);
  assert.doesNotMatch(html, /deal-pipeline-section|pipeline-intro|pipeline-stage/);

  const appResponse = await fetch(new URL('/js/app.js', baseUrl));
  assert.equal(appResponse.status, 200);
  const appScript = await appResponse.text();
  assert.match(appScript, /timeZone: 'Africa\/Lagos'/);
  assert.match(appScript, /setInterval\(updateHomeClock, 1000\)/);
});

test('homepage links to the standalone patent catalog', async () => {
  const response = await fetch(new URL('/', baseUrl));
  assert.equal(response.status, 200);
  const html = await response.text();
  for (const id of ['rd-pilot-updates', 'pilot-directory', 'pilotDrawerBackdrop', 'pilotAlertsBackdrop']) {
    assert.ok(html.includes(`id="${id}"`), `homepage should include ${id}`);
  }
  assert.match(html, /href="\/patent-catalog\.html">Explore More \(40\+ RMRDC Patents\)/);
  assert.doesNotMatch(html, /id="patentCatalogContent"|id="patentCatalogGrid"|id="togglePatentCatalog"/);

  const dataResponse = await fetch(new URL('/api/rmrdc-pilot-data', baseUrl));
  assert.equal(dataResponse.status, 200);
  const data = await dataResponse.json();
  const sourceData = JSON.parse(fs.readFileSync(path.join(root, 'src', 'data', 'rmrdcPilotData.json'), 'utf8'));
  assert.deepEqual(data, sourceData);
  assert.equal(data.updates.length, 6);
  assert.equal(data.pilotDeals.length, 6);
  assert.equal(data.patentCatalog.length, 40);
  for (const update of data.updates) {
    const deal = data.pilotDeals.find(item => item.id === update.dealId);
    assert.ok(deal, `update ${update.id} should reference a pilot deal`);
  }

  const scriptResponse = await fetch(new URL('/js/pilot-plants.js', baseUrl));
  assert.equal(scriptResponse.status, 200);
  const script = await scriptResponse.text();
  assert.match(script, /fetch\("\/api\/rmrdc-pilot-data"/);
  assert.match(script, /href="\/pilot-book\.html\?deal=\$\{encodeURIComponent\(deal\.id\)\}"/);
  assert.doesNotMatch(script, /data-open-pitch|pilot-book-stage|page-flip@2\.0\.7/);
  assert.doesNotMatch(script, /renderPatents|togglePatentCatalog|patentCatalogGrid/);
  assert.match(script, /pilot-update-sector.*escapeHtml\(deal\?\.sector/);
  assert.match(script, /Update: \$\{escapeHtml\(item\.badge\)\}/);
  assert.match(script, /target\.hasAttribute\("data-open-deal"\)\s*&&\s*!target\.matches\("a\.pilot-view-deal"\)/);
  assert.match(script, /class="pilot-view-deal" href="\/admin\/pilot-data-room\.html\?deal=\$\{encodeURIComponent\(deal\.id\)\}">View Data Room/);
  assert.doesNotMatch(script, /class="pilot-view-deal" href="\/pilot-deal\.html/);
  assert.match(script, /target\.hasAttribute\("data-open-alerts"\)\) \{\s*openAlerts\(\)/);
  assert.match(html, /data-open-alerts[^>]*>Unlock Data Room/);
  assert.match(html, /data-open-alerts>Sign In for Alerts/);
  assert.match(script, /data-open-deal="\$\{escapeHtml\(update\.dealId\)\}" data-recommender-title="\$\{escapeHtml\(deal\?\.title \|\| update\.headline\)\}">Explore Brief/);
  assert.match(script, /is-image-fallback/);
  assert.match(script, /rmrdcHomepageAlertPreferences/);
  assert.match(script, /updateIntervalMs = 38000/);
  assert.match(script, /isHovered \|\| hasFocus \|\| isDialogOpen \|\| reducedMotionQuery\.matches/);
  assert.match(script, /addEventListener\("mouseenter"/);
  assert.match(script, /addEventListener\("focusin"/);
  assert.match(script, /renderCarousel\("next", true\)/);
  const styles = fs.readFileSync(path.join(root, 'css', 'styles.css'), 'utf8');
  assert.match(styles, /animation:popularSlide 38s linear infinite/);
  assert.match(styles, /to\{transform:translateX\(-50%\)\}/);
  const pilotStyles = fs.readFileSync(path.join(root, 'css', 'pilot-plants.css'), 'utf8');
  assert.match(pilotStyles, /pilot-update-enter-left \.38s linear/);
  assert.match(pilotStyles, /prefers-reduced-motion:reduce[\s\S]*pilot-update-feature\.is-entering/);
  assert.equal(fs.readFileSync(path.join(root, 'js', 'pilot-plants.js'), 'utf8'), script);
  assert.match(script, /class="pilot-view-deal" href="\/admin\/pilot-data-room\.html\?deal=\$\{encodeURIComponent\(deal\.id\)\}">View Data Room/);
  assert.doesNotMatch(script, /class="pilot-view-deal" href="\/pilot-deal\.html/);
  assert.equal(fs.readFileSync(path.join(root, 'public', 'css', 'pilot-plants.css'), 'utf8'), pilotStyles);
  const mediaScriptResponse = await fetch(new URL('/js/pilot-media.js', baseUrl));
  assert.equal(mediaScriptResponse.status, 200);
  const mediaScript = await mediaScriptResponse.text();
  assert.match(mediaScript, /kaolin-pilot\.jpg/);
  assert.match(mediaScript, /talc-pilot\.jpg/);
  for (const imagePath of [
    '/images/pilot-plants/kaolin-pilot.jpg',
    '/images/pilot-plants/talc-pilot.jpg',
    '/images/pilot-plants/demo-laboratory.jpg',
    '/images/pilot-plants/demo-industrial-plant.jpg',
    '/images/pilot-plants/demo-chemical-engineer.jpg',
    '/images/pilot-plants/demo-factory-floor.jpg',
    '/images/pilot-plants/demo-process-engineer.jpg',
    '/images/pilot-plants/demo-machinery.jpg',
    '/images/pilot-plants/fallback.svg'
  ]) {
    const imageResponse = await fetch(new URL(imagePath, baseUrl));
    assert.equal(imageResponse.status, 200, `${imagePath} should be served`);
  }
  const dealPageResponse = await fetch(new URL('/pilot-deal.html?deal=kaolin-01', baseUrl));
  assert.equal(dealPageResponse.status, 200);
  const dealPage = await dealPageResponse.text();
  assert.match(dealPage, /id="pilotDealContent"/);
  assert.match(dealPage, /js\/pilot-media\.js/);
  const dealPageScriptResponse = await fetch(new URL('/js/pilot-deal.js', baseUrl));
  assert.equal(dealPageScriptResponse.status, 200);
  const dealPageScript = await dealPageScriptResponse.text();
  assert.match(dealPageScript, /data\.pilotDeals\.find\(item => item\.id === dealId\)/);
  assert.match(dealPageScript, /RMRDCPilotMedia/);
  assert.match(dealPageScript, /restricted to RMRDC administrators and editors/);
  assert.match(dealPageScript, /href="\/admin\/pilot-data-room\.html\?deal=\$\{encodeURIComponent\(deal\.id\)\}"/);
  assert.match(dealPageScript, /Investor data room/);
  assert.match(dealPageScript, /id="investor-data-room"/);
  const bookPageResponse = await fetch(new URL('/pilot-book.html?deal=kaolin-01', baseUrl));
  assert.equal(bookPageResponse.status, 200);
  const bookPage = await bookPageResponse.text();
  assert.match(bookPage, /id="pilotBookStage"/);
  assert.match(bookPage, /css\/pilot-book\.css/);
  assert.match(bookPage, /js\/pilot-book\.js/);
  const bookScriptResponse = await fetch(new URL('/js/pilot-book.js', baseUrl));
  assert.equal(bookScriptResponse.status, 200);
  const bookScript = await bookScriptResponse.text();
  assert.match(bookScript, /page-flip@2\.0\.7/);
  assert.match(bookScript, /pilot-book-data-link/);
  assert.match(bookScript, /\/admin\/pilot-data-room\.html\?deal=\$\{encodeURIComponent\(deal\.id\)\}/);
  assert.match(bookScript, /is-reading-mode/);
  assert.match(bookScript, /stageBounds\.width\s*\/\s*2/);
  assert.match(bookScript, /is-single-page-mode/);
  assert.match(bookScript, /window\.addEventListener\("resize"/);
  assert.match(bookScript, /pageFlip\.turnToPage\(destinationPage\)/);
  const bookStylesResponse = await fetch(new URL('/css/pilot-book.css', baseUrl));
  assert.equal(bookStylesResponse.status, 200);
  const bookStyles = await bookStylesResponse.text();
  assert.match(bookStyles, /\.pilot-book-main\s*\{[^}]*min-height:\s*calc\(100svh - 68px\)/);
  assert.match(bookStyles, /\.pilot-book-shell\s*\{[^}]*flex:\s*0 0 auto/);
  assert.match(bookStyles, /\.pilot-book-stage\s*\{[^}]*width:\s*100%/);
  const dataRoomPageResponse = await fetch(new URL('/admin/pilot-data-room.html', baseUrl));
  assert.equal(dataRoomPageResponse.status, 200);
  const dataRoomPage = await dataRoomPageResponse.text();
  assert.match(dataRoomPage, /no sign-in required/i);
  assert.match(dataRoomPage, /data-room-notice/);
  assert.match(dataRoomPage, /Confidential investor documents remain restricted/);
  assert.doesNotMatch(dataRoomPage, /platform-auth\.js|supabase-client\.js/);
  const dataRoomStylesResponse = await fetch(new URL('/css/pilot-data-room.css', baseUrl));
  assert.equal(dataRoomStylesResponse.status, 200);
  const dataRoomStyles = await dataRoomStylesResponse.text();
  assert.match(dataRoomStyles, /\.pilot-room-body\s*\{[^}]*overflow-y:\s*auto/);
  assert.match(dataRoomStyles, /\.pilot-room-shell \.pilot-book-stage\s*\{[^}]*min-height:\s*320px/);
  assert.match(dataRoomStyles, /\.pilot-room-page \.pilot-room-chart-grid\s*\{[^}]*grid-template-columns:\s*repeat\(2/);
  assert.match(dataRoomStyles, /\.pilot-room-page \.pilot-room-access-button\s*\{/);
  assert.match(dataRoomStyles, /\.pilot-room-page \.pilot-room-ngsa-map,/);
  const dataRoomScriptResponse = await fetch(new URL('/js/pilot-data-room.js', baseUrl));
  assert.equal(dataRoomScriptResponse.status, 200);
  assert.doesNotMatch(await dataRoomScriptResponse.text(), /guardPage|RMRDCAuth/);
  const publicHero = fs.readFileSync(path.join(root, 'public', 'js', 'landing-hero.js'), 'utf8');
  assert.match(publicHero, /portal:'Raw Material Profiles'[^}]+href:'raw-materials\/index\.html'/);
  const publicPilotScript = fs.readFileSync(path.join(root, 'public', 'js', 'pilot-plants.js'), 'utf8');
  assert.match(publicPilotScript, /pilot-update-sector.*escapeHtml\(deal\?\.sector/);
  const intelligenceStyles = fs.readFileSync(path.join(root, 'css', 'intelligence.css'), 'utf8');
  const publicIntelligenceStyles = fs.readFileSync(path.join(root, 'public', 'css', 'intelligence.css'), 'utf8');
  assert.match(intelligenceStyles, /\.landing-services \.service-icon svg\{display:block;width:23px;height:23px\}/);
  assert.match(publicIntelligenceStyles, /\.landing-services \.service-icon svg\{display:block;width:23px;height:23px\}/);

  for (const filename of ['index.html', path.join('legacy-pages', 'index.html')]) {
    const homepage = fs.readFileSync(path.join(root, filename), 'utf8');
    const visualOrder = [
      'class="site-header landing-site-header"',
      'class="ri-hero',
      'id="portals"',
      'id="rd-pilot-updates"',
      'id="pilot-directory"',
      'id="featured-knowledge"',
      'id="full-knowledge-base"'
    ];
    let previousIndex = -1;
    for (const marker of visualOrder) {
      const index = homepage.indexOf(marker);
      assert.ok(index > previousIndex, `${filename} should place ${marker} in the requested order`);
      previousIndex = index;
    }
  }
  for (const filename of ['js/subscribe.js', 'public/js/subscribe.js']) {
    const subscribeScript = fs.readFileSync(path.join(root, filename), 'utf8');
    assert.match(subscribeScript, /rmrdcHomepageAlertPreferences/);
    assert.match(subscribeScript, /subEmailAlerts/);
    assert.match(subscribeScript, /subWhatsappAlerts/);
  }
});

test('landing hero transitions explain and link to each portal', async () => {
  const homepageResponse = await fetch(new URL('/', baseUrl));
  assert.equal(homepageResponse.status, 200);
  const homepage = await homepageResponse.text();
  const heroMarkup = homepage.match(/<section class="ri-hero[\s\S]*?<\/section>/)?.[0] || '';
  assert.ok(heroMarkup, 'homepage should include the rotating hero');
  assert.doesNotMatch(heroMarkup, /class="hero-buttons"|Sign in to User Dashboard|Browse research/);

  const response = await fetch(new URL('/js/landing-hero.js', baseUrl));
  assert.equal(response.status, 200);
  const heroScript = await response.text();
  const slides = heroScript.match(/\{ portal:'[^}]+\}/g) || [];
  const destinations = [
    ['User Dashboard', 'login.html?role=library_user'],
    ['Researcher Portal', 'login.html?role=researcher'],
    ['Investor Portal', 'login.html?role=investor'],
    ['Fabricator Portal', 'login.html?role=fabricator'],
    ['Raw Material Profiles', 'raw-materials/index.html'],
    ['AI Librarian', 'ai-librarian.html']
  ];

  assert.equal(slides.length, destinations.length);
  for (const [portal, href] of destinations) {
    const slide = slides.find(item => item.includes(`portal:'${portal}'`));
    assert.ok(slide, `hero should include a ${portal} slide`);
    assert.ok(slide.includes(`href:'${href}'`), `${portal} slide should open its portal`);
    const description = slide.match(/text:'([^']+)'/)?.[1] || '';
    assert.ok(description.length > 20 && description.length <= 110, `${portal} description should be concise`);
  }
  assert.match(heroScript, /portalLink\.href=s\.href/);
  assert.match(heroScript, /portalLink\.textContent=s\.action/);
  assert.match(heroScript, /portal:'Raw Material Profiles'[^}]+href:'raw-materials\/index\.html'/);
});

test('login page does not repeat the landing page portal chooser', async () => {
  const response = await fetch(new URL('/login.html', baseUrl));
  assert.equal(response.status, 200);
  const html = await response.text();

  assert.doesNotMatch(html, /id="portalChooser"/);
  assert.match(html, /id="loginForm"/);
});

test('registration portal is inherited from the landing-page choice', async () => {
  const response = await fetch(new URL('/subscribe.html?role=researcher', baseUrl));
  assert.equal(response.status, 200);
  const html = await response.text();

  assert.match(html, /id="userRole" name="userRole" type="hidden"/);
  assert.match(html, /id="selectedPortalName"/);
  assert.doesNotMatch(html, /Choose your portal|type="radio" name="userRole"/);
  assert.match(html, /aria-controls="interestMenu" aria-expanded="false"/);
});

test('AI Librarian uses the Netlify endpoint, keeps chat history, and lists File Search citations', async () => {
  const elements = new Map();
  const createElement = tagName => {
    const element = {
      tagName,
      className: '',
      children: [],
      handlers: {},
      attributes: {},
      value: '',
      disabled: false,
      classList: {
        add() {},
        remove() {},
        toggle() {}
      },
      append(...children) {
        this.children.push(...children);
      },
      focus() {},
      replaceChildren(...children) {
        this.children = children;
      },
      addEventListener(type, handler) {
        this.handlers[type] = handler;
      },
      setAttribute(name, value) {
        this.attributes[name] = value;
      },
      removeAttribute(name) {
        delete this.attributes[name];
      },
      querySelector(selector) {
        const isClass = selector.startsWith('.');
        const name = isClass ? selector.slice(1) : selector.toLowerCase();
        const visit = node => {
          for (const child of node.children || []) {
            if (isClass
              ? child.className?.split(/\s+/).includes(name)
              : child.tagName?.toLowerCase() === name) return child;
            const nested = visit(child);
            if (nested) return nested;
          }
          return null;
        };
        return visit(this);
      }
    };
    return element;
  };
  const getElementById = id => {
    if (!elements.has(id)) elements.set(id, createElement(id));
    return elements.get(id);
  };
  const chatForm = getElementById('aiChatForm');
  const sendButton = createElement('button');
  chatForm.querySelector = () => sendButton;
  const questionInput = getElementById('aiChatInput');
  const outputTypeFilter = getElementById('aiOutputTypeFilter');
  const yearFilter = getElementById('aiYearFilter');
  questionInput.value = '  cassava processing  ';
  const savedChatHistory = new Map();
  const recommenderEvents = [];
  const invocations = [];
  const answer = 'Cassava processing is documented in the RMRDC File Search Store.';
  const citations = [{ index: 1, title: 'RMRDC File Search Report', uri: 'https://example.org/report.pdf' }];
  const browserFetch = async (url, options) => {
    if (url === '/.netlify/functions/ai-librarian') {
      assert.equal(options.method, 'POST');
      assert.equal(options.headers['Content-Type'], 'application/json');
      assert.equal(options.headers.apikey, undefined);
      assert.equal(options.headers.Authorization, undefined);
      invocations.push({ url, options });
      return {
        ok: true,
        status: 200,
        async json() { return { answer, citations }; }
      };
    }

    throw new Error(`Unexpected fetch URL: ${url}`);
  };
  const document = {
    getElementById,
    createElement,
    createTextNode(text) {
      return { textContent: text };
    }
  };
  const window = {
    localStorage: {
      getItem(key) {
        return savedChatHistory.get(key) || null;
      },
      setItem(key, value) {
        savedChatHistory.set(key, value);
      }
    },
    RMRDCHybridRecommender: {
      async logMentionEvent(question, eventType) {
        recommenderEvents.push({ question, eventType });
      }
    },
    db: {
      auth: {
        getSession() {
          throw new Error('The public assistant must not check for a login session.');
        }
      },
      functions: {
        invoke() {
          throw new Error('The AI Librarian must use fetch to preserve response streaming.');
        }
      }
    },
    location: { href: `${baseUrl}/ai-librarian.html` }
  };

  vm.runInNewContext(aiAssistantScript, {
    document,
    window,
    URL,
    console,
    fetch: browserFetch
  });

  await chatForm.handlers.submit({ preventDefault() {} });

  assert.equal(invocations[0].url, '/.netlify/functions/ai-librarian');
  assert.deepEqual(JSON.parse(invocations[0].options.body), { question: 'cassava processing' });
  assert.deepEqual(recommenderEvents[0], { question: 'cassava processing', eventType: 'ask_librarian' });
  const links = [];
  const visit = node => {
    for (const child of node.children || []) {
      if (child.tagName === 'a') links.push(child);
      visit(child);
    }
  };
  visit(getElementById('chatMessages'));
  assert.ok(links.some(link => link.textContent === 'RMRDC File Search Report'));
  const savedHistory = JSON.parse(savedChatHistory.get('rmrdc-ai-librarian-history-v1'));
  assert.equal(savedHistory.sessions[0].title, 'cassava processing');
  assert.equal(savedHistory.sessions[0].messages[2].text, answer);
  assert.equal(savedHistory.sessions[0].messages[2].groundingMetadata.groundingChunks[0].retrievedContext.title, 'RMRDC File Search Report');

  getElementById('aiNewChatBtn').handlers.click();
  assert.equal(getElementById('chatMessages').children.length, 1, 'starting a new chat clears only the active transcript');
  const previousChat = getElementById('aiChatHistory').children.find(button => button.textContent === 'cassava processing');
  assert.ok(previousChat, 'saved conversations are listed in history');
  previousChat.handlers.click();
  const restoredLinks = [];
  const visitRestored = node => {
    for (const child of node.children || []) {
      if (child.tagName === 'a') restoredLinks.push(child);
      visitRestored(child);
    }
  };
  visitRestored(getElementById('chatMessages'));
  assert.ok(restoredLinks.some(link => link.textContent === 'RMRDC File Search Report'), 'restoring a chat restores File Search citations');

  questionInput.value = 'more research';
  outputTypeFilter.value = 'Research report';
  yearFilter.value = '2024';
  await chatForm.handlers.submit({ preventDefault() {} });
  assert.deepEqual(recommenderEvents[1], { question: 'more research', eventType: 'ask_librarian' });
  const secondRequest = JSON.parse(invocations[1].options.body);
  assert.equal(secondRequest.question, 'more research');
  assert.equal(secondRequest.tempFile, undefined, 'removing the PDF stops sending it with chat questions');
  assert.equal(secondRequest.filters.outputType, 'Research report');
  assert.equal(secondRequest.filters.year, 2024);
});

test('Netlify PDF upload function validates files and keeps the Gemini key server-side', async () => {
  const originalFetch = global.fetch;
  const originalApiKey = process.env.GEMINI_API_KEY;
  let requestUrl;
  let requestOptions;
  process.env.GEMINI_API_KEY = 'test-gemini-key';
  global.fetch = async (url, options) => {
    requestUrl = url;
    requestOptions = options;
    return {
      ok: true,
      status: 200,
      headers: {
        get(name) {
          return name.toLowerCase() === 'x-goog-upload-url'
            ? 'https://generativelanguage.googleapis.com/upload/v1beta/files?session=test'
            : null;
        }
      }
    };
  };

  try {
    const invalidType = await startPdfUpload.handler({
      httpMethod: 'POST',
      body: JSON.stringify({ name: 'notes.txt', size: 10, mimeType: 'text/plain' })
    });
    assert.equal(invalidType.statusCode, 400);

    const tooLarge = await startPdfUpload.handler({
      httpMethod: 'POST',
      body: JSON.stringify({ name: 'notes.pdf', size: 50 * 1024 * 1024 + 1, mimeType: 'application/pdf' })
    });
    assert.equal(tooLarge.statusCode, 400);
    assert.equal(requestUrl, undefined, 'invalid files must not initiate an upload');

    const result = await startPdfUpload.handler({
      httpMethod: 'POST',
      body: JSON.stringify({ name: 'notes.pdf', size: 2048, mimeType: 'application/pdf' })
    });
    const response = JSON.parse(result.body);
    assert.equal(result.statusCode, 200);
    assert.equal(response.uploadUrl, 'https://generativelanguage.googleapis.com/upload/v1beta/files?session=test');
    assert.equal(requestUrl, 'https://generativelanguage.googleapis.com/upload/v1beta/files');
    assert.equal(requestOptions.headers['x-goog-api-key'], 'test-gemini-key');
    assert.deepEqual(JSON.parse(requestOptions.body), { file: { display_name: 'notes.pdf' } });
    assert.doesNotMatch(result.body, /test-gemini-key/);
  } finally {
    global.fetch = originalFetch;
    if (originalApiKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalApiKey;
  }
});

test('Netlify admin Gemini endpoints enforce staff roles and keep the API key server-side', async () => {
  const originalFetch = global.fetch;
  const originalEnv = {
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GEMINI_FILE_SEARCH_STORE_NAME: process.env.GEMINI_FILE_SEARCH_STORE_NAME,
    RMRDC_STORE_ID: process.env.RMRDC_STORE_ID,
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY
  };
  const outboundRequests = [];
  let profileRole = 'admin';
  let isPaidPublication = false;
  process.env.GEMINI_API_KEY = 'test-gemini-key';
  process.env.GEMINI_FILE_SEARCH_STORE_NAME = 'fileSearchStores/store-123';
  process.env.RMRDC_STORE_ID = 'fileSearchStores/store-123';
  process.env.SUPABASE_URL = 'https://supabase.test';
  process.env.SUPABASE_ANON_KEY = 'test-anon-key';
  global.fetch = async (url, options) => {
    outboundRequests.push({ url: String(url), options });
    if (String(url).endsWith('/auth/v1/user')) {
      return {
        ok: true,
        status: 200,
        async json() { return { id: 'user-123' }; }
      };
    }
    if (String(url).includes('/rest/v1/profiles?')) {
      return {
        ok: true,
        status: 200,
        async json() { return [{ role: profileRole }]; }
      };
    }
    if (String(url).includes('/rest/v1/publications?')) {
      return {
        ok: true,
        status: 200,
        async json() {
          return [{
            id: '12345678-1234-1234-1234-123456789012',
            title: 'RMRDC Research Report',
            is_paid: isPaidPublication,
            storage_type: isPaidPublication ? 'private' : 'public',
            publication_format: 'pdf',
            type: 'Research report',
            year: 2024,
            research_areas: ['Agriculture']
          }];
        }
      };
    }
    if (options.method === 'DELETE') {
      return { ok: true, status: 200, async json() { return {}; } };
    }
    return {
      ok: true,
      status: 200,
      headers: {
        get(name) {
          return name.toLowerCase() === 'x-goog-upload-url'
            ? 'https://generativelanguage.googleapis.com/upload/v1beta/files?session=admin'
            : null;
        }
      }
    };
  };

  const event = {
    httpMethod: 'POST',
    headers: { authorization: 'Bearer test-admin-token' },
    body: JSON.stringify({
      publicationId: '12345678-1234-1234-1234-123456789012',
      title: 'RMRDC Research Report',
      size: 12_000,
      mimeType: 'application/pdf',
      outputType: 'Research report',
      year: 2024
    })
  };

  try {
    const missingAuth = await startAdminGeminiUpload.handler({ ...event, headers: {} });
    assert.equal(missingAuth.statusCode, 401);
    assert.equal(outboundRequests.length, 0);

    profileRole = 'viewer';
    const forbidden = await startAdminGeminiUpload.handler(event);
    assert.equal(forbidden.statusCode, 403);
    assert.equal(outboundRequests.some(request => request.url.includes('uploadToFileSearchStore')), false);

    profileRole = 'editor';
    const startResult = await startAdminGeminiUpload.handler(event);
    assert.equal(startResult.statusCode, 200);
    assert.equal(JSON.parse(startResult.body).uploadUrl, 'https://generativelanguage.googleapis.com/upload/v1beta/files?session=admin');
    const uploadRequest = outboundRequests.find(request => request.url.includes('uploadToFileSearchStore'));
    assert.equal(uploadRequest.url, 'https://generativelanguage.googleapis.com/upload/v1beta/fileSearchStores/store-123:uploadToFileSearchStore');
    assert.equal(uploadRequest.options.headers['x-goog-api-key'], 'test-gemini-key');
    assert.equal(uploadRequest.options.headers['X-Goog-Upload-Protocol'], 'resumable');
    assert.equal(uploadRequest.options.headers['X-Goog-Upload-Command'], 'start');
    assert.equal(uploadRequest.options.headers['X-Goog-Upload-Header-Content-Length'], '12000');
    assert.deepEqual(JSON.parse(uploadRequest.options.body), {
      display_name: 'RMRDC Research Report',
      custom_metadata: [
        { key: 'visibility', string_value: 'public' },
        { key: 'sector', string_value: 'Agriculture' },
        { key: 'doc_type', string_value: 'Research report' },
        { key: 'outputType', string_value: 'Research report' },
        { key: 'year', numeric_value: 2024 }
      ]
    });
    assert.doesNotMatch(startResult.body, /test-gemini-key/);

    isPaidPublication = true;
    const privatePublicationResult = await startAdminGeminiUpload.handler(event);
    assert.equal(privatePublicationResult.statusCode, 403);
    assert.equal(outboundRequests.filter(request => request.url.includes('uploadToFileSearchStore')).length, 1);
    isPaidPublication = false;

    const temporaryEvent = {
      ...event,
      body: JSON.stringify({
        title: 'Public RMRDC Research Report',
        size: 12_000,
        mimeType: 'application/pdf',
        publicVisibility: true,
        price: 0
      })
    };
    const temporaryResult = await startAdminGeminiFileUpload.handler(temporaryEvent);
    assert.equal(temporaryResult.statusCode, 200);
    assert.doesNotMatch(temporaryResult.body, /test-gemini-key/);
    const temporaryRequest = outboundRequests.find(request =>
      request.url.startsWith('https://generativelanguage.googleapis.com/upload/v1beta/files?key=')
    );
    assert.ok(temporaryRequest);
    assert.equal(temporaryRequest.options.headers['X-Goog-Upload-Header-Content-Type'], 'application/pdf');
    assert.deepEqual(JSON.parse(temporaryRequest.options.body), {
      file: { display_name: 'Public RMRDC Research Report' }
    });
    const privateTemporaryResult = await startAdminGeminiFileUpload.handler({
      ...temporaryEvent,
      body: JSON.stringify({
        title: 'Locked investor model',
        size: 12_000,
        mimeType: 'application/pdf',
        publicVisibility: false,
        price: 0
      })
    });
    assert.equal(privateTemporaryResult.statusCode, 403);

    const invalidDelete = await deleteAdminGeminiDocument.handler({
      ...event,
      body: JSON.stringify({ geminiDocumentName: 'fileSearchStores/another-store/documents/doc-1' })
    });
    assert.equal(invalidDelete.statusCode, 400);
    const validDelete = await deleteAdminGeminiDocument.handler({
      ...event,
      body: JSON.stringify({ geminiDocumentName: 'fileSearchStores/store-123/documents/doc-1' })
    });
    assert.equal(validDelete.statusCode, 200);
    const deleteRequest = outboundRequests.find(request => request.options.method === 'DELETE');
    assert.equal(deleteRequest.url, 'https://generativelanguage.googleapis.com/v1beta/fileSearchStores/store-123/documents/doc-1?force=true');
    assert.equal(deleteRequest.options.headers['x-goog-api-key'], 'test-gemini-key');
    assert.doesNotMatch(validDelete.body, /test-gemini-key/);
  } finally {
    global.fetch = originalFetch;
    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
});

test('admin browser uploads use a JWT for session creation and never send a Gemini key', async () => {
  const calls = [];
  const file = { type: 'application/pdf', size: 1000 };
  const window = {
    db: {
      auth: {
        async getSession() {
          return { data: { session: { access_token: 'test-admin-token' } }, error: null };
        }
      }
    }
  };
  const browserFetch = async (url, options) => {
    calls.push({ url, options });
    if (url === '/.netlify/functions/start-admin-gemini-upload') {
      return {
        ok: true,
        status: 200,
        async json() { return { uploadUrl: 'https://generativelanguage.googleapis.com/upload/v1beta/files?session=admin' }; }
      };
    }
    if (url === '/.netlify/functions/start-admin-gemini-file-upload') {
      return {
        ok: true,
        status: 200,
        async json() { return { uploadUrl: 'https://generativelanguage.googleapis.com/upload/v1beta/files?session=temporary' }; }
      };
    }
    if (String(url).includes('session=temporary')) {
      return {
        ok: true,
        status: 200,
        async json() { return { file: { uri: 'https://generativelanguage.googleapis.com/v1beta/files/temp-file-1', mimeType: 'application/pdf' } }; }
      };
    }
    return {
      ok: true,
      status: 200,
      async json() { return { document: { name: 'fileSearchStores/store-123/documents/doc-1' } }; }
    };
  };
  vm.runInNewContext(adminGeminiScript, { window, fetch: browserFetch, URL, File, console });

  const documentName = await window.RMRDCAdminGemini.upload(file, {
    publicationId: '12345678-1234-1234-1234-123456789012',
    title: 'RMRDC Research Report',
    outputType: 'Research report',
    year: 2024
  });
  assert.equal(documentName, 'fileSearchStores/store-123/documents/doc-1');
  assert.equal(calls.length, 2);
  assert.equal(calls[0].options.headers.Authorization, 'Bearer test-admin-token');
  assert.deepEqual(JSON.parse(calls[0].options.body), {
    publicationId: '12345678-1234-1234-1234-123456789012',
    title: 'RMRDC Research Report',
    size: 1000,
    mimeType: 'application/pdf',
    outputType: 'Research report',
    year: 2024
  });
  assert.equal(calls[1].options.body, file);
  assert.equal(calls[1].options.headers['X-Goog-Upload-Offset'], '0');
  assert.equal(calls[1].options.headers['X-Goog-Upload-Command'], 'upload, finalize');
  assert.equal(calls[1].options.headers['x-goog-api-key'], undefined);

  const stagedFile = await window.RMRDCAdminGemini.uploadTemporaryDocument(file, {
    title: 'Public RMRDC Research Report',
    publicVisibility: true,
    price: 0
  });
  assert.equal(stagedFile.fileUri, 'https://generativelanguage.googleapis.com/v1beta/files/temp-file-1');
  assert.equal(stagedFile.mimeType, 'application/pdf');
  assert.equal(calls[2].url, '/.netlify/functions/start-admin-gemini-file-upload');
  assert.equal(JSON.parse(calls[2].options.body).publicVisibility, true);
  assert.equal(calls[3].options.headers['x-goog-api-key'], undefined);
});

test('Netlify AI Librarian uses public File Search, citations, cache, and IP limits', async () => {
  const { createHandler } = await import(pathToFileURL(path.join(root, 'netlify', 'functions', 'ai-librarian.mjs')).href);
  const originalKey = process.env.GEMINI_API_KEY;
  const originalStore = process.env.RMRDC_STORE_ID;
  process.env.GEMINI_API_KEY = 'test-gemini-key';
  process.env.RMRDC_STORE_ID = 'fileSearchStores/rmrdccasknowledgebase-g7u1i3c279ez';
  const calls = [];
  let currentTime = 1_900_000_000_000;
  const handler = createHandler({
    now: () => currentTime,
    createClient(apiKey) {
      assert.equal(apiKey, 'test-gemini-key');
      return {
        models: {
          async generateContent(request) {
            calls.push(request);
            return {
              text: 'RMRDC evidence-backed answer.',
              candidates: [{
                groundingMetadata: {
                  groundingChunks: [{
                    retrievedContext: {
                      title: 'RMRDC Public Report',
                      uri: 'https://example.org/rmrdc-report.pdf'
                    }
                  }]
                }
              }]
            };
          }
        }
      };
    }
  });
  const event = question => ({
    httpMethod: 'POST',
    headers: { 'x-nf-client-connection-ip': '198.51.100.87' },
    body: JSON.stringify({ question })
  });

  try {
    const first = await handler(event('What does the report say?'));
    assert.equal(first.statusCode, 200);
    assert.equal(JSON.parse(first.body).citations[0].title, 'RMRDC Public Report');
    assert.equal(calls[0].model, 'gemini-2.5-flash');
    assert.equal(calls[0].config.tools[0].fileSearch.fileSearchStoreNames[0], process.env.RMRDC_STORE_ID);
    assert.equal(calls[0].config.tools[0].fileSearch.metadataFilter, "visibility = 'public'");
    assert.match(calls[0].config.systemInstruction, /Nigeria/);

    const cacheHit = await handler(event('What does the report say?'));
    assert.equal(cacheHit.statusCode, 200);
    assert.equal(cacheHit.headers['X-RMRDC-Cache'], 'hit');
    assert.equal(calls.length, 1);

    for (let index = 0; index < 13; index += 1) {
      const allowed = await handler(event(`Distinct question ${index}`));
      assert.equal(allowed.statusCode, 200);
    }
    const limited = await handler(event('One more distinct question'));
    assert.equal(limited.statusCode, 429);
    assert.ok(Number(limited.headers['Retry-After']) > 0);

    currentTime += 60 * 60 * 1_000;
    const afterReset = await handler(event('A new question after reset'));
    assert.equal(afterReset.statusCode, 200);
  } finally {
    if (originalKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalKey;
    if (originalStore === undefined) delete process.env.RMRDC_STORE_ID;
    else process.env.RMRDC_STORE_ID = originalStore;
  }
});

test('Admin PDF extraction blocks restricted names and only indexes public PDFs', async () => {
  const { createHandler, handler: netlifyHandler } = await import(pathToFileURL(path.join(root, 'netlify', 'functions', 'admin-extract-pdf.mjs')).href);
  assert.equal(typeof netlifyHandler, 'function');
  const originalKey = process.env.GEMINI_API_KEY;
  const originalStore = process.env.RMRDC_STORE_ID;
  process.env.GEMINI_API_KEY = 'test-gemini-key';
  process.env.RMRDC_STORE_ID = 'fileSearchStores/rmrdccasknowledgebase-g7u1i3c279ez';
  const calls = { files: 0, index: 0, generation: 0 };
  const fields = {
    title: 'RMRDC Technology',
    sector: 'Agriculture',
    capex_range: 'Up to ₦100M',
    feedstock_state: 'Kano',
    deal_structure: 'Licensing',
    academic_abstract: 'An evidence-grounded research abstract.',
    investor_brief: '- CapEx is documented; ROI is not reported.',
    fabricator_notes: 'The document lists a grinder and cassava feedstock.'
  };
  const handler = await createHandler({
    authorize: async () => ({ user: { id: 'admin-1' } }),
    createClient() {
      return {
        files: {
          async upload() {
            calls.files += 1;
            return { uri: 'https://generativelanguage.googleapis.com/v1beta/files/staged-pdf', mimeType: 'application/pdf' };
          }
        },
        fileSearchStores: {
          async uploadToFileSearchStore(request) {
            calls.index += 1;
            assert.equal(request.fileSearchStoreName, process.env.RMRDC_STORE_ID);
            assert.deepEqual(request.config.customMetadata, [{ key: 'visibility', stringValue: 'public' }]);
            return { done: true, response: { documentName: 'fileSearchStores/store/documents/public-pdf' } };
          }
        },
        operations: { async get() { throw new Error('Already-complete uploads must not be polled.'); } },
        models: {
          async generateContent(request) {
            calls.generation += 1;
            assert.equal(request.model, 'gemini-2.5-flash-lite');
            assert.equal(request.config.responseMimeType, 'application/json');
            assert.deepEqual(request.config.responseSchema.properties.capex_range.enum, [
              'Up to ₦100M', '₦100M–₦150M', 'Over ₦150M', 'N/A'
            ]);
            return { text: JSON.stringify(fields) };
          }
        }
      };
    }
  });
  async function uploadEvent(filename, isPublic) {
    const form = new FormData();
    form.append('file', new Blob(['%PDF-1.7\npublic test PDF'], { type: 'application/pdf' }), filename);
    form.append('is_public', String(isPublic));
    const request = new Request('https://rmrdc.test/.netlify/functions/admin-extract-pdf', {
      method: 'POST',
      body: form
    });
    const body = Buffer.from(await request.arrayBuffer()).toString('base64');
    return {
      httpMethod: 'POST',
      headers: {
        authorization: 'Bearer test-admin-token',
        'content-type': request.headers.get('content-type'),
        'content-length': String(Buffer.byteLength(body))
      },
      isBase64Encoded: true,
      body
    };
  }

  try {
    const blocked = await handler(await uploadEvent('investor_data_room_assay.pdf', true));
    assert.equal(blocked.statusCode, 403);
    assert.equal(calls.files, 0);

    const privateResult = await handler(await uploadEvent('internal-publication.pdf', false));
    assert.equal(privateResult.statusCode, 200);
    assert.equal(JSON.parse(privateResult.body).indexedPublic, false);
    assert.equal(calls.index, 0);

    const publicResult = await handler(await uploadEvent('public-report.pdf', true));
    assert.equal(publicResult.statusCode, 200);
    assert.equal(JSON.parse(publicResult.body).fields.capex_range, 'Up to ₦100M');
    assert.equal(JSON.parse(publicResult.body).fileSearchDocumentName, 'fileSearchStores/store/documents/public-pdf');
    assert.equal(calls.index, 1);
    assert.equal(calls.files, 2);
    assert.equal(calls.generation, 2);
  } finally {
    if (originalKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = originalKey;
    if (originalStore === undefined) delete process.env.RMRDC_STORE_ID;
    else process.env.RMRDC_STORE_ID = originalStore;
  }
});

test('AI Librarian is the consistent public-facing name', async () => {
  const response = await fetch(new URL('/ai-librarian.html', baseUrl));
  assert.equal(response.status, 200);
  const html = await response.text();

  assert.match(html, /<title>AI Librarian \| RMRDC Research Intelligence<\/title>/);
  assert.match(html, /Chat with AI Librarian/);
  assert.match(html, /Ask AI Librarian/);
  assert.doesNotMatch(html, /AI Research Assistant|AI Assistant/);
});

test('publication viewer AI Librarian chat is public and branded consistently', async () => {
  const response = await fetch(new URL('/viewer.html', baseUrl));
  assert.equal(response.status, 200);
  const html = await response.text();

  assert.match(html, /Chat with AI Librarian/);
  assert.doesNotMatch(viewerScript, /auth\.getSession\(\)|Please sign in to use the AI/);
});

test('selected portal login copy and registration links match the chosen workspace', () => {
  const loginHtml = fs.readFileSync(path.join(root, 'login.html'), 'utf8');
  assert.doesNotMatch(loginHtml, /class="auth-welcome"|RMRDC\s*•\s*NIGERIA|loginWelcome(?:Title|Description)/);
  for (const authScript of [
    fs.readFileSync(path.join(root, 'js', 'user-auth.js'), 'utf8'),
    fs.readFileSync(path.join(root, 'public', 'js', 'user-auth.js'), 'utf8')
  ]) {
    assert.doesNotMatch(authScript, /Discover research-backed opportunities and manage your investment interests/);
    assert.doesNotMatch(authScript, /Access your saved publications, research interests and library updates/);
    assert.doesNotMatch(authScript, /Find technology opportunities and manage fabrication collaboration requests/);
  }
  const portals = [
    ['library_user', 'User Dashboard', 'Sign in to your dashboard', 'subscribe.html?tab=register&role=library_user'],
    ['researcher', 'Researcher Portal', 'Sign in to your researcher portal', 'researcher-register.html'],
    ['investor', 'Investor Portal', 'Sign in to your investor portal', 'subscribe.html?tab=register&role=investor'],
    ['fabricator', 'Fabricator Portal', 'Sign in to your fabricator portal', 'subscribe.html?tab=register&role=fabricator']
  ];

  for (const [role, name, title, registerHref] of portals) {
    const { document, elements } = createLoginPage(`?role=${role}`);
    assert.equal(elements.get('loginTitle').textContent, title);
    assert.ok(elements.get('loginSystemName').textContent.includes(name.split(' ')[0]));
    assert.equal(elements.get('loginPanel').hidden, false);
    assert.equal(elements.get('registerLink').href, registerHref);
    assert.equal(document.title, `${name} Sign In | RMRDC`);
  }
});

test('protected portal routes open the matching portal sign-in experience', () => {
  const protectedPortals = [
    ['researcher', 'researcher-portal.html'],
    ['investor', 'investor-portal.html'],
    ['fabricator', 'fabricator-portal.html'],
    ['library_user', 'library-user-portal.html']
  ];

  for (const [role, route] of protectedPortals) {
    const { elements } = createLoginPage(`?next=${encodeURIComponent(`/${route}`)}`);
    assert.equal(elements.get('loginTitle').textContent, {
      researcher: 'Sign in to your researcher portal',
      investor: 'Sign in to your investor portal',
      fabricator: 'Sign in to your fabricator portal',
      library_user: 'Sign in to your dashboard'
    }[role]);
  }
});

test('signing in from the researcher portal hands off to account routing', async () => {
  const { elements, window } = createLoginPage('?role=researcher');
  elements.get('loginEmail').value = 'researcher@example.org';
  elements.get('loginPassword').value = 'example-password';

  await elements.get('loginForm').handlers.submit({ preventDefault() {} });

  assert.equal(window.routeAfterLoginCalled, true);
});

test('an unselected login returns to the landing page portal chooser', () => {
  const { elements, window } = createLoginPage('');

  assert.equal(elements.get('loginPanel').hidden, true);
  assert.equal(window.location.redirectedTo, 'index.html#portals');
});

test('authenticated redirects replace login history to avoid back-button loops', async () => {
  for (const script of platformAuthScripts) {
    const { location: adminLocation, functionCalls: adminCalls } = await getPlatformRedirect(script, 'admin', '/admin/index.html');
    assert.equal(adminLocation.replaced, 'admin/index.html');
    assert.deepEqual(adminCalls, ['send-welcome-email']);

    const { location: researcherLocation, functionCalls: researcherCalls } = await getPlatformRedirect(script, 'researcher', '/researcher-portal.html');
    assert.equal(researcherLocation.replaced, '/researcher-portal.html');
    assert.deepEqual(researcherCalls, ['send-welcome-email']);
  }
});

test('unknown routes return 404', async () => {
  const response = await fetch(new URL('/missing-page-for-smoke-test.html', baseUrl));
  assert.equal(response.status, 404);
});

test('raw-material trade API rejects invalid HS codes and reporting years', async () => {
  const badCode = await fetch(new URL('/api/raw-materials/trade?hs_code=25abc00&year=2023', baseUrl));
  assert.equal(badCode.status, 400);
  assert.match((await badCode.json()).error, /2–6 digit HS commodity code/);
  const badYear = await fetch(new URL('/api/raw-materials/trade?hs_code=250700&year=not-a-year', baseUrl));
  assert.equal(badYear.status, 400);
  assert.match((await badYear.json()).error, /complete reporting year/);
});

test('hybrid recommender stores private embeddings and blends all three match signals', () => {
  assert.match(hybridRecommenderMigration, /create extension if not exists vector/i);
  assert.match(hybridRecommenderMigration, /content_embedding vector\(768\)/i);
  assert.match(hybridRecommenderMigration, /interest_embedding vector\(768\)/i);
  assert.match(hybridRecommenderMigration, /using hnsw \(content_embedding vector_cosine_ops\)/i);
  assert.match(hybridRecommenderMigration, /using hnsw \(interest_embedding vector_cosine_ops\)/i);
  assert.match(hybridRecommenderMigration, /0\.40 \* case when explicit_weight/i);
  assert.match(hybridRecommenderMigration, /0\.35 \* content_match/i);
  assert.match(hybridRecommenderMigration, /0\.25 \* collaborative_match/i);
  assert.match(hybridRecommenderMigration, /portal_role in \('user', 'researcher', 'investor', 'fabricator'\)/i);
  assert.match(hybridRecommenderMigration, /alter table public\.technology_embeddings enable row level security/i);
  assert.match(hybridRecommenderMigration, /grant execute on function public\.get_recommendations\(uuid, text, int\) to authenticated, service_role/i);
});

test('approval and catalogue import generate recommendation distributions only for approved records', () => {
  const currentAdminPage = fs.readFileSync(
    path.join(root, 'admin', 'technology-opportunities.html'),
    'utf8'
  );
  const adminPage = fs.readFileSync(
    path.join(root, 'legacy-pages', 'admin', 'technology-opportunities.html'),
    'utf8'
  );
  const supabaseConfig = fs.readFileSync(path.join(root, 'supabase', 'config.toml'), 'utf8');
  const deploymentWorkflow = fs.readFileSync(path.join(root, '.github', 'workflows', 'deploy.yml'), 'utf8');
  const sendEmailAlert = fs.readFileSync(path.join(root, 'supabase', 'functions', 'send-email-alert', 'index.ts'), 'utf8');
  assert.match(approvalFunction, /Only RMRDC staff can process approved technologies/);
  assert.match(approvalFunction, /opportunity\.visibility !== "approved"/);
  assert.match(approvalFunction, /typeof opportunity\.technology_id === "string"/);
  assert.match(approvalFunction, /embedContent/);
  assert.match(approvalFunction, /distribute_technology_recommendations/);
  assert.match(approvalFunction, /functions\/v1\/send-email-alert/);
  assert.match(approvalFunction, /Patent No\./);
  assert.match(approvalFunction, /CapEx/);
  assert.match(sendEmailAlert, /Deno\.env\.get\("RESEND_API_KEY"\)/);
  assert.match(sendEmailAlert, /Deno\.env\.get\("RESEND_FROM_EMAIL"\)/);
  assert.match(sendEmailAlert, /https:\/\/api\.resend\.com\/emails/);
  assert.match(sendEmailAlert, /Deno\.env\.get\("SUPABASE_SERVICE_ROLE_KEY"\)/);
  assert.match(sendEmailAlert, /token\.length !== serviceKey\.length/);
  assert.match(approvalFunction, /technology_recommendation_alert/);
  assert.match(approvalFunction, /graph\.facebook\.com\/v20\.0/);
  assert.match(approvalFunction, /channel_status/);
  assert.match(currentAdminPage, /functions\.invoke\('on-technology-approved'/);
  assert.match(adminPage, /functions\.invoke\('on-technology-approved'/);
  assert.match(adminPage, /data-action="reprocess"/);
  assert.match(staticCatalogueImporter, /functions\.invoke\('on-technology-approved'/);
  assert.match(staticCatalogueImporter, /fetch\('\/api\/rmrdc-pilot-data'/);
  assert.match(staticCatalogueImporter, /pilotData\?\.pilotDeals\?\.length !== 6/);
  assert.match(staticCatalogueImporter, /pilotData\?\.patentCatalog\?\.length !== 40/);
  assert.match(supabaseConfig, /\[functions\.on-technology-approved\]\s*verify_jwt = true/);
  assert.match(supabaseConfig, /\[functions\.send-email-alert\]\s*verify_jwt = true/);
  assert.match(deploymentWorkflow, /on-technology-approved/);
  assert.match(deploymentWorkflow, /send-email-alert/);
});

test('portal recommender saves role-specific preferences and records relevant activity', () => {
  for (const role of ['user', 'researcher', 'investor', 'fabricator']) {
    assert.ok(hybridRecommenderScript.includes(`${role}: "${role}"`));
  }
  assert.match(hybridRecommenderScript, /rpc\("get_recommendations"/);
  assert.match(hybridRecommenderScript, /rpc\("get_recommendation_options"/);
  assert.match(hybridRecommenderScript, /from\("user_preferences"\)\s*\.update/);
  assert.match(hybridRecommenderScript, /from\("user_events"\)\.insert/);
  assert.match(hybridRecommenderScript, /name="phone"/);
  assert.match(hybridRecommenderScript, /rpc\("save_recommender_delivery_preferences"/);
  assert.match(hybridRecommenderScript, /p_whatsapp_enabled/);
  assert.match(hybridRecommenderScript, /"open_data_room".*"bookmark".*"ask_librarian".*"bid_interest"/);
  assert.match(aiAssistantScript, /logMentionEvent\(question, 'ask_librarian'\)/);

  for (const page of [
    'investor-portal.html',
    'fabricator-portal.html',
    'researcher-portal.html',
    'library-user-portal.html'
  ]) {
    const html = fs.readFileSync(path.join(root, 'legacy-pages', page), 'utf8');
    assert.match(html, /personalized-recommendations\.js/);
  }
  const investorPortal = fs.readFileSync(path.join(root, 'legacy-pages', 'investor-portal.html'), 'utf8');
  assert.doesNotMatch(investorPortal, /CAS Intelligence Alerts|id="cas-alerts"|id="matches"/);
  assert.match(hybridRecommenderScript, /Your account alerts/);
});

test('admin publication metadata lookup, summary generation, and indexing workflow are wired', () => {
  const adminScript = fs.readFileSync(path.join(root, 'public', 'js', 'admin.js'), 'utf8');
  const editScript = fs.readFileSync(path.join(root, 'admin', 'js', 'edit-publication.js'), 'utf8');
  const adminPage = fs.readFileSync(path.join(root, 'admin', 'index.html'), 'utf8');
  const deployedAdminPage = fs.readFileSync(path.join(root, 'legacy-pages', 'admin', 'index.html'), 'utf8');
  const deployedEditPage = fs.readFileSync(path.join(root, 'legacy-pages', 'admin', 'edit-publication.html'), 'utf8');
  const deployedOpportunitiesPage = fs.readFileSync(path.join(root, 'legacy-pages', 'admin', 'technology-opportunities.html'), 'utf8');
  const opportunitiesPage = fs.readFileSync(path.join(root, 'admin', 'technology-opportunities.html'), 'utf8');
  const uploadUpgrade = fs.readFileSync(path.join(root, 'sql', 'SUPABASE_PUBLICATION_UPLOAD_UPGRADE.sql'), 'utf8');
  const profileFunction = fs.readFileSync(path.join(root, 'supabase', 'functions', 'generate-publication-profile', 'index.ts'), 'utf8');
  const deploymentWorkflow = fs.readFileSync(path.join(root, '.github', 'workflows', 'deploy.yml'), 'utf8');

  const lookup = adminScript.slice(adminScript.indexOf('async function lookupIsbnMetadata'), adminScript.indexOf('isbnLookupBtn?.addEventListener'));
  assert.ok(lookup.indexOf('fetchOpenLibraryByIsbn') < lookup.indexOf('fetchGoogleBooksByIsbn'));
  assert.ok(lookup.indexOf('fetchCrossrefByDoi') < lookup.indexOf('fetchOpenAlexByDoi'));
  assert.ok(lookup.indexOf('fetchOpenAlexByDoi') < lookup.indexOf('fetchSemanticScholarByDoi'));
  assert.ok(lookup.indexOf('fetchOpenAlexByIssn') < lookup.indexOf('fetchCrossrefJournalByIssn'));
  assert.match(adminScript, /function normalizeDoiInput/);
  assert.match(adminScript, /htmlToLookupText/);
  assert.match(adminScript, /if \(field && !field\.value\.trim\(\) && value != null/);

  for (const field of ['issn', 'publisher', 'journal', 'volume', 'issue', 'pages', 'language']) {
    assert.match(adminPage, new RegExp(`id="${field}"`));
    assert.match(deployedAdminPage, new RegExp(`id="${field}"`));
    assert.match(adminScript, new RegExp(`\\b${field}: document\\.getElementById\\('${field}'\\)`));
    assert.match(editScript, new RegExp(`\\b${field},`));
    assert.match(uploadUpgrade, new RegExp(`add column if not exists ${field} text`, 'i'));
  }
  assert.match(deployedAdminPage, /id="metadataIdentifier"/);
  assert.match(deployedAdminPage, /id="generatePublicationSummaryBtn"/);
  assert.match(deployedAdminPage, /id="replacePublicationSummaryBtn"/);
  assert.match(deployedAdminPage, /href="#bulletins" data-admin-section="bulletins"/);
  assert.doesNotMatch(deployedAdminPage, /menu-toggle-v2|id="settings"|data-section="bulletins"/);
  assert.match(deployedEditPage, /src="\.\.\/js\/edit-publication\.js"/);
  assert.ok(fs.existsSync(path.join(root, 'public', 'js', 'edit-publication.js')));
  assert.match(editScript, /await indexOnePublication\(data\.id\)/);
  assert.match(editScript, /indexingWarning/);
  assert.doesNotMatch(deployedOpportunitiesPage, /Request review is not available here yet|data-review=/i);
  assert.match(adminScript, /publicationForm\.dataset\.uploading === 'true'/);
  for (const stage of ['Uploading PDF...', 'Saving metadata...', 'Indexing for AI Librarian...', 'Done.']) {
    assert.ok(adminScript.includes(stage), `Missing upload progress stage: ${stage}`);
  }
  assert.match(adminScript, /generatePublicationSummary\(true\)/);
  assert.match(adminScript, /window\.confirm\('Replace the current Abstract and Key findings/);
  assert.match(adminPage, /id="replacePublicationSummaryBtn"[^>]*>Replace all/);
  assert.match(profileFunction, /thinkingBudget: 0/);
  assert.match(profileFunction, /thinkingLevel: "low"/);
  assert.match(profileFunction, /temperature: 0\.2/);
  assert.match(profileFunction, /key_takeaways/);
  assert.match(profileFunction, /metadataEvidence\(metadata\)/);
  assert.match(deploymentWorkflow, /generate-publication-profile/);
  assert.match(deploymentWorkflow, /index-publication/);
  assert.doesNotMatch(opportunitiesPage, /future admin workflow|>Review<\/button>/i);
  assert.doesNotMatch(adminPage, /disabled\s*\/>\s*(?:Public library|PDF flipbook|Targeted email)/i);
});

test('Super Admin account management is protected and wired for promotion and invitations', () => {
  const adminScript = fs.readFileSync(path.join(root, 'public', 'js', 'admin.js'), 'utf8');
  const adminPage = fs.readFileSync(path.join(root, 'admin', 'index.html'), 'utf8');
  const deployedAdminPage = fs.readFileSync(path.join(root, 'legacy-pages', 'admin', 'index.html'), 'utf8');
  const managementFunction = fs.readFileSync(path.join(root, 'supabase', 'functions', 'manage-admin-users', 'index.ts'), 'utf8');
  const migration = fs.readFileSync(path.join(root, 'sql', 'SUPABASE_SUPER_ADMIN_UPGRADE.sql'), 'utf8');
  const resetPage = fs.readFileSync(path.join(root, 'legacy-pages', 'reset-password.html'), 'utf8');
  const deploymentWorkflow = fs.readFileSync(path.join(root, '.github', 'workflows', 'deploy.yml'), 'utf8');

  for (const page of [adminPage, deployedAdminPage]) {
    assert.match(page, /data-admin-section="adminAccess"/);
    assert.match(page, /id="adminInviteForm"/);
    assert.match(page, /id="adminAccountsTable"/);
  }
  assert.match(adminScript, /functions\.invoke\('manage-admin-users'/);
  assert.match(adminScript, /adminCanManageAdmins/);
  assert.match(managementFunction, /auth\.getUser\(token\)/);
  assert.match(managementFunction, /from\("super_admins"\)/);
  assert.match(managementFunction, /inviteUserByEmail/);
  assert.match(managementFunction, /set_managed_admin_role/);
  assert.match(managementFunction, /reset-password\.html/);
  assert.match(migration, /revoke all on public\.super_admins.*authenticated/i);
  assert.match(migration, /set search_path = pg_catalog, public/i);
  assert.match(migration, /previous_role/);
  assert.match(resetPage, /'PASSWORD_RECOVERY','SIGNED_IN'/);
  assert.match(deploymentWorkflow, /manage-admin-users/);
});

test('investor annual access uses authenticated Paystack verification and server-side entitlements', () => {
  const subscriptionFunction = fs.readFileSync(
    path.join(root, 'supabase', 'functions', 'investor-subscription', 'index.ts'),
    'utf8'
  );
  const subscriptionMigration = fs.readFileSync(
    path.join(root, 'supabase', 'migrations', '20261227181000_investor_paystack_subscription.sql'),
    'utf8'
  );
  const subscriptionUi = fs.readFileSync(path.join(root, 'public', 'js', 'subscription-ui.js'), 'utf8');
  const config = fs.readFileSync(path.join(root, 'supabase', 'config.toml'), 'utf8');
  const deploymentWorkflow = fs.readFileSync(path.join(root, '.github', 'workflows', 'deploy.yml'), 'utf8');

  assert.match(subscriptionFunction, /const AMOUNT_KOBO = 2_500_000/);
  assert.match(subscriptionFunction, /profile\?\.role !== "investor"/);
  assert.match(subscriptionFunction, /isMatchingSuccessfulPayment\(transaction, AMOUNT_KOBO, CURRENCY, user\.email \|\| ""\)/);
  assert.match(subscriptionFunction, /activate_investor_subscription/);
  assert.match(subscriptionMigration, /revoke insert, update, delete on public\.platform_subscriptions from anon, authenticated/i);
  assert.match(subscriptionMigration, /interval '1 year'/i);
  assert.match(subscriptionMigration, /auth\.role\(\) is distinct from 'service_role'/i);
  assert.match(subscriptionUi, /₦25,000/);
  assert.match(subscriptionUi, /functions\.invoke\("investor-subscription"/);
  assert.match(subscriptionUi, /subscription_payment/);
  assert.match(config, /\[functions\.investor-subscription\]\s*verify_jwt = true/);
  assert.match(deploymentWorkflow, /investor-subscription/);
});

test('deployed admin pages and their workflow scripts are served', async () => {
  if (process.env.SMOKE_SKIP_NEXT_SERVER === '1') return;
  const adminResponse = await fetch(`${baseUrl}/admin/index.html`);
  assert.equal(adminResponse.status, 200);
  const adminHtml = await adminResponse.text();
  assert.match(adminHtml, /id="metadataIdentifier"/);
  assert.match(adminHtml, /id="generatePublicationSummaryBtn"/);
  assert.match(adminHtml, /id="uploadBtn"/);

  const editResponse = await fetch(`${baseUrl}/admin/edit-publication.html`);
  assert.equal(editResponse.status, 200);
  assert.match(await editResponse.text(), /src="\.\.\/js\/edit-publication\.js"/);

  for (const asset of [
    '/js/admin.js',
    '/js/admin-gemini.js',
    '/js/edit-publication.js',
    '/js/document-intelligence.js',
    '/js/document-registration.js',
    '/js/technology-workflow-alerts.js',
    '/css/admin-dashboard.css'
  ]) {
    const response = await fetch(`${baseUrl}${asset}`);
    assert.equal(response.status, 200, `Expected ${asset} to be publicly served`);
  }
});
