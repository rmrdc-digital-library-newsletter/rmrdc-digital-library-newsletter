const { requireAdmin, response } = require('./_shared/admin-auth');

exports.handler = async event => {
  if (event.httpMethod !== 'POST') {
    return response(405, { error: 'Use POST to remove a Gemini document.' });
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

  const storeName = process.env.RMRDC_STORE_ID || process.env.GEMINI_FILE_SEARCH_STORE_NAME;
  if (!storeName || !/^fileSearchStores\/[A-Za-z0-9_-]+$/.test(storeName)) {
    return response(503, { error: 'The permanent Gemini File Search Store is not configured.' });
  }
  const geminiDocumentName = body?.geminiDocumentName;
  const documentPrefix = `${storeName}/documents/`;
  const documentId = typeof geminiDocumentName === 'string'
    ? geminiDocumentName.slice(documentPrefix.length)
    : '';
  if (
    typeof geminiDocumentName !== 'string' ||
    !geminiDocumentName.startsWith(documentPrefix) ||
    !/^[A-Za-z0-9_-]+$/.test(documentId)
  ) {
    return response(400, { error: 'The Gemini document does not belong to the configured File Search Store.' });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return response(503, { error: 'Gemini indexing is not configured.' });

  try {
    const deleteUrl = `https://generativelanguage.googleapis.com/v1beta/${geminiDocumentName}?force=true`;
    const deleteResponse = await fetch(deleteUrl, {
      method: 'DELETE',
      headers: { 'x-goog-api-key': apiKey }
    });
    if (deleteResponse.status === 404) return response(200, { deleted: true, alreadyAbsent: true });
    if (!deleteResponse.ok) {
      if (deleteResponse.status === 429 || deleteResponse.status === 503) {
        return response(deleteResponse.status, { error: 'Gemini is busy right now. Try the delete again shortly.' });
      }
      console.error('Gemini File Search document deletion failed:', deleteResponse.status);
      return response(502, { error: 'Could not remove the Gemini document. The Supabase record was not changed.' });
    }
    return response(200, { deleted: true });
  } catch (error) {
    console.error('Gemini File Search document deletion request failed:', error);
    return response(502, { error: 'Could not remove the Gemini document. The Supabase record was not changed.' });
  }
};
