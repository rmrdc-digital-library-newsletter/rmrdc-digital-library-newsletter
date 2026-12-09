const chatMessages = document.getElementById('chatMessages');
const chatForm = document.getElementById('aiChatForm');
const chatInput = document.getElementById('aiChatInput');
const chatSendButton = chatForm?.querySelector('button[type="submit"], button:not([type])');

function appendInline(parent, text) {
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
  let start = 0;
  for (const match of text.matchAll(pattern)) {
    parent.append(document.createTextNode(text.slice(start, match.index)));
    const token = match[0];
    const element = document.createElement(token.startsWith('**') ? 'strong' : token.startsWith('`') ? 'code' : 'em');
    element.textContent = token.startsWith('**') ? token.slice(2, -2) : token.slice(1, -1);
    parent.append(element);
    start = match.index + token.length;
  }
  parent.append(document.createTextNode(text.slice(start)));
}

function renderAnswer(container, text) {
  container.replaceChildren();
  let paragraph = [];
  let list = null;
  const flushParagraph = () => {
    if (!paragraph.length) return;
    const element = document.createElement('p');
    appendInline(element, paragraph.join(' '));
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
      appendInline(element, heading[1]);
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
      appendInline(element, item[1]);
      list.append(element);
      continue;
    }
    closeList();
    paragraph.push(value);
  }
  flushParagraph();
  closeList();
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
    const viewerUrl = new URL(`viewer.html?id=${encodeURIComponent(source.publication_id)}${page > 0 ? `#page/${Math.floor(page)}` : ''}`, window.location.href);
    sourceLink.href = viewerUrl.href;
    sourceLink.textContent = `${source.title}${source.year ? `, ${source.year}` : ''}${page > 0 ? ` - p. ${Math.floor(page)}` : ' - Research Intelligence Profile'}`;
    sourceLink.target = '_blank';
    sourceLink.rel = 'noopener';
    sourceList.append(sourceLink);
  });
  return sourceList.querySelector('a') ? sourceList : null;
}

function addMessage(role, text, sources = []) {
  const message = document.createElement('article');
  message.className = `chat-bubble ${role}`;
  const heading = document.createElement('strong');
  heading.textContent = role === 'assistant' ? 'AI Research Assistant' : 'You';
  message.append(heading);

  if (role === 'assistant') {
    const answer = document.createElement('div');
    answer.className = 'ai-answer-text';
    renderAnswer(answer, text);
    message.append(answer);
  } else {
    const paragraph = document.createElement('p');
    paragraph.textContent = text;
    message.append(paragraph);
  }

  const sourceList = renderSources(sources);
  if (sourceList) message.append(sourceList);

  chatMessages.append(message);
  chatMessages.scrollTop = chatMessages.scrollHeight;
  return message;
}

async function askAILibrarian(question) {
  if (!window.db) throw new Error('The RMRDC Research Assistant is temporarily unavailable.');
  const { data, error } = await window.db.functions.invoke('ai-librarian', { body: { question } });
  if (error || !data?.answer) throw new Error('The RMRDC Research Assistant is temporarily unavailable. Please try again.');
  return data;
}

chatForm?.addEventListener('submit', async event => {
  event.preventDefault();
  const question = chatInput.value.trim();
  if (!question) return;

  addMessage('user', question);
  chatInput.value = '';
  const pending = addMessage('assistant', 'Checking relevant RMRDC sources…');
  pending.setAttribute('aria-busy', 'true');
  if (chatSendButton) chatSendButton.disabled = true;

  try {
    const { data: sessionData, error: sessionError } = await window.db.auth.getSession();
    if (sessionError) throw sessionError;
    if (!sessionData?.session?.user) {
      renderAnswer(pending.querySelector('.ai-answer-text'), 'Please sign in to use the AI Research Assistant.');
      const signInLink = document.createElement('a');
      signInLink.className = 'btn btn-secondary';
      signInLink.href = 'login.html';
      signInLink.textContent = 'Sign in to continue';
      pending.append(signInLink);
      return;
    }

    const result = await askAILibrarian(question);
    renderAnswer(pending.querySelector('.ai-answer-text'), result.answer);
    if (Array.isArray(result.sources)) {
      const sourceList = renderSources(result.sources);
      if (sourceList) pending.append(sourceList);
    }
    if (!result.evidenceFound) pending.classList.add('no-evidence');
  } catch (error) {
    console.error('AI Research Assistant request failed:', error);
    renderAnswer(pending.querySelector('.ai-answer-text'), 'The RMRDC Research Assistant could not complete your request. Please try again; if this continues, sign in again.');
    pending.classList.add('error');
  } finally {
    pending.removeAttribute('aria-busy');
    if (chatSendButton) chatSendButton.disabled = false;
    chatInput.focus();
  }
});
