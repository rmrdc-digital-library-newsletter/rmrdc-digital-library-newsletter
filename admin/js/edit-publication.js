let originalPublication = null;
let savingPublication = false;

async function getQueryId() {
  return new URLSearchParams(window.location.search).get('id');
}

function showEditNotice(text, isError = false) {
  const el = document.getElementById('editNotice');
  if (!el) return;
  el.textContent = text;
  el.classList.remove('hidden');
  el.style.background = isError ? '#fff1f1' : '#edf7f1';
  el.style.color = isError ? '#9b1c1c' : '#0d4d2e';
}

async function loadPublicationForEdit(id) {
  if (!window.db) throw new Error('No Supabase client.');
  const cols = ['id','title','authors','type','year','abstract','research_areas','isbn','issn','doi','publisher','journal','volume','issue','pages','language','citation','publication_format','price','is_paid','storage_type','preview_page_limit','cover_url','pdf_url','pdf_path','gemini_document_name','ebook_url','ebook_entry','ebook_path','preview_url','research_significance','key_findings','methodology','data_resources','research_gaps','research_implications','context_geography','keywords','limitations','recommended_for'];
  const { data, error } = await window.db.from('publications').select(cols.join(',')).eq('id', id).maybeSingle();
  if (error) throw error;
  if (!data) throw new Error('Publication not found.');
  originalPublication = data;

  document.getElementById('pubId').value = data.id;
  document.getElementById('title').value = data.title || '';
  document.getElementById('authors').value = data.authors || '';
  document.getElementById('type').value = data.type || '';
  document.getElementById('year').value = data.year || '';
  document.getElementById('isbn').value = data.isbn || '';
  document.getElementById('issn').value = data.issn || '';
  document.getElementById('doi').value = data.doi || '';
  document.getElementById('publisher').value = data.publisher || '';
  document.getElementById('journal').value = data.journal || '';
  document.getElementById('volume').value = data.volume || '';
  document.getElementById('issue').value = data.issue || '';
  document.getElementById('pages').value = data.pages || '';
  document.getElementById('language').value = data.language || '';
  document.getElementById('price').value = data.price ?? '';
  document.getElementById('isPaid').checked = Boolean(data.is_paid);
  document.getElementById('publicationFormat').value = data.publication_format || 'pdf';
  document.getElementById('previewPageLimit').value = data.preview_page_limit ?? '';
  document.getElementById('researchAreas').value = Array.isArray(data.research_areas) ? data.research_areas.join(', ') : (data.research_areas || '');
  document.getElementById('abstract').value = data.abstract || '';
  document.getElementById('researchSignificance').value = data.research_significance || '';
  document.getElementById('keyFindings').value = data.key_findings || '';
  document.getElementById('methodology').value = data.methodology || '';
  document.getElementById('dataResources').value = data.data_resources || '';
  document.getElementById('researchGap').value = data.research_gaps || '';
  document.getElementById('researchImplications').value = data.research_implications || '';
  document.getElementById('contextGeography').value = data.context_geography || '';
  document.getElementById('keywords').value = Array.isArray(data.keywords) ? data.keywords.join(', ') : (data.keywords || '');
  document.getElementById('researchLimitations').value = data.limitations || '';
  document.getElementById('recommendedFor').value = data.recommended_for || '';
  document.getElementById('citation').value = data.citation || '';

  const coverWrap = document.getElementById('currentCover');
  if (data.cover_url && coverWrap) coverWrap.innerHTML = `<a href="${data.cover_url}" target="_blank" rel="noopener">Current cover</a>`;

  const pdfWrap = document.getElementById('currentPdf');
  if ((data.pdf_url || data.pdf_path) && pdfWrap) pdfWrap.innerHTML = `<a href="${data.preview_url || data.pdf_url || '#'}" target="_blank" rel="noopener">View current PDF / preview</a>`;

  const ebookWrap = document.getElementById('currentEbook');
  if (data.ebook_url && ebookWrap) ebookWrap.innerHTML = `<a href="${data.ebook_url}" target="_blank" rel="noopener">Current eBook entry</a>`;
}

