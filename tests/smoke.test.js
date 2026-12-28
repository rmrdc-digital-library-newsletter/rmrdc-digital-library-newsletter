const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const authScript = fs.readFileSync(path.join(root, 'public', 'js', 'user-auth.js'), 'utf8');
const aiAssistantScript = fs.readFileSync(path.join(root, 'public', 'js', 'ai-librarian.js'), 'utf8');
const adminGeminiScript = fs.readFileSync(path.join(root, 'public', 'js', 'admin-gemini.js'), 'utf8');
const viewerScript = fs.readFileSync(path.join(root, 'public', 'js', 'viewer.js'), 'utf8');
const startPdfUpload = require(path.join(root, 'netlify', 'functions', 'start-pdf-upload.js'));
const startAdminGeminiUpload = require(path.join(root, 'netlify', 'functions', 'start-admin-gemini-upload.js'));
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
  assert.match(html, /<a href="#portals">Sign In<\/a>/, 'header sign-in should scroll to portal selection');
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

test('AI Librarian streams answers without sign-in and links recommendations to sources', async () => {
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
  const invocations = [];
  const uploadFile = { name: 'my-research.pdf', type: 'application/pdf', size: 1024 };
  const uploadCalls = [];
  const source = { publication_id: 'publication-1', title: 'Cassava Processing', page: 3 };
  const groundingMetadata = {
    groundingChunks: [{ retrievedContext: { title: 'RMRDC File Search Report', uri: 'https://example.org/report.pdf' } }]
  };
  const modelText = JSON.stringify({
    answer: 'Cassava processing is covered in this record [S1].',
    recommendations: ['Review the processing methods in the linked record [S1].']
  });
  const browserFetch = async (url, options) => {
    uploadCalls.push({ url, options });
    if (url === 'https://test-project.supabase.co/functions/v1/ai-librarian') {
      invocations.push({ url, options });
      assert.equal(options.method, 'POST');
      assert.equal(options.headers.apikey, 'test-anon-key');
      assert.equal(options.headers.Authorization, 'Bearer test-anon-key');
      const requestBody = JSON.parse(options.body);
      if (invocations.length === 1) {
        assert.deepEqual(requestBody, {
          question: 'cassava processing',
          userFile: {
            uri: 'https://generativelanguage.googleapis.com/v1beta/files/pdf-123',
            name: uploadFile.name,
            mimeType: 'application/pdf'
          }
        });
      } else {
        assert.deepEqual(requestBody, {
          question: 'more research',
          filters: { outputType: 'Research report', year: 2024 }
        });
      }

      const fragments = [modelText.slice(0, 19), modelText.slice(19, 51), modelText.slice(51)];
      const events = fragments.map((text, index) => {
        const candidate = { content: { parts: [{ text }] } };
        if (index === fragments.length - 1) candidate.groundingMetadata = groundingMetadata;
        return new TextEncoder().encode(`data: ${JSON.stringify({ candidates: [candidate] })}\n\n`);
      });
      let nextEvent = 0;
      return {
        ok: true,
        status: 200,
        headers: {
          get(name) {
            if (name.toLowerCase() === 'content-type') return 'text/event-stream';
            if (name.toLowerCase() === 'x-rmrdc-sources') return encodeURIComponent(JSON.stringify([source]));
            return null;
          }
        },
        body: {
          getReader() {
            return {
              async read() {
                if (nextEvent >= events.length) return { done: true };
                return { done: false, value: events[nextEvent++] };
              }
            };
          }
        }
      };
    }

    if (url === '/.netlify/functions/start-pdf-upload') {
      assert.equal(options.method, 'POST');
      assert.equal(options.headers['Content-Type'], 'application/json');
      assert.deepEqual(JSON.parse(options.body), {
        name: uploadFile.name,
        size: uploadFile.size,
        mimeType: uploadFile.type
      });
      return {
        ok: true,
        status: 200,
        async json() {
          return { uploadUrl: 'https://generativelanguage.googleapis.com/upload/v1beta/files?session=test' };
        }
      };
    }

    assert.equal(url, 'https://generativelanguage.googleapis.com/upload/v1beta/files?session=test');
    assert.equal(options.method, 'POST');
    assert.equal(options.body, uploadFile, 'upload must send the raw File');
    assert.equal(options.headers['X-Goog-Upload-Offset'], '0');
    assert.equal(options.headers['X-Goog-Upload-Command'], 'upload, finalize');
    assert.equal(options.headers['x-goog-api-key'], undefined, 'the browser must not receive the API key');
    return {
      ok: true,
      status: 200,
      async json() {
        return {
          file: {
            uri: 'https://generativelanguage.googleapis.com/v1beta/files/pdf-123',
            mimeType: 'application/pdf',
            displayName: uploadFile.name,
            state: 'ACTIVE'
          }
        };
      }
    };
  };
  const document = {
    getElementById,
    createElement,
    createTextNode(text) {
      return { textContent: text };
    }
  };
  const window = {
    APP_CONFIG: {
      SUPABASE_URL: 'https://test-project.supabase.co',
      SUPABASE_ANON_KEY: 'test-anon-key'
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

  const pdfInput = getElementById('aiPdfInput');
  pdfInput.files = [uploadFile];
  vm.runInNewContext(aiAssistantScript, {
    document,
    window,
    URL,
    TextDecoder: require('node:util').TextDecoder,
    console,
    fetch: browserFetch
  });
  pdfInput.handlers.change();
  await new Promise(resolve => setTimeout(resolve, 0));

  assert.equal(uploadCalls.length, 2);
  assert.equal(getElementById('aiPdfStatus').className, 'ai-pdf-status is-ready');
  const attachedPill = getElementById('aiPdfStatus').children.find(child => child.className === 'ai-pdf-file-pill');
  assert.equal(attachedPill.children[0].textContent, uploadFile.name);

  await chatForm.handlers.submit({ preventDefault() {} });

  assert.equal(invocations[0].url, 'https://test-project.supabase.co/functions/v1/ai-librarian');
  const links = [];
  const visit = node => {
    for (const child of node.children || []) {
      if (child.tagName === 'a') links.push(child);
      visit(child);
    }
  };
  visit(getElementById('chatMessages'));
  assert.ok(links.some(link => link.textContent === '[S1]' && link.href.includes('publication-1#page/3')));
  assert.ok(links.some(link => link.textContent.includes('Cassava Processing')));
  assert.ok(links.some(link => link.textContent === 'RMRDC File Search Report'));
  assert.ok(links.filter(link => link.textContent === '[S1]').length >= 2, 'recommendation citations should link to their sources');

  const removeButton = attachedPill.children[1];
  removeButton.handlers.click();
  questionInput.value = 'more research';
  outputTypeFilter.value = 'Research report';
  yearFilter.value = '2024';
  await chatForm.handlers.submit({ preventDefault() {} });
  const secondRequest = JSON.parse(invocations[1].options.body);
  assert.equal(secondRequest.question, 'more research');
  assert.equal(secondRequest.userFile, undefined, 'removing the PDF stops sending it with chat questions');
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
    SUPABASE_URL: process.env.SUPABASE_URL,
    SUPABASE_ANON_KEY: process.env.SUPABASE_ANON_KEY
  };
  const outboundRequests = [];
  let profileRole = 'admin';
  process.env.GEMINI_API_KEY = 'test-gemini-key';
  process.env.GEMINI_FILE_SEARCH_STORE_NAME = 'fileSearchStores/store-123';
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
        { key: 'outputType', string_value: 'Research report' },
        { key: 'year', numeric_value: 2024 }
      ]
    });
    assert.doesNotMatch(startResult.body, /test-gemini-key/);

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
    return {
      ok: true,
      status: 200,
      async json() { return { document: { name: 'fileSearchStores/store-123/documents/doc-1' } }; }
    };
  };
  vm.runInNewContext(adminGeminiScript, { window, fetch: browserFetch, URL, File, console });

  const documentName = await window.RMRDCAdminGemini.upload(file, {
    title: 'RMRDC Research Report',
    outputType: 'Research report',
    year: 2024
  });
  assert.equal(documentName, 'fileSearchStores/store-123/documents/doc-1');
  assert.equal(calls.length, 2);
  assert.equal(calls[0].options.headers.Authorization, 'Bearer test-admin-token');
  assert.deepEqual(JSON.parse(calls[0].options.body), {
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
  const portals = [
    ['library_user', 'User Dashboard', 'Sign in to your dashboard', 'subscribe.html?tab=register&role=library_user'],
    ['researcher', 'Researcher Portal', 'Sign in to your researcher portal', 'researcher-register.html'],
    ['investor', 'Investor Portal', 'Sign in to your investor portal', 'subscribe.html?tab=register&role=investor'],
    ['fabricator', 'Fabricator Portal', 'Sign in to your fabricator portal', 'subscribe.html?tab=register&role=fabricator']
  ];

  for (const [role, name, title, registerHref] of portals) {
    const { document, elements } = createLoginPage(`?role=${role}`);
    assert.equal(elements.get('loginWelcomeTitle').textContent, name);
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
    assert.equal(elements.get('loginWelcomeTitle').textContent, {
      researcher: 'Researcher Portal',
      investor: 'Investor Portal',
      fabricator: 'Fabricator Portal',
      library_user: 'User Dashboard'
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
