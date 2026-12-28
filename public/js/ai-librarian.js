const chatMessages = document.getElementById('chatMessages');
const chatForm = document.getElementById('aiChatForm');
const chatInput = document.getElementById('aiChatInput');
const chatSendButton = chatForm?.querySelector('button[type="submit"], button:not([type])');
const pdfInput = document.getElementById('aiPdfInput');
const attachPdfButton = document.getElementById('aiAttachPdfBtn');
const pdfStatus = document.getElementById('aiPdfStatus');
const outputTypeFilter = document.getElementById('aiOutputTypeFilter');
const yearFilter = document.getElementById('aiYearFilter');
const chatHistory = document.getElementById('aiChatHistory');
const chatHistoryStatus = document.getElementById('aiChatHistoryStatus');
const newChatButton = document.getElementById('aiNewChatBtn');
const MAX_PDF_SIZE = 15 * 1024 * 1024;
const GEMINI_API_HOST = 'generativelanguage.googleapis.com';
const CHAT_HISTORY_KEY = 'rmrdc-ai-librarian-history-v1';
const CHAT_WELCOME = 'Hello, I’m AI Librarian. Ask about a technology, raw material, research area, publication or sector. I’ll answer from available RMRDC sources, suggest useful next steps, and link you to the records behind my answer.';
const MAX_CHAT_SESSIONS = 12;
const MAX_CHAT_MESSAGES = 30;
let attachedUserFile = null;
let uploadingPdf = false;
let chatSessions = [];
let activeChatId = '';
let requestInProgress = false;

function publicationUrl(source) {
  const page = Number(source.page);
  return new URL(`viewer.html?id=${encodeURIComponent(source.publication_id)}${page > 0 ? `#page/${Math.floor(page)}` : ''}`, window.location.href).href;
}

function setPdfStatus(message, state = '', file = attachedUserFile) {
  if (!pdfStatus) return;
  pdfStatus.replaceChildren();
  pdfStatus.className = `ai-pdf-status${state ? ` is-${state}` : ''}`;
  if (message) {
    const text = document.createElement('span');
    text.textContent = message;
    pdfStatus.append(text);
  }
  if (!file) return;

  const pill = document.createElement('span');
  pill.className = 'ai-pdf-file-pill';
  const filename = document.createElement('span');
  const displayName = file.displayName || file.name;
  filename.textContent = displayName;
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.textContent = '×';
  remove.setAttribute('aria-label', `Remove ${displayName}`);
  remove.addEventListener('click', () => {
    attachedUserFile = null;
    if (pdfInput) pdfInput.value = '';
    setPdfStatus('PDF removed.');
  });
  pill.append(filename, remove);
  pdfStatus.append(pill);
}

function isGoogleFileUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' &&
      url.hostname === GEMINI_API_HOST &&
      !url.username &&
      !url.password;
  } catch {
    return false;
  }
}

async function responseJson(response) {
  try {
    return await response.json();
  } catch {
    return {};
  }
}

