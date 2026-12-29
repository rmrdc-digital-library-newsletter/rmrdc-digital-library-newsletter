(function () {
  const MAX_PDF_SIZE = 100 * 1024 * 1024;
  const GEMINI_FILE_NAME = /^fileSearchStores\/[^/]+\/documents\/[^/]+$/;
  const indexedDocumentsByFile = new WeakMap();

  async function accessToken() {
    const { data: { session }, error } = await window.db.auth.getSession();
    if (error || !session?.access_token) {
      throw new Error('Your admin session has expired. Sign in again.');
    }
    return session.access_token;
  }

  async function jsonResponse(response) {
    try {
      return await response.json();
    } catch {
      return {};
    }
  }

  async function upload(file, metadata) {
    if (file.type !== 'application/pdf' || !Number.isSafeInteger(file.size) || file.size <= 0 || file.size > MAX_PDF_SIZE) {
      throw new Error('Choose a PDF file no larger than 100 MB.');
    }

    const token = await accessToken();
    const sessionResponse = await fetch('/.netlify/functions/start-admin-gemini-upload', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        publicationId: metadata.publicationId,
        title: metadata.title,
        size: file.size,
        mimeType: file.type,
        outputType: metadata.outputType,
        year: metadata.year
      })
    });
    const session = await jsonResponse(sessionResponse);
    if (!sessionResponse.ok) {
      throw new Error(session.error || 'Could not start Gemini indexing.');
    }
    if (!session.uploadUrl) throw new Error('Gemini did not return an upload URL.');

    const uploadResponse = await fetch(session.uploadUrl, {
      method: 'POST',
      headers: {
        'Content-Type': file.type,
        'X-Goog-Upload-Offset': '0',
        'X-Goog-Upload-Command': 'upload, finalize'
      },
      body: file
    });
    const uploaded = await jsonResponse(uploadResponse);
    if (!uploadResponse.ok) {
      throw new Error(uploaded.error || 'Gemini could not index this PDF.');
    }

    const documentName = uploaded.documentName || uploaded.document?.name || uploaded.name;
    if (typeof documentName !== 'string' || !GEMINI_FILE_NAME.test(documentName)) {
      throw new Error('Gemini uploaded the PDF but did not return a valid document name.');
    }
    return documentName;
  }

  async function extractAdminPdf(file, isPublic) {
    if (file.type !== 'application/pdf' || !Number.isSafeInteger(file.size) || file.size <= 0 || file.size > 4 * 1024 * 1024) {
      throw new Error('Choose a PDF file no larger than 4 MB.');
    }
    if (typeof isPublic !== 'boolean') throw new Error('Confirm whether this PDF is approved for public release.');

    const formData = new FormData();
    formData.append('file', file, file.name);
    formData.append('is_public', String(isPublic));
    const token = await accessToken();
    const result = await fetch('/.netlify/functions/admin-extract-pdf', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: formData
    });
    const body = await jsonResponse(result);
    if (!result.ok) throw new Error(body.error || 'Could not extract this PDF.');
    if (!body.fields || typeof body.fields !== 'object') throw new Error('Gemini returned an invalid PDF extraction.');
    if (body.fileSearchDocumentName) indexedDocumentsByFile.set(file, body.fileSearchDocumentName);
    return body.fields;
  }

  async function uploadTemporaryDocument(file, metadata = {}) {
    if (file.type !== 'application/pdf' || !Number.isSafeInteger(file.size) || file.size <= 0 || file.size > MAX_PDF_SIZE) {
      throw new Error('Choose a PDF file no larger than 100 MB.');
    }
    if (metadata.publicVisibility !== true || Number(metadata.price || 0) > 0) {
      throw new Error('Only explicitly approved, free public documents may be sent to Gemini.');
    }

    const token = await accessToken();
    const sessionResponse = await fetch('/.netlify/functions/start-admin-gemini-file-upload', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        title: metadata.title || file.name,
        size: file.size,
        mimeType: file.type,
        publicVisibility: metadata.publicVisibility,
        price: Number(metadata.price || 0)
      })
    });
    const session = await jsonResponse(sessionResponse);
    if (!sessionResponse.ok) throw new Error(session.error || 'Could not start temporary Gemini file staging.');
    if (!session.uploadUrl) throw new Error('Gemini did not return a temporary upload URL.');

    const uploadResponse = await fetch(session.uploadUrl, {
      method: 'POST',
      headers: {
        'Content-Type': file.type,
        'X-Goog-Upload-Offset': '0',
        'X-Goog-Upload-Command': 'upload, finalize'
      },
      body: file
    });
    const result = await jsonResponse(uploadResponse);
    if (!uploadResponse.ok) throw new Error(result.error || 'Gemini could not stage this PDF.');
    const stagedFile = result.file || result;
    let fileUrl;
    try {
      fileUrl = new URL(stagedFile.uri);
    } catch {
      throw new Error('Gemini did not return a valid temporary file URI.');
    }
    if (
      fileUrl.protocol !== 'https:' ||
      fileUrl.hostname !== 'generativelanguage.googleapis.com' ||
      !/^\/v1beta\/files\/[A-Za-z0-9_-]+$/.test(fileUrl.pathname) ||
      stagedFile.mimeType !== 'application/pdf'
    ) {
      throw new Error('Gemini returned an invalid temporary file resource.');
    }
    return { fileUri: stagedFile.uri, mimeType: stagedFile.mimeType };
  }

  async function deleteDocument(geminiDocumentName) {
    const token = await accessToken();
    const result = await fetch('/.netlify/functions/delete-admin-gemini-doc', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ geminiDocumentName })
    });
    const body = await jsonResponse(result);
    if (!result.ok) throw new Error(body.error || 'Could not remove the Gemini File Search document.');
  }

  async function syncPublication(publication, file) {
    if (
      publication?.is_paid !== false ||
      publication?.storage_type !== 'public' ||
      publication?.publication_format !== 'pdf'
    ) {
      throw new Error('Only free, public PDF publications can be sent to Gemini.');
    }
    const nextDocumentName = indexedDocumentsByFile.get(file) || await upload(file, {
      publicationId: publication.id,
      title: publication.title,
      outputType: publication.type,
      year: publication.year
    });
    const { error } = await window.db
      .from('publications')
      .update({ gemini_document_name: nextDocumentName })
      .eq('id', publication.id);
    if (error) {
      try {
        await deleteDocument(nextDocumentName);
      } catch (cleanupError) {
        console.error('Could not clean up an unlinked Gemini document:', cleanupError);
      }
      throw error;
    }
    indexedDocumentsByFile.delete(file);

    let warning = '';
    if (publication.gemini_document_name && publication.gemini_document_name !== nextDocumentName) {
      try {
        await deleteDocument(publication.gemini_document_name);
      } catch (error) {
        console.error('New PDF indexed, but the previous Gemini document could not be removed:', error);
        warning = 'The new PDF is indexed, but its previous Gemini copy could not be removed. Ask an administrator to retry the sync.';
      }
    }
    return { documentName: nextDocumentName, warning };
  }

  async function downloadPublication(publication) {
    let bucket;
    let path;
    if (publication.pdf_path) {
      bucket = publication.storage_type === 'private' || publication.is_paid
        ? 'paid-documents'
        : window.APP_CONFIG.STORAGE_BUCKET_DOCUMENTS;
      path = publication.pdf_path;
    } else if (publication.pdf_url) {
      let url;
      try {
        url = new URL(publication.pdf_url);
      } catch {
        throw new Error('The saved PDF does not have a supported Supabase Storage URL.');
      }
      const marker = '/storage/v1/object/public/';
      const markerIndex = url.pathname.indexOf(marker);
      if (markerIndex < 0) throw new Error('The saved PDF is not in the RMRDC Supabase Storage bucket.');
      const [bucketName, ...pathParts] = url.pathname.slice(markerIndex + marker.length).split('/');
      bucket = decodeURIComponent(bucketName);
      path = pathParts.map(part => decodeURIComponent(part)).join('/');
    } else {
      throw new Error('This publication does not have a stored PDF to retry.');
    }

    if (!['documents', 'paid-documents'].includes(bucket) || !path) {
      throw new Error('The saved PDF storage path is invalid.');
    }
    const { data, error } = await window.db.storage.from(bucket).download(path);
    if (error || !data) throw new Error('Could not download the saved PDF from Supabase Storage.');
    const filename = path.split('/').pop() || `${publication.title || 'publication'}.pdf`;
    return new File([data], filename, { type: 'application/pdf' });
  }

  window.RMRDCAdminGemini = Object.freeze({
    deleteDocument,
    downloadPublication,
    extractAdminPdf,
    syncPublication,
    uploadTemporaryDocument,
    upload
  });
})();
