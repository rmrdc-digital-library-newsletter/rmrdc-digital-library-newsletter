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
    section.innerHTML = '<span class="v3-label">Register existing storage PDF</span><p>Staff registration links a private document path to an existing technology opportunity. Investors never upload documents.</p><form data-register-document style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px"><select name="technology_id" required><option value="">Select technology</option></select><input name="storage_path" required placeholder="Storage path, e.g. technology/report.pdf"><input name="filename" required placeholder="Filename"><select name="access_tier" required><option value="demo">Demo</option><option value="subscriber" selected>Subscriber</option><option value="staff">Staff</option></select><input name="storage_bucket" value="documents" required><button class="primary-btn" type="submit">Register document</button><button class="outline-btn" type="button" data-sync-documents>Sync registered PDFs</button><span data-register-status role="status" aria-live="polite"></span></form>';
    main.appendChild(section);

    const form = section.querySelector('form');
    const status = form.querySelector('[data-register-status]');
    const technology = form.elements.technology_id;
    const result = await window.db.from('technology_opportunities')
      .select('id,title')
      .order('title');
    if (result.error) {
      console.error('Could not load technology opportunities:', result.error);
      status.textContent = 'Could not load opportunities. Please try again later.';
      return;
    }
    (result.data || []).forEach(item => {
      technology.insertAdjacentHTML('beforeend', `<option value="${esc(item.id)}">${esc(item.title)}</option>`);
    });

    const syncButton = form.querySelector('[data-sync-documents]');
    syncButton.addEventListener('click', async () => {
      syncButton.disabled = true;
      status.textContent = 'Syncing registered PDFs...';
      try {
        const response = await window.db.functions.invoke('sync-technology-documents');
        if (response.error) throw response.error;
        status.textContent = 'Sync complete. Refresh the processing list to see statuses.';
      } catch (error) {
        console.error('Could not sync registered documents:', error);
        status.textContent = 'Could not sync documents. Please try again later.';
      } finally {
        syncButton.disabled = false;
      }
    });

    form.addEventListener('submit', async event => {
      event.preventDefault();
      const submitButton = form.querySelector('[type="submit"]');
      if (submitButton.disabled) return;
      submitButton.disabled = true;
      status.textContent = 'Registering...';
      const values = Object.fromEntries(new FormData(form));
      try {
        const response = await window.db.from('technology_documents').insert({
          technology_id: values.technology_id,
          storage_bucket: values.storage_bucket,
          storage_path: values.storage_path,
          filename: values.filename,
          access_tier: values.access_tier,
          status: 'queued',
          source_hash: null,
          created_by: user.id
        }).select('id').single();
        if (response.error) throw response.error;
        status.textContent = 'Registered. Run Sync registered PDFs to process it.';
        form.reset();
        form.elements.storage_bucket.value = 'documents';
      } catch (error) {
        console.error('Could not register document:', error);
        status.textContent = 'Could not register this document. Please try again later.';
      } finally {
        submitButton.disabled = false;
      }
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    init().catch(error => console.error('Document registration could not be initialized:', error));
  });
})();