async function uploadPdf(file) {
  if ((file.type && file.type !== 'application/pdf') || !file.name.toLowerCase().endsWith('.pdf')) {
    setPdfStatus('Choose a PDF file to attach.', 'error');
    return;
  }
  if (!Number.isSafeInteger(file.size) || file.size <= 0 || file.size > MAX_PDF_SIZE) {
    setPdfStatus('PDF files must be larger than 0 bytes and no larger than 15 MB.', 'error');
    return;
  }

  uploadingPdf = true;
  if (attachPdfButton) attachPdfButton.disabled = true;
  if (chatSendButton) chatSendButton.disabled = true;
  setPdfStatus(`Uploading ${file.name}…`, 'uploading');
  try {
    const config = window.APP_CONFIG || {};
    if (!window.db || !config.SUPABASE_URL || !config.SUPABASE_ANON_KEY) {
      throw new Error('PDF upload is not configured. Please try again later.');
    }
    const formData = new FormData();
    formData.append('action', 'upload_temp_pdf');
    formData.append('file', file, file.name);
    const baseUrl = config.SUPABASE_URL.replace(/\/+$/, '');
    const uploadResponse = await fetch(`${baseUrl}/functions/v1/ai-librarian`, {
      method: 'POST',
      headers: {
        apikey: config.SUPABASE_ANON_KEY,
        Authorization: `Bearer ${config.SUPABASE_ANON_KEY}`
      },
      body: formData
    });
    const uploadResult = await responseJson(uploadResponse);
    if (!uploadResponse.ok) {
      if (uploadResponse.status === 429 || uploadResponse.status === 503) {
        throw new Error('PDF upload is busy right now. Please try again shortly.');
      }
      throw new Error(uploadResult.error || 'The PDF could not be uploaded. Please try again.');
    }

    if (!isGoogleFileUrl(uploadResult.fileUri) || uploadResult.mimeType !== 'application/pdf' || !uploadResult.displayName) {
      throw new Error('The upload service returned invalid PDF details.');
    }

    attachedUserFile = {
      fileUri: uploadResult.fileUri,
      mimeType: uploadResult.mimeType,
      displayName: uploadResult.displayName
    };
    setPdfStatus('PDF ready for chat.', 'ready');
  } catch (error) {
    console.error('PDF upload failed:', error);
    setPdfStatus(error instanceof Error ? error.message : 'PDF upload failed. Please try again.', 'error');
  } finally {
    uploadingPdf = false;
    if (attachPdfButton) attachPdfButton.disabled = false;
    if (chatSendButton) chatSendButton.disabled = false;
  }
}

attachPdfButton?.addEventListener('click', () => {
  if (pdfInput) {
    pdfInput.value = '';
    pdfInput.click();
  }
});
pdfInput?.addEventListener('change', () => {
  const file = pdfInput.files?.[0];
  if (file) void uploadPdf(file);
});

function appendInline(parent, text, sources = []) {
  const pattern = /(\[S\d+\]|\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
  let start = 0;
  for (const match of text.matchAll(pattern)) {
    parent.append(document.createTextNode(text.slice(start, match.index)));
    const token = match[0];
    const citation = token.match(/^\[S(\d+)\]$/);
    if (citation) {
      const source = sources[Number(citation[1]) - 1];
      if (source?.publication_id && source?.title) {
        const link = document.createElement('a');
        link.className = 'ai-citation';
        link.href = publicationUrl(source);
        link.textContent = token;
        link.target = '_blank';
        link.rel = 'noopener';
        parent.append(link);
      } else {
        parent.append(document.createTextNode(token));
      }
      start = match.index + token.length;
      continue;
    }
    const element = document.createElement(token.startsWith('**') ? 'strong' : token.startsWith('`') ? 'code' : 'em');
    element.textContent = token.startsWith('**') ? token.slice(2, -2) : token.slice(1, -1);
    parent.append(element);
    start = match.index + token.length;
  }
  parent.append(document.createTextNode(text.slice(start)));
}

function renderAnswer(container, text, sources = []) {
  container.replaceChildren();
  let paragraph = [];
  let list = null;
  const flushParagraph = () => {
    if (!paragraph.length) return;
    const element = document.createElement('p');
    appendInline(element, paragraph.join(' '), sources);
    container.append(element);
    paragraph = [];
  };
  const closeList = () => { if (list) { container.append(list); list = null; } };

  for (const line of String(text || '').split(/\r?\n/)) {
    const value = line.trim();
    if (!value) { flushParagraph(); closeList(); continue; }
    const heading = value.match(/^#{1,3}\s+(.+)$/);
    if (heading) {
      flushParagraph(); closeList();
      const element = document.createElement('h3');
      appendInline(element, heading[1], sources);
      container.append(element);
      continue;
    }
    const item = value.match(/^(?:[-*]\s+|\d+[.)]\s+)(.+)$/);
    if (item) {
      flushParagraph();
      const ordered = /^\d+[.)]\s+/.test(value);
      if (!list || list.tagName.toLowerCase() !== (ordered ? 'ol' : 'ul')) {
        closeList();
        list = document.createElement(ordered ? 'ol' : 'ul');
      }
      const element = document.createElement('li');
      appendInline(element, item[1], sources);
      list.append(element);
      continue;
    }
    closeList();
    paragraph.push(value);
  }
  flushParagraph();
  closeList();
}

