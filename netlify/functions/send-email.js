const { timingSafeEqual } = require('node:crypto');

const FROM = 'RMRDC CAS <noreply@rmrdc-cas.com.ng>';
const MAX_BODY_BYTES = 256 * 1024;
const MAX_RECIPIENTS = 50;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ALLOWED_EMAIL_HEADERS = new Set(['List-Unsubscribe', 'List-Unsubscribe-Post']);

function respond(statusCode, body) {
  return {
    statusCode,
    headers: {
      'Cache-Control': 'no-store',
      'Content-Type': 'application/json',
      Allow: 'POST',
    },
    body: JSON.stringify(body),
  };
}

function isAuthorized(event) {
  const expected = process.env.EMAIL_FUNCTION_TOKEN || '';
  if (!expected) return null;

  const headers = event.headers || {};
  const authorization = headers.authorization || headers.Authorization || '';
  const supplied = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
  if (!supplied) return false;

  const expectedBuffer = Buffer.from(expected);
  const suppliedBuffer = Buffer.from(supplied);
  return expectedBuffer.length === suppliedBuffer.length &&
    timingSafeEqual(expectedBuffer, suppliedBuffer);
}

function validateEmailHeaders(value) {
  if (value === undefined) return {};
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;

  const headers = {};
  for (const [name, content] of Object.entries(value)) {
    if (!ALLOWED_EMAIL_HEADERS.has(name) ||
      typeof content !== 'string' ||
      !content.trim() ||
      /[\r\n]/.test(content) ||
      content.length > 2000) {
      return null;
    }
    headers[name] = content;
  }
  return headers;
}

function parseRequestBody(event) {
  const body = event.isBase64Encoded
    ? Buffer.from(event.body || '', 'base64').toString('utf8')
    : event.body || '';
  if (Buffer.byteLength(body, 'utf8') > MAX_BODY_BYTES) {
    return { error: 'Request body is too large.' };
  }

  try {
    return { value: JSON.parse(body) };
  } catch {
    return { error: 'Request body must be valid JSON.' };
  }
}

function validatePayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return { error: 'Request body must be a JSON object.' };
  }

  const recipients = Array.isArray(payload.to) ? payload.to : [payload.to];
  if (!recipients.length ||
    recipients.length > MAX_RECIPIENTS ||
    recipients.some(address => typeof address !== 'string' ||
      !EMAIL_PATTERN.test(address.trim()) ||
      address.length > 254)) {
    return { error: `Provide between 1 and ${MAX_RECIPIENTS} valid recipient email addresses.` };
  }

  if (typeof payload.subject !== 'string' ||
    !payload.subject.trim() ||
    payload.subject.length > 998 ||
    /[\r\n]/.test(payload.subject)) {
    return { error: 'Provide a valid email subject.' };
  }

  const hasHtml = payload.html !== undefined;
  const hasText = payload.text !== undefined;
  if ((!hasHtml && !hasText) ||
    (hasHtml && (typeof payload.html !== 'string' || !payload.html.trim())) ||
    (hasText && (typeof payload.text !== 'string' || !payload.text.trim())) ||
    (hasHtml && Buffer.byteLength(payload.html, 'utf8') > MAX_BODY_BYTES) ||
    (hasText && Buffer.byteLength(payload.text, 'utf8') > MAX_BODY_BYTES)) {
    return { error: 'Provide non-empty HTML or text email content.' };
  }

  const headers = validateEmailHeaders(payload.headers);
  if (!headers) return { error: 'Email headers are invalid.' };
  if (payload.idempotencyKey !== undefined &&
    (typeof payload.idempotencyKey !== 'string' ||
      !payload.idempotencyKey.trim() ||
      payload.idempotencyKey.length > 256)) {
    return { error: 'Idempotency key is invalid.' };
  }

  return {
    value: {
      to: recipients.map(address => address.trim()),
      subject: payload.subject.trim(),
      ...(hasHtml ? { html: payload.html } : {}),
      ...(hasText ? { text: payload.text } : {}),
      ...(Object.keys(headers).length ? { headers } : {}),
      ...(payload.idempotencyKey ? { idempotencyKey: payload.idempotencyKey } : {}),
    },
  };
}

exports.handler = async (event, _context, dependencies = {}) => {
  if (event.httpMethod !== 'POST') {
    return respond(405, { error: 'Method not allowed. Use POST.' });
  }

  const parsed = parseRequestBody(event);
  if (parsed.error) return respond(400, { error: parsed.error });

  const validated = validatePayload(parsed.value);
  if (validated.error) return respond(400, { error: validated.error });

  const authorized = isAuthorized(event);
  if (authorized === null) {
    return respond(503, { error: 'Email service is not configured.' });
  }
  if (!authorized) return respond(401, { error: 'Unauthorized.' });

  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return respond(503, { error: 'Email service is not configured.' });

  try {
    const Resend = dependencies.Resend || (await import('resend')).Resend;
    const resend = new Resend(apiKey);
    const { data, error } = await resend.emails.send(
      {
        from: FROM,
        to: validated.value.to,
        subject: validated.value.subject,
        ...(validated.value.html ? { html: validated.value.html } : {}),
        ...(validated.value.text ? { text: validated.value.text } : {}),
        ...(validated.value.headers ? { headers: validated.value.headers } : {}),
      },
      validated.value.idempotencyKey
        ? { idempotencyKey: validated.value.idempotencyKey }
        : undefined,
    );

    if (error || !data?.id) {
      console.error('Resend email delivery failed:', error || 'No message ID returned.');
      return respond(502, { error: 'Email delivery failed.' });
    }
    return respond(200, { id: data.id });
  } catch (error) {
    console.error('Email function failed:', error);
    return respond(502, { error: 'Email delivery failed.' });
  }
};

