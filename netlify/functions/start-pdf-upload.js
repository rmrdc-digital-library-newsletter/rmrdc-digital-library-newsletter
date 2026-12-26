const MAX_PDF_SIZE = 50 * 1024 * 1024;
const GEMINI_UPLOAD_ENDPOINT = 'https://generativelanguage.googleapis.com/upload/v1beta/files';
const GOOGLE_API_HOSTS = new Set(['generativelanguage.googleapis.com', 'googleapis.com']);

function respond(statusCode, body) {
  return {
    statusCode,
    headers: {
      'Cache-Control': 'no-store',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  };
}

function isGoogleUploadUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && GOOGLE_API_HOSTS.has(url.hostname);
  } catch {
    return false;
  }
}

exports.handler = async event => {
  if (event.httpMethod !== 'POST') {
    return respond(405, { error: 'Use POST to start a PDF upload.' });
  }

  let body;
  try {
    body = JSON.parse(event.body || '{}');
  } catch {
    return respond(400, { error: 'Request body must be valid JSON.' });
  }

  const { name, size, mimeType } = body || {};
  if (mimeType !== 'application/pdf') {
    return respond(400, { error: 'Only PDF files can be uploaded.' });
  }
  if (!Number.isSafeInteger(size) || size <= 0 || size > MAX_PDF_SIZE) {
    return respond(400, { error: 'PDF size must be greater than 0 and no larger than 50 MB.' });
  }
  if (typeof name !== 'string' || !name.trim() || name.length > 255) {
    return respond(400, { error: 'Provide a PDF filename no longer than 255 characters.' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return respond(503, { error: 'PDF upload is not configured. Please try again later.' });
  }

  try {
    const response = await fetch(GEMINI_UPLOAD_ENDPOINT, {
      method: 'POST',
      headers: {
        'x-goog-api-key': apiKey,
        'X-Goog-Upload-Protocol': 'resumable',
        'X-Goog-Upload-Command': 'start',
        'X-Goog-Upload-Header-Content-Length': String(size),
        'X-Goog-Upload-Header-Content-Type': mimeType,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ file: { display_name: name.trim() } })
    });

    if (!response.ok) {
      if (response.status === 429 || response.status === 503) {
        return respond(response.status, { error: 'PDF upload is busy right now. Please try again shortly.' });
      }
      console.error('Gemini PDF upload session failed:', response.status);
      return respond(502, { error: 'Could not start the PDF upload. Please try again later.' });
    }

    const uploadUrl = response.headers.get('x-goog-upload-url');
    if (!uploadUrl || !isGoogleUploadUrl(uploadUrl)) {
      console.error('Gemini returned an invalid PDF upload URL.');
      return respond(502, { error: 'Could not start the PDF upload. Please try again later.' });
    }

    return respond(200, { uploadUrl });
  } catch (error) {
    console.error('Gemini PDF upload session request failed:', error);
    return respond(502, { error: 'Could not start the PDF upload. Please try again later.' });
  }
};