function renderRecommendations(container, recommendations, sources = []) {
  if (!Array.isArray(recommendations) || !recommendations.length) return;
  const section = document.createElement('section');
  section.className = 'ai-answer-recommendations';
  const heading = document.createElement('strong');
  heading.textContent = 'Recommended next steps';
  const list = document.createElement('ul');
  recommendations.slice(0, 3).forEach(recommendation => {
    if (typeof recommendation !== 'string' || !recommendation.trim()) return;
    const item = document.createElement('li');
    appendInline(item, recommendation.trim(), sources);
    list.append(item);
  });
  if (!list.children.length) return;
  section.append(heading, list);
  container.append(section);
}

function renderRelatedPublications(container, sources = []) {
  const seen = new Set();
  const publications = sources.filter(source => {
    if (!source?.publication_id || !source?.title || seen.has(source.publication_id)) return false;
    seen.add(source.publication_id);
    return true;
  }).slice(1, 5);
  if (!publications.length) return;

  const section = document.createElement('section');
  section.className = 'ai-answer-recommendations ai-related-publications';
  const heading = document.createElement('strong');
  heading.textContent = 'Related publications to explore';
  const list = document.createElement('ul');
  publications.forEach(source => {
    const item = document.createElement('li');
    const link = document.createElement('a');
    link.href = publicationUrl(source);
    link.textContent = `${source.title}${source.year ? ` (${source.year})` : ''}`;
    link.target = '_blank';
    link.rel = 'noopener';
    item.append(link);
    list.append(item);
  });
  section.append(heading, list);
  container.append(section);
}

function renderSources(sources) {
  const sourceList = document.createElement('div');
  sourceList.className = 'ai-answer-sources';
  const sourceHeading = document.createElement('strong');
  sourceHeading.textContent = 'Sources';
  sourceList.append(sourceHeading);
  sources.forEach(source => {
    if (!source?.publication_id || !source?.title) return;
    const sourceLink = document.createElement('a');
    const page = Number(source.page);
    sourceLink.href = publicationUrl(source);
    sourceLink.textContent = `${source.title}${source.year ? `, ${source.year}` : ''}${page > 0 ? ` - p. ${Math.floor(page)}` : ' - Research Intelligence Profile'}`;
    sourceLink.target = '_blank';
    sourceLink.rel = 'noopener';
    sourceList.append(sourceLink);
  });
  return sourceList.querySelector('a') ? sourceList : null;
}

function renderFileSearchSources(groundingMetadata) {
  const chunks = groundingMetadata?.groundingChunks;
  if (!Array.isArray(chunks) || !chunks.length) return null;
  const items = [];
  const seen = new Set();
  chunks.forEach(chunk => {
    const source = chunk?.retrievedContext || chunk?.web || {};
    const title = source.title || source.documentName || source.uri || '';
    if (!title || seen.has(title)) return;
    seen.add(title);
    const item = document.createElement('li');
    let safeExternalUrl = '';
    try {
      const url = new URL(source.uri);
      if (url.protocol === 'https:' && !url.hostname.endsWith('googleapis.com')) safeExternalUrl = url.href;
    } catch {}
    if (safeExternalUrl) {
      const link = document.createElement('a');
      link.href = safeExternalUrl;
      link.textContent = title;
      link.target = '_blank';
      link.rel = 'noopener';
      item.append(link);
    } else {
      item.textContent = title;
    }
    items.push(item);
  });
  if (!items.length) return null;

  const sourceList = document.createElement('div');
  sourceList.className = 'ai-answer-sources ai-file-search-sources';
  const heading = document.createElement('strong');
  heading.textContent = 'RMRDC File Search citations';
  const list = document.createElement('ul');
  list.append(...items);
  sourceList.append(heading, list);
  return sourceList;
}

