const { requireAdmin, response } = require('./_shared/admin-auth');

const MAX_FILE_SIZE = 100 * 1024 * 1024;
const GEMINI_FILES_UPLOAD_URL = 'https://generativelanguage.googleapis.com/upload/v1beta/files';

function isGoogleUploadUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' &&
      url.hostname === 'generativelanguage.googleapis.com' &&
      !url.username &&
      !url.password;
  } catch {
    return false;
  }
}

exports.handler = async event => {
  if (event.httpMethod !== 'POST') {
    return response(405, { error: 'Use POST to start a temporary Gemini file upload.' });
  }

  const authorization = await requireAdmin(event);
  if (authorization.error) return authorization.error;

  let body;
  try {
    const rawBody = event.isBase64Encoded
      ? Buffer.from(event.body || '', 'base64').toString('utf8')
      : event.body || '{}';
    body = JSON.parse(rawBody);
  } catch {
    return response(400, { error: 'Request body must be valid JSON.' });
  }

  const { title, size, mimeType, publicVisibility, price } = body || {};
  if (publicVisibility !== true || !Number.isFinite(Number(price)) || Number(price) > 0) {
    return response(403, { error: 'Only explicitly approved, free public documents may be sent to Gemini.' });
  }
  if (mimeType !== 'application/pdf') {
    return response(400, { error: 'Only PDF files can be temporarily staged with Gemini.' });
  }
  if (!Number.isSafeInteger(size) || size <= 0 || size > MAX_FILE_SIZE) {
    return response(400, { error: 'PDF size must be greater than 0 and no larger than 100 MB.' });
  }
  if (typeof title !== 'string' || !title.trim() || title.length > 500) {
    return response(400, { error: 'A document title of 1–500 characters is required.' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return response(503, { error: 'Gemini file staging is not configured.' });

  try {
    const uploadResponse = await fetch(`${GEMINI_FILES_UPLOAD_URL}?key=${encodeURIComponent(apiKey)}`, {
      method: 'POST',
      headers: {
        'X-Goog-Upload-Protocol': 'resumable',
        'X-Goog-Upload-Command': 'start',
        'X-Goog-Upload-Header-Content-Length': String(size),
        'X-Goog-Upload-Header-Content-Type': mimeType,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ file: { display_name: title.trim() } })
    });

    if (!uploadResponse.ok) {
      console.error('Gemini temporary file upload session failed:', uploadResponse.status);
      return response(uploadResponse.status === 429 || uploadResponse.status === 503 ? uploadResponse.status : 502, {
        error: 'Could not start temporary Gemini file staging.'
      });
    }

    const uploadUrl = uploadResponse.headers.get('x-goog-upload-url');
    if (!uploadUrl || !isGoogleUploadUrl(uploadUrl)) {
      return response(502, { error: 'Gemini returned an invalid temporary upload address.' });
    }
    return response(200, { uploadUrl });
  } catch (error) {
    console.error('Gemini temporary file upload session request failed:', error);
    return response(502, { error: 'Could not start temporary Gemini file staging.' });
  }
};
