(function () {
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[char]));

  async function init() {
    if (!window.db || !window.RMRDCWorkflow) return;
    const user = await window.RMRDCWorkflow.currentUser();
    if (!user) return;

    const main = document.querySelector('main');
    if (!main) return;

    const section = document.createElement('section');
    section.className = 'v3-card';
    section.style.marginTop = '16px';
    section.innerHTML = '<span class="v3-label">Document intelligence</span><p>Process RMRDC repository PDFs with the self-hosted PaddleOCR-VL worker. Investors never upload documents.</p><p data-document-status role="status" aria-live="polite"></p><table class="workflow-table"><thead><tr><th>Document</th><th>Technology</th><th>Status</th><th>Last processed</th><th>Action</th></tr></thead><tbody data-document-rows><tr><td colspan="5">Loading...</td></tr></tbody></table>';
    main.appendChild(section);

    const rows = section.querySelector('[data-document-rows]');
    const status = section.querySelector('[data-document-status]');

    async function load() {
      const result = await window.db.from('technology_documents')
        .select('id,filename,technology_id,status,last_processed_at,last_error,technology_opportunities(title)')
        .order('updated_at', { ascending: false });
      if (result.error) {
        rows.innerHTML = '<tr><td colspan="5">Could not load documents. Confirm the document schema is installed.</td></tr>';
        throw result.error;
      }

      rows.innerHTML = (result.data || []).map(doc => `
        <tr>
          <td>${esc(doc.filename)}</td>
          <td>${esc(doc.technology_opportunities?.title || 'Unlinked')}</td>
          <td>${esc(doc.status)}${doc.last_error ? `<br><small>${esc(doc.last_error)}</small>` : ''}</td>
          <td>${doc.last_processed_at ? new Date(doc.last_processed_at).toLocaleString() : '—'}</td>
          <td><button class="outline-btn" type="button" data-process-document="${esc(doc.id)}">${doc.status === 'failed' ? 'Retry' : 'Process'}</button></td>
        </tr>
      `).join('') || '<tr><td colspan="5">No repository documents registered.</td></tr>';
    }

    rows.addEventListener('click', async event => {
      const button = event.target.closest('[data-process-document]');
      if (!button || button.disabled) return;
      button.disabled = true;
      status.textContent = 'Processing document...';
      try {
        const result = await window.db.functions.invoke('process-technology-document', {
          body: { document_id: button.dataset.processDocument }
        });
        if (result.error) throw result.error;
        if (result.data?.error) throw new Error(result.data.error);
        status.textContent = 'Document processing completed.';
        await load();
      } catch (error) {
        console.error('Could not process repository document:', error);
        status.textContent = error instanceof Error
          ? `Could not process this document: ${error.message}`
          : 'Could not process this document. Please try again.';
      } finally {
        button.disabled = false;
      }
    });

    try {
      await load();
    } catch (error) {
      console.error('Could not load repository documents:', error);
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    init().catch(error => console.error('Document intelligence could not be initialized:', error));
  });
})();