function addMessage(role, text, sources = [], options = {}) {
  const message = document.createElement('article');
  message.className = `chat-bubble ${role}`;
  const heading = document.createElement('strong');
  heading.textContent = role === 'assistant' ? 'AI Librarian' : 'You';
  message.append(heading);

  if (role === 'assistant') {
    const answer = document.createElement('div');
    answer.className = 'ai-answer-text';
    renderAnswer(answer, text, sources);
    renderRecommendations(answer, options.recommendations || [], sources);
    renderRelatedPublications(answer, sources);
    message.append(answer);
  } else {
    const paragraph = document.createElement('p');
    paragraph.textContent = text;
    message.append(paragraph);
  }

  const sourceList = renderSources(sources);
  if (sourceList) message.append(sourceList);
  const fileSearchSources = renderFileSearchSources(options.groundingMetadata);
  if (fileSearchSources) message.append(fileSearchSources);
  if (options.error) message.classList.add('error');

  chatMessages.append(message);
  chatMessages.scrollTop = chatMessages.scrollHeight;
  const record = {
    role,
    text,
    sources,
    recommendations: options.recommendations || [],
    groundingMetadata: options.groundingMetadata || null,
    error: Boolean(options.error)
  };
  message.historyRecord = record;
  if (options.persist !== false) {
    const session = getActiveChat();
    if (session) {
      session.messages.push(record);
      if (role === 'user' && session.title === 'New chat') {
        session.title = text.trim().slice(0, 54) || 'New chat';
      }
      session.updatedAt = Date.now();
      persistChatHistory();
    }
  }
  return message;
}

function normalizePublication(source) {
  if (!source || typeof source !== 'object' || typeof source.publication_id !== 'string' || typeof source.title !== 'string') return null;
  return {
    publication_id: source.publication_id,
    title: source.title.slice(0, 500),
    author: typeof source.author === 'string' ? source.author.slice(0, 300) : '',
    year: source.year || '',
    page: Number(source.page) || null,
    evidence_type: typeof source.evidence_type === 'string' ? source.evidence_type.slice(0, 100) : ''
  };
}

function normalizeGroundingMetadata(metadata) {
  const chunks = metadata?.groundingChunks;
  if (!Array.isArray(chunks)) return null;
  return {
    groundingChunks: chunks.slice(0, 20).map(chunk => {
      const source = chunk?.retrievedContext || chunk?.web || {};
      return {
        retrievedContext: {
          title: String(source.title || source.documentName || source.uri || '').slice(0, 500),
          uri: typeof source.uri === 'string' ? source.uri.slice(0, 2048) : ''
        }
      };
    })
  };
}

function normalizeChatMessage(message) {
  if (!message || !['assistant', 'user'].includes(message.role) || typeof message.text !== 'string') return null;
  return {
    role: message.role,
    text: message.text.slice(0, 12000),
    sources: Array.isArray(message.sources) ? message.sources.map(normalizePublication).filter(Boolean).slice(0, 8) : [],
    recommendations: Array.isArray(message.recommendations)
      ? message.recommendations.filter(item => typeof item === 'string').map(item => item.slice(0, 1200)).slice(0, 3)
      : [],
    groundingMetadata: normalizeGroundingMetadata(message.groundingMetadata),
    error: Boolean(message.error)
  };
}