async function handleEditSubmit(e) {
  e.preventDefault();
  if (savingPublication) return;
  savingPublication = true;
  const saveButton = document.getElementById('saveBtn');
  const uploadedObjects = [];
  let databaseSaved = false;
  if (saveButton) saveButton.disabled = true;
  try {
    const id = document.getElementById('pubId').value;
    if (!id) throw new Error('Missing publication id.');
    showEditNotice('Saving changes...');

    const title = document.getElementById('title').value.trim();
    const authors = document.getElementById('authors').value.trim();
    const type = document.getElementById('type').value.trim();
    const year = Number(document.getElementById('year').value) || null;
    const isbn = document.getElementById('isbn').value.trim() || null;
    const issn = document.getElementById('issn').value.trim() || null;
    const doi = document.getElementById('doi').value.trim() || null;
    const publisher = document.getElementById('publisher').value.trim() || null;
    const journal = document.getElementById('journal').value.trim() || null;
    const volume = document.getElementById('volume').value.trim() || null;
    const issue = document.getElementById('issue').value.trim() || null;
    const pages = document.getElementById('pages').value.trim() || null;
    const language = document.getElementById('language').value.trim() || null;
    const priceRaw = document.getElementById('price').value;
    const price = priceRaw === '' ? 0 : Number(priceRaw);
    const isPaid = document.getElementById('isPaid').checked;
    const publication_format = document.getElementById('publicationFormat').value || 'pdf';
    const preview_page_limit = Number(document.getElementById('previewPageLimit').value) || null;
    const research_areas = normalizeAreas(document.getElementById('researchAreas').value || '');
    const abstract = document.getElementById('abstract').value.trim();
    const research_significance = document.getElementById('researchSignificance').value.trim() || null;
    const key_findings = document.getElementById('keyFindings').value.trim() || null;
    const methodology = document.getElementById('methodology').value.trim() || null;
    const data_resources = document.getElementById('dataResources').value.trim() || null;
    const research_gaps = document.getElementById('researchGap').value.trim() || null;
    const research_implications = document.getElementById('researchImplications').value.trim() || null;
    const context_geography = document.getElementById('contextGeography').value.trim() || null;
    const keywords = normalizeAreas(document.getElementById('keywords').value || '');
    const limitations = document.getElementById('researchLimitations').value.trim() || null;
    const recommended_for = document.getElementById('recommendedFor').value.trim() || null;
    const citation = document.getElementById('citation').value.trim() || buildCitation({ authors, year, title, type, doi });

    const coverFile = document.getElementById('cover')?.files?.[0] || null;
    const pdfFile = document.getElementById('pdf')?.files?.[0] || null;
    const ebookFiles = document.getElementById('ebookFolder')?.files || [];
    if (pdfFile) {
      if (!/\.pdf$/i.test(pdfFile.name) || (pdfFile.type && pdfFile.type !== 'application/pdf')) {
        throw new Error('Choose a valid PDF document.');
      }
      if (!pdfFile.size || pdfFile.size > 100 * 1024 * 1024) {
        throw new Error('PDFs must be no larger than 100 MB.');
      }
      const signature = new TextDecoder().decode(await pdfFile.slice(0, 5).arrayBuffer());
      if (signature !== '%PDF-') throw new Error('The selected file is not a valid PDF.');
    }
    let coverUpload = null;
    let pdfUpload = null;
    let previewUpload = null;
    let ebookUploadResult = null;

    if (coverFile) {
      showEditNotice('Uploading new cover...');
      coverUpload = await uploadFile(window.APP_CONFIG.STORAGE_BUCKET_COVERS, coverFile, 'covers', { upsert: true });
      uploadedObjects.push({ bucket: window.APP_CONFIG.STORAGE_BUCKET_COVERS, path: coverUpload.path });
    }

    if (pdfFile) {
      showEditNotice('Uploading PDF and creating preview...');
      if (isPaid) {
        const previewFile = await makePreviewPdfFile(pdfFile, 4);
        previewUpload = await uploadFile(window.APP_CONFIG.STORAGE_BUCKET_DOCUMENTS, previewFile, 'previews', { upsert: true });
        uploadedObjects.push({ bucket: window.APP_CONFIG.STORAGE_BUCKET_DOCUMENTS, path: previewUpload.path });
        pdfUpload = await uploadFile('paid-documents', pdfFile, 'documents', { private: true, upsert: true });
        uploadedObjects.push({ bucket: 'paid-documents', path: pdfUpload.path });
      } else {
        pdfUpload = await uploadFile(window.APP_CONFIG.STORAGE_BUCKET_DOCUMENTS, pdfFile, 'documents', { upsert: true });
        uploadedObjects.push({ bucket: window.APP_CONFIG.STORAGE_BUCKET_DOCUMENTS, path: pdfUpload.path });
        previewUpload = { publicUrl: pdfUpload.publicUrl, path: pdfUpload.path };
      }
    }

    if (ebookFiles && ebookFiles.length) {
      showEditNotice('Uploading HTML eBook folder...');
      const titleSafe = title || `ebook-${Date.now()}`;
      ebookUploadResult = await uploadHtmlEbookFolder(ebookFiles, titleSafe);
      uploadedObjects.push(...ebookUploadResult.uploaded.map(item => ({
        bucket: window.APP_CONFIG.STORAGE_BUCKET_DOCUMENTS,
        path: item.path
      })));
    }

    const payload = {
      title,
      authors,
      type,
      year,
      abstract,
      research_significance, key_findings, methodology, data_resources, research_gaps, research_implications, context_geography, keywords, limitations, recommended_for,
      research_areas,
      isbn,
      issn,
      doi,
      publisher,
      journal,
      volume,
      issue,
      pages,
      language,
      citation,
      publication_format,
      price,
      is_paid: publication_format === 'pdf' ? Boolean(isPaid) : false,
      preview_page_limit: publication_format === 'pdf' ? (preview_page_limit || 4) : null
    };

    if (coverUpload?.publicUrl) payload.cover_url = coverUpload.publicUrl;
    if (pdfUpload) {
      if (pdfUpload.path) payload.pdf_path = pdfUpload.path;
      if (pdfUpload.publicUrl) payload.pdf_url = pdfUpload.publicUrl;
      if (previewUpload?.publicUrl) payload.preview_url = previewUpload.publicUrl;
      if (previewUpload?.path && !previewUpload.publicUrl) payload.preview_url = previewUpload.path;
    }
    if (ebookUploadResult) {
      payload.ebook_url = findEntryUrl(ebookUploadResult, document.getElementById('ebookEntry')?.value || 'index.html');
      payload.ebook_entry = document.getElementById('ebookEntry')?.value || 'index.html';
      payload.ebook_path = `ebooks/${ebookUploadResult.folderId}/`;
    }

    showEditNotice('Saving metadata...');
    const { data, error } = await window.db.from('publications').update(payload).eq('id', id).select().single();
    if (error) throw error;
    databaseSaved = true;

    let geminiWarning = '';
    let indexingWarning = '';
    const gemini = window.RMRDCAdminGemini;
    const reindexMetadataChanged = Boolean(originalPublication?.gemini_document_name) &&
      (title !== originalPublication.title || type !== originalPublication.type || year !== originalPublication.year);
    if (publication_format === 'pdf' && (pdfFile || reindexMetadataChanged)) {
      try {
        showEditNotice('Indexing for AI Librarian...');
        const geminiFile = pdfFile || await gemini.downloadPublication(originalPublication);
        const result = await gemini.syncPublication({
          ...data,
          gemini_document_name: originalPublication?.gemini_document_name || null
        }, geminiFile);
        geminiWarning = result.warning || '';
      } catch (geminiError) {
        console.error('Publication updated, but Gemini File Search sync failed:', geminiError);
        geminiWarning = 'The Supabase publication was updated, but its Gemini File Search copy could not be synchronized. Retry it from Manage Publications.';
      }
    } else if (publication_format !== 'pdf' && originalPublication?.gemini_document_name) {
      try {
        await gemini.deleteDocument(originalPublication.gemini_document_name);
        const { error: clearError } = await window.db
          .from('publications')
          .update({ gemini_document_name: null })
          .eq('id', id);
        if (clearError) throw clearError;
      } catch (geminiError) {
        console.error('Publication format changed, but its Gemini document could not be removed:', geminiError);
        geminiWarning = 'The Supabase publication was updated, but the old Gemini document could not be removed. Ask an administrator to retry the sync.';
      }
    }

    if (pdfFile && data?.id) {
      showEditNotice('Indexing for AI Librarian...');
      try {
        await indexOnePublication(data.id);
      } catch (indexError) {
        console.error('Publication updated, but its evidence index could not be refreshed:', indexError);
        indexingWarning = 'The publication was saved, but its searchable evidence index could not be refreshed. Retry indexing from Manage Publications.';
      }
    }

    const warnings = [geminiWarning, indexingWarning].filter(Boolean);
    showEditNotice(warnings.length
      ? `Publication updated. ${warnings.join(' ')}`
      : 'Publication updated successfully. Redirecting...', warnings.length > 0);
    setTimeout(() => { window.location.href = 'index.html#publications'; }, warnings.length ? 5000 : 1200);
  } catch (err) {
    console.error(err);
    if (!databaseSaved && uploadedObjects.length) {
      await Promise.allSettled(uploadedObjects.map(item => window.db.storage.from(item.bucket).remove([item.path])));
    }
    showEditNotice(databaseSaved
      ? 'The publication was saved, but a later indexing step failed. Review Manage Publications before retrying.'
      : err instanceof Error ? err.message : 'Could not save this publication. Please try again later.', true);
  } finally {
    savingPublication = false;
    if (saveButton) saveButton.disabled = false;
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  try {
    const id = await getQueryId();
    if (!id) {
      showEditNotice('No publication id provided in the URL.', true);
      return;
    }
    await loadPublicationForEdit(id);
    document.getElementById('editPublicationForm').addEventListener('submit', handleEditSubmit);
  } catch (err) {
    console.error(err);
    showEditNotice('Could not load this publication. Please try again later.', true);
  }
});
