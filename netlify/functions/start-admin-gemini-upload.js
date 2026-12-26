const { requireAdmin, response } = require('./_shared/admin-auth');

const MAX_PDF_SIZE = 100 * 1024 * 1024;
const GEMINI_UPLOAD_BASE = 'https://generativelanguage.googleapis.com/upload/v1beta';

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
    return response(405, { error: 'Use POST to start a Gemini indexing upload.' });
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

  const { title, size, mimeType, outputType, year } = body || {};
  if (mimeType !== 'application/pdf') {
    return response(400, { error: 'Only PDF files can be indexed in the RMRDC File Search Store.' });
  }
  if (!Number.isSafeInteger(size) || size <= 0 || size > MAX_PDF_SIZE) {
    return response(400, { error: 'PDF size must be greater than 0 and no larger than 100 MB.' });
  }
  if (typeof title !== 'string' || !title.trim() || title.length > 500) {
    return response(400, { error: 'A publication title of 1–500 characters is required.' });
  }

  const storeName = process.env.GEMINI_FILE_SEARCH_STORE_NAME;
  if (!storeName || !/^fileSearchStores\/[A-Za-z0-9_-]+$/.test(storeName)) {
    return response(503, { error: 'The permanent Gemini File Search Store is not configured.' });
  }
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return response(503, { error: 'Gemini indexing is not configured.' });

  const numericYear = Number(year);
  const requestUrl = `${GEMINI_UPLOAD_BASE}/${storeName}:uploadToFileSearchStore`;
  try {
    const uploadResponse = await fetch(requestUrl, {
      method: 'POST',
      headers: {
        'x-goog-api-key': apiKey,
        'X-Goog-Upload-Protocol': 'resumable',
        'X-Goog-Upload-Command': 'start',
        'X-Goog-Upload-Header-Content-Length': String(size),
        'X-Goog-Upload-Header-Content-Type': mimeType,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        display_name: title.trim(),
        custom_metadata: [
          { key: 'outputType', string_value: String(outputType || '') },
          { key: 'year', numeric_value: Number.isFinite(numericYear) ? numericYear : 0 }
        ]
      })
    });

    if (!uploadResponse.ok) {
      if (uploadResponse.status === 429 || uploadResponse.status === 503) {
        return response(uploadResponse.status, { error: 'Gemini indexing is busy right now. Please try again shortly.' });
      }
      console.error('Gemini File Search upload session failed:', uploadResponse.status);
      return response(502, { error: 'Could not start Gemini indexing. The Supabase publication remains saved.' });
    }

    const uploadUrl = uploadResponse.headers.get('x-goog-upload-url');
    if (!uploadUrl || !isGoogleUploadUrl(uploadUrl)) {
      console.error('Gemini returned an invalid File Search upload URL.');
      return response(502, { error: 'Gemini returned an invalid upload address.' });
    }
    return response(200, { uploadUrl });
  } catch (error) {
    console.error('Gemini File Search upload session request failed:', error);
    return response(502, { error: 'Could not start Gemini indexing. The Supabase publication remains saved.' });
  }
};