function createChatSession() {
  return {
    id: `chat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    title: 'New chat',
    updatedAt: Date.now(),
    messages: [{ role: 'assistant', text: CHAT_WELCOME, sources: [], recommendations: [], groundingMetadata: null, error: false }]
  };
}

function getActiveChat() {
  return chatSessions.find(session => session.id === activeChatId) || null;
}

function showChatHistoryStatus(message) {
  if (chatHistoryStatus) chatHistoryStatus.textContent = message;
}

function renderChatHistory() {
  if (!chatHistory) return;
  chatHistory.replaceChildren();
  const orderedSessions = [...chatSessions].sort((a, b) => b.updatedAt - a.updatedAt);
  orderedSessions.forEach(session => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = `ai-chat-history-item${session.id === activeChatId ? ' active' : ''}`;
    button.textContent = session.title || 'New chat';
    button.disabled = requestInProgress;
    if (session.id === activeChatId) button.setAttribute('aria-current', 'page');
    button.addEventListener('click', () => {
      if (requestInProgress || session.id === activeChatId) return;
      activeChatId = session.id;
      renderTranscript();
      renderChatHistory();
      persistChatHistory();
    });
    chatHistory.append(button);
  });
  if (newChatButton) newChatButton.disabled = requestInProgress;
}

function persistChatHistory() {
  try {
    const activeSession = getActiveChat();
    if (activeSession) activeSession.messages = activeSession.messages.slice(-MAX_CHAT_MESSAGES);
    chatSessions = chatSessions
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, MAX_CHAT_SESSIONS);
    if (!chatSessions.some(session => session.id === activeChatId)) activeChatId = chatSessions[0]?.id || '';
    const savedSessions = chatSessions.map(session => ({
      ...session,
      messages: session.messages.map(normalizeChatMessage).filter(Boolean)
    }));
    window.localStorage.setItem(CHAT_HISTORY_KEY, JSON.stringify({ activeChatId, sessions: savedSessions }));
    showChatHistoryStatus('');
  } catch (error) {
    console.warn('Could not save AI Librarian chat history:', error);
    showChatHistoryStatus('Chat history could not be saved in this browser.');
  }
  renderChatHistory();
}

function renderTranscript() {
  const session = getActiveChat();
  if (!session || !chatMessages) return;
  chatMessages.replaceChildren();
  session.messages.forEach(entry => {
    addMessage(entry.role, entry.text, entry.sources, {
      persist: false,
      recommendations: entry.recommendations,
      groundingMetadata: entry.groundingMetadata,
      error: entry.error
    });
  });
}

function initializeChatHistory() {
  try {
    const stored = window.localStorage.getItem(CHAT_HISTORY_KEY);
    if (stored) {
      const parsed = JSON.parse(stored);
      if (Array.isArray(parsed.sessions)) {
        chatSessions = parsed.sessions
          .filter(session => session && typeof session.id === 'string' && Array.isArray(session.messages))
          .map(session => ({
            id: session.id,
            title: typeof session.title === 'string' ? session.title.slice(0, 80) : 'New chat',
            updatedAt: Number(session.updatedAt) || Date.now(),
            messages: session.messages.map(normalizeChatMessage).filter(Boolean).slice(-MAX_CHAT_MESSAGES)
          }))
          .slice(0, MAX_CHAT_SESSIONS);
        activeChatId = typeof parsed.activeChatId === 'string' ? parsed.activeChatId : '';
      }
    }
  } catch (error) {
    console.warn('Could not load AI Librarian chat history:', error);
    showChatHistoryStatus('Saved chat history could not be loaded.');
  }
  if (!getActiveChat()) {
    const session = createChatSession();
    chatSessions.unshift(session);
    activeChatId = session.id;
  }
  renderTranscript();
  persistChatHistory();
}

function startNewChat() {
  if (requestInProgress) return;
  const session = createChatSession();
  chatSessions.unshift(session);
  activeChatId = session.id;
  attachedUserFile = null;
  if (pdfInput) pdfInput.value = '';
  setPdfStatus('');
  renderTranscript();
  persistChatHistory();
  chatInput.focus();
}

function partialJsonString(source, key) {
  const marker = new RegExp(`"${key}"\\s*:\\s*"`);
  const match = marker.exec(source);
  if (!match) return null;

  let value = '';
  for (let index = match.index + match[0].length; index < source.length; index += 1) {
    const character = source[index];
    if (character === '"') return value;
    if (character !== '\\') {
      value += character;
      continue;
    }

    const escaped = source[index + 1];
    if (!escaped) break;
    const simpleEscapes = { '"': '"', '\\': '\\', '/': '/', b: '\b', f: '\f', n: '\n', r: '\r', t: '\t' };
    if (Object.prototype.hasOwnProperty.call(simpleEscapes, escaped)) {
      value += simpleEscapes[escaped];
      index += 1;
    } else if (escaped === 'u') {
      const code = source.slice(index + 2, index + 6);
      if (!/^[\da-f]{4}$/i.test(code)) break;
      value += String.fromCharCode(parseInt(code, 16));
      index += 5;
    } else {
      break;
    }
  }
  return value;
}

async function askAILibrarian(question, tempFile, filters = {}, answerElement) {
  if (!window.db) throw new Error('AI Librarian is temporarily unavailable.');
  const config = window.APP_CONFIG || {};
  if (!config.SUPABASE_URL || !config.SUPABASE_ANON_KEY) {
    throw new Error('AI Librarian is not configured. Please try again later.');
  }
  const body = { question };
  if (tempFile) body.tempFile = tempFile;
  if (filters.outputType || filters.year) body.filters = filters;

  const baseUrl = config.SUPABASE_URL.replace(/\/+$/, '');
  const response = await fetch(`${baseUrl}/functions/v1/ai-librarian`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: config.SUPABASE_ANON_KEY,
      Authorization: `Bearer ${config.SUPABASE_ANON_KEY}`
    },
    body: JSON.stringify(body)
  });
  if (!response.ok) {
    const errorBody = await responseJson(response);
    throw new Error(errorBody.error || 'AI Librarian is temporarily unavailable. Please try again.');
  }

  if (response.headers.get('Content-Type')?.includes('application/json')) {
    const data = await response.json();
    if (data.error) throw new Error(data.error);
    if (!data?.answer) throw new Error('AI Librarian is temporarily unavailable. Please try again.');
    return data;
  }

  if (!response.body || !answerElement) {
    throw new Error('AI Librarian could not start a response stream. Please try again.');
  }
  const encodedSources = response.headers.get('X-RMRDC-Sources');
  const sources = encodedSources ? JSON.parse(decodeURIComponent(encodedSources)) : [];
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let modelText = '';
  let visibleAnswer = '';
  let hasVisibleAnswer = false;
  let groundingMetadata = null;

  const processEvent = event => {
    const data = event.split(/\r?\n/)
      .filter(line => line.startsWith('data:'))
      .map(line => line.slice(5).replace(/^ /, ''))
      .join('\n');
    if (!data || data === '[DONE]') return;

    let payload;
    try {
      payload = JSON.parse(data);
    } catch {
      throw new Error('AI Librarian returned an invalid response stream.');
    }
    if (payload.error) {
      throw new Error(typeof payload.error === 'string' ? payload.error : payload.error.message || 'AI Librarian could not complete your request.');
    }

    const candidate = payload.candidates?.[0];
    if (candidate?.groundingMetadata) groundingMetadata = candidate.groundingMetadata;
    const text = candidate?.content?.parts
      ?.filter(part => !part.thought && typeof part.text === 'string')
      .map(part => part.text)
      .join('') || '';
    if (!text) return;

    modelText += text;
    const partialAnswer = partialJsonString(modelText, 'answer');
    if (partialAnswer === null) return;
    if (!hasVisibleAnswer) {
      answerElement.replaceChildren();
      hasVisibleAnswer = true;
    }
    if (partialAnswer.startsWith(visibleAnswer)) {
      const addition = partialAnswer.slice(visibleAnswer.length);
      if (addition) answerElement.append(document.createTextNode(addition));
    } else {
      answerElement.textContent = partialAnswer;
    }
    visibleAnswer = partialAnswer;
    chatMessages.scrollTop = chatMessages.scrollHeight;
  };

  const processBufferedEvents = final => {
    buffer = buffer.replace(/\r\n/g, '\n');
    let boundary = buffer.indexOf('\n\n');
    while (boundary !== -1) {
      processEvent(buffer.slice(0, boundary));
      buffer = buffer.slice(boundary + 2);
      boundary = buffer.indexOf('\n\n');
    }
    if (final && buffer.trim()) {
      processEvent(buffer);
      buffer = '';
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    processBufferedEvents(false);
  }
  buffer += decoder.decode();
  processBufferedEvents(true);

  let result;
  try {
    result = JSON.parse(modelText);
  } catch {
    throw new Error('AI Librarian returned an invalid answer. Please try again.');
  }
  const answer = typeof result.answer === 'string'
    ? result.answer.replace(/\[S(\d+)\]/g, (citation, index) => Number(index) > 0 && Number(index) <= sources.length ? citation : '')
    : '';
  if (!answer.trim()) throw new Error('AI Librarian returned an empty answer. Please try again.');
  const recommendations = Array.isArray(result.recommendations)
    ? result.recommendations
      .filter(recommendation => typeof recommendation === 'string')
      .map(recommendation => recommendation.replace(/\[S(\d+)\]/g, (citation, index) => Number(index) > 0 && Number(index) <= sources.length ? citation : '').trim())
      .filter(Boolean)
      .slice(0, 3)
    : [];
  return { answer, recommendations, sources, groundingMetadata, evidenceFound: true };
}

