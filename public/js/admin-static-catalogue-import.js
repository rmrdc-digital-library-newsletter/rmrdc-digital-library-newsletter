(function () {
  const button = document.getElementById('importStaticCatalogueBtn');
  const status = document.getElementById('staticCatalogueImportStatus');
  if (!button || !status) return;

  const pageSize = 500;
  const normalizeTitle = value => String(value || '').trim().replace(/\s+/g, ' ').toLowerCase();
  const listValue = value => Array.from(new Set(
    String(value || '')
      .split(/[,;\n]/)
      .map(item => item.replace(/^[\s\-•]+/, '').trim())
      .filter(Boolean)
  ));
  const integerValue = value => {
    const number = Number(value);
    return Number.isInteger(number) && number >= 1 && number <= 9 ? number : null;
  };
  const opportunityRows = async () => {
    if (!Array.isArray(window.RMRDC_ASSETS)) {
      throw new Error('The static RMRDC asset catalogue is unavailable.');
    }

    const response = await fetch('../investor-portal.html', { cache: 'no-store' });
    if (!response.ok) throw new Error('Could not load the investor catalogue.');
    const documentText = await response.text();
    const catalogue = new DOMParser().parseFromString(documentText, 'text/html');
    const rows = Array.from(catalogue.querySelectorAll('#opportunityRows tr'));
    if (!rows.length) throw new Error('No static investor catalogue cards were found.');

    const assetsById = new Map(window.RMRDC_ASSETS.map(asset => [asset.id, asset]));
    return rows.map(row => {
      const title = row.querySelector('.tech-title')?.textContent.trim();
      const assetId = row.querySelector('[data-open-asset]')?.getAttribute('data-open-asset');
      if (!title) throw new Error('A static catalogue card has no title.');

      if (assetId) {
        const asset = assetsById.get(assetId);
        if (!asset) throw new Error(`Static catalogue asset ${assetId} has no source record.`);
        if (normalizeTitle(title) !== normalizeTitle(asset.title)) {
          throw new Error(`Static catalogue title does not match asset ${assetId}.`);
        }
        const summary = asset.type === 'Patent'
          ? [
            asset.patent_no && `Patent reference: ${asset.patent_no}`,
            asset.objective && `Objective: ${asset.objective}`,
            asset.relevance && `Relevance: ${asset.relevance}`,
          ].filter(Boolean).join(' ')
          : [
            asset.description,
            asset.applications && `Applications: ${asset.applications.replace(/[\s-]+/g, ' ').trim()}`,
          ].filter(Boolean).join(' ');

        return {
          title: asset.title,
          short_summary: summary || null,
          category: [asset.type, asset.category].filter(Boolean).join(' - '),
          institution: 'RMRDC',
          raw_materials: listValue(asset.raw_materials),
          patent_ip_status: asset.type === 'Patent' ? 'Patent listed in static RMRDC catalogue' : null,
        };
      }

      const subtitle = row.querySelector('.tech-sub')?.textContent.trim();
      const sectors = listValue(row.dataset.sectors);
      return {
        title,
        short_summary: subtitle || null,
        sector: sectors[0] || null,
        category: listValue(row.dataset.technologyInterests).join(', ') || null,
        institution: 'RMRDC',
        trl: integerValue(row.dataset.trl),
        raw_materials: listValue(row.dataset.rawMaterials),
        raw_material_locations: listValue(row.dataset.locations),
        commercialisation_status: row.dataset.stage || null,
        engagement_models: listValue(row.dataset.engagement),
      };
    });
  };

  async function getStaffUser() {
    if (!window.db) throw new Error('The Supabase data service is not configured.');
    const { data: { user }, error: authError } = await window.db.auth.getUser();
    if (authError) throw authError;
    if (!user) throw new Error('Sign in with an RMRDC staff account to import this catalogue.');

    const { data: profile, error: profileError } = await window.db
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .maybeSingle();
    if (profileError) throw profileError;
    if (!profile || !['admin', 'editor'].includes(profile.role)) {
      throw new Error('Only RMRDC admins and editors can import the catalogue.');
    }
    return user;
  }

  async function loadExistingTitles() {
    const existing = [];
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await window.db
        .from('technology_opportunities')
        .select('id,title,visibility')
        .order('id')
        .range(offset, offset + pageSize - 1);
      if (error) throw error;
      existing.push(...(data || []));
      if (!data || data.length < pageSize) break;
    }
    return existing;
  }

  async function runImport() {
    const user = await getStaffUser();
    const cards = await opportunityRows();
    const uniqueCards = new Map();
    cards.forEach(card => {
      const key = normalizeTitle(card.title);
      if (!key) throw new Error('A static catalogue card has no usable title.');
      if (!uniqueCards.has(key)) uniqueCards.set(key, card);
    });

    if (!window.confirm(
      `Import ${uniqueCards.size} static investor cards and approve them for investor accounts? ` +
      'Existing approved cards will be left unchanged. Archived records are retained and get a new approved entry. ' +
      'Demo match scores and market signals are not imported.'
    )) {
      status.textContent = 'Import cancelled.';
      return;
    }

    status.textContent = 'Checking existing RMRDC opportunities…';
    const existing = await loadExistingTitles();
    const existingByTitle = new Map();
    existing.forEach(record => {
      const key = normalizeTitle(record.title);
      if (!existingByTitle.has(key)) existingByTitle.set(key, []);
      existingByTitle.get(key).push(record);
    });

    const timestamp = new Date().toISOString();
    const toApprove = [];
    const toInsert = [];
    let alreadyApproved = 0;
    let archived = 0;

    uniqueCards.forEach(card => {
      const matches = existingByTitle.get(normalizeTitle(card.title)) || [];
      if (matches.some(record => record.visibility === 'approved')) {
        alreadyApproved++;
        return;
      }
      const draft = matches.find(record => ['draft', 'under_review'].includes(record.visibility));
      if (draft) {
        toApprove.push(draft.id);
        return;
      }
      if (matches.length) archived++;
      toInsert.push({
        ...card,
        created_by: user.id,
        approved_by: user.id,
        approved_at: timestamp,
        published_at: timestamp,
        visibility: 'approved',
      });
    });

    if (toApprove.length) {
      const { error } = await window.db
        .from('technology_opportunities')
        .update({
          visibility: 'approved',
          approved_by: user.id,
          approved_at: timestamp,
          published_at: timestamp,
        })
        .in('id', toApprove);
      if (error) throw error;
    }

    let imported = 0;
    for (let offset = 0; offset < toInsert.length; offset += 25) {
      const batch = toInsert.slice(offset, offset + 25);
      const { error } = await window.db.from('technology_opportunities').insert(batch);
      if (error) {
          throw new Error(
            `Approved ${toApprove.length} existing drafts and imported ${imported} new records before a batch failed: ${error.message}`
          );
      }
      imported += batch.length;
      status.textContent = `Imported ${imported} of ${toInsert.length} new cards…`;
    }

    status.textContent =
      `Import complete: ${imported} added, ${toApprove.length} existing drafts approved, ` +
      `${alreadyApproved} already approved, ${archived} archived matches retained with new approved entries.`;
    window.dispatchEvent(new CustomEvent('rmrdc:technology-opportunities-imported'));
  }

  button.addEventListener('click', async () => {
    if (button.disabled) return;
    button.disabled = true;
    status.textContent = 'Preparing the static investor catalogue…';
    try {
      await runImport();
    } catch (error) {
      console.error('Static investor catalogue import failed:', error);
      status.textContent = error.message || 'The static catalogue could not be imported.';
    } finally {
      button.disabled = false;
    }
  });
})();