async function recordQuestionMention(question) {
  try {
    if (!window.RMRDCHybridRecommender) {
      await new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = 'js/hybrid-recommender.js';
        script.dataset.hybridRecommender = 'true';
        script.onload = resolve;
        script.onerror = () => reject(new Error('Could not load recommender activity tracking.'));
        document.body.append(script);
      });
    }
    await window.RMRDCHybridRecommender?.logMentionEvent(question, 'ask_librarian');
  } catch (error) {
    console.warn('Could not record AI Librarian technology activity:', error);
  }
}

initializeChatHistory();
newChatButton?.addEventListener('click', startNewChat);

chatForm?.addEventListener('submit', async event => {
  event.preventDefault();
  if (requestInProgress) return;
  const question = chatInput.value.trim();
  if (!question) return;
  if (uploadingPdf) {
    setPdfStatus('Wait until your PDF upload is complete before sending a question.', 'uploading');
    return;
  }
  const filters = {};
  const outputType = outputTypeFilter?.value.trim();
  const yearValue = yearFilter?.value.trim();
  if (outputType) filters.outputType = outputType;
  if (yearValue) {
    const year = Number(yearValue);
    if (!Number.isSafeInteger(year) || year < 1900 || year > 2100) {
      yearFilter?.focus();
      return;
    }
    filters.year = year;
  }

  requestInProgress = true;
  addMessage('user', question);
  void recordQuestionMention(question);
  chatInput.value = '';
  const pending = addMessage('assistant', 'Checking relevant RMRDC sources…');
  pending.setAttribute('aria-busy', 'true');
  if (chatSendButton) chatSendButton.disabled = true;
  if (attachPdfButton) attachPdfButton.disabled = true;

  try {
    const result = await askAILibrarian(question, attachedUserFile, filters, pending.querySelector('.ai-answer-text'));
    renderAnswer(pending.querySelector('.ai-answer-text'), result.answer, result.sources);
    renderRecommendations(pending.querySelector('.ai-answer-text'), result.recommendations, result.sources);
    renderRelatedPublications(pending.querySelector('.ai-answer-text'), result.sources);
    if (Array.isArray(result.sources)) {
      const sourceList = renderSources(result.sources);
      if (sourceList) pending.append(sourceList);
    }
    const fileSearchSources = renderFileSearchSources(result.groundingMetadata);
    if (fileSearchSources) pending.append(fileSearchSources);
    if (!result.evidenceFound) pending.classList.add('no-evidence');
    Object.assign(pending.historyRecord, {
      text: result.answer,
      sources: result.sources || [],
      recommendations: result.recommendations || [],
      groundingMetadata: result.groundingMetadata || null
    });
    persistChatHistory();
  } catch (error) {
    console.error('AI Librarian request failed:', error);
    const errorMessage = error instanceof Error ? error.message : 'AI Librarian could not complete your request. Please try again later.';
    renderAnswer(
      pending.querySelector('.ai-answer-text'),
      errorMessage
    );
    pending.classList.add('error');
    Object.assign(pending.historyRecord, { text: errorMessage, error: true });
    persistChatHistory();
  } finally {
    pending.removeAttribute('aria-busy');
    requestInProgress = false;
    renderChatHistory();
    if (chatSendButton) chatSendButton.disabled = false;
    if (attachPdfButton) attachPdfButton.disabled = false;
    chatInput.focus();
  }
});
