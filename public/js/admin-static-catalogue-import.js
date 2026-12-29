(function () {
  function validatePilotMediaPayload(payload) {
    const teaser = String(payload?.short_teaser || '').trim();
    if (teaser.length > 300) throw new Error('The pilot teaser must not exceed 300 characters.');
    if (!payload?.cover_photo_url) throw new Error('One cover photo is required for every pilot plant.');
    const gallery = Array.isArray(payload?.gallery_photos) ? payload.gallery_photos : [];
    if (gallery.length > 3) throw new Error('A pilot plant can include no more than 3 gallery/evidence photos.');
    const chartKeys = ['unit_economics_per_ton', 'import_substitution_gap', 'three_year_cashflow', 'use_of_funds'];
    for (const key of chartKeys) {
      if (payload?.charts_data?.[key] != null && typeof payload.charts_data[key] !== 'object') {
        throw new Error(`Chart data "${key}" must be structured JSON.`);
      }
    }
    return true;
  }

  async function resizeImageFile(file, maxWidth = 1600, quality = 0.82) {
    if (!(file instanceof Blob) || !/^image\/(jpeg|png|webp)$/.test(file.type)) {
      throw new Error('Pilot media must be a JPEG, PNG or WebP image.');
    }
    if (file.size > 8 * 1024 * 1024) {
      throw new Error('A pilot media image must not exceed 8 MB.');
    }
    if (typeof createImageBitmap !== 'function') return file;
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, maxWidth / bitmap.width);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('The browser could not prepare the pilot image.');
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/webp', quality));
    if (!blob) throw new Error('The pilot image could not be compressed.');
    return new File([blob], file.name.replace(/\.[^.]+$/, '.webp'), { type: 'image/webp' });
  }

  window.RMRDCPilotMediaGuard = { validate: validatePilotMediaPayload, resizeImageFile };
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
    const investorRows = rows.map(row => {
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

    const pilotResponse = await fetch('/api/rmrdc-pilot-data', { cache: 'no-store' });
    if (!pilotResponse.ok) throw new Error('Could not load the RMRDC pilot and patent catalogue.');
    const pilotData = await pilotResponse.json();
    if (pilotData?.pilotDeals?.length !== 6 || pilotData?.patentCatalog?.length !== 40) {
      throw new Error('The RMRDC pilot catalogue must contain six deals and forty patents.');
    }

    const updatesByDeal = new Map((pilotData.updates || []).map(update => [update.dealId, update]));
    const pilotDeals = pilotData.pilotDeals.map(deal => {
      const update = updatesByDeal.get(deal.id);
      const locations = String(deal.state || '')
        .split(/\s*&\s*|[,;]/)
        .map(value => value.trim())
        .filter(Boolean);
      const capexValue = Number(deal.capexValue);
      return {
        title: deal.title,
        patent_no: deal.patent || null,
        sector: deal.sector || null,
        state: deal.state || null,
        capex_value: Number.isFinite(capexValue) ? capexValue * 1000000 : null,
        estimated_investment: Number.isFinite(capexValue) ? capexValue * 1000000 : null,
        deal_structure: deal.dealStructure || null,
        relevance: update?.summary || null,
        short_summary: update?.summary || null,
        category: deal.sector || null,
        institution: 'RMRDC',
        raw_material_locations: locations,
        engagement_models: listValue(deal.dealStructure),
        patent_ip_status: deal.patent ? `Patent reference: ${deal.patent}` : null,
      };
    });
    const patentRows = pilotData.patentCatalog.map(patent => ({
      title: patent.title,
      patent_no: patent.patent || null,
      sector: patent.sector || null,
      relevance: patent.relevance || null,
      short_summary: patent.relevance || null,
      category: 'RMRDC Patent',
      institution: 'RMRDC',
      patent_ip_status: patent.patent ? `Patent reference: ${patent.patent}` : null,
    }));
    return [...pilotDeals, ...patentRows, ...investorRows];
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
        .select('id,title,patent_no,short_summary,visibility')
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
      const patentKey = normalizeTitle(card.patent_no);
      const titleKey = normalizeTitle(card.title);
      if (!titleKey) throw new Error('A static catalogue card has no usable title.');
      const key = patentKey ? `patent:${patentKey}` : `title:${titleKey}`;
      if (!uniqueCards.has(key)) uniqueCards.set(key, card);
    });

    if (!window.confirm(
      `Import ${uniqueCards.size} static RMRDC records, including the six pilot deals and forty patents, and approve them? ` +
      'Existing approved records stay approved and have their recommendations refreshed. Archived records are retained and get a new approved entry. ' +
      'Demo match scores and market signals are not imported.'
    )) {
      status.textContent = 'Import cancelled.';
      return;
    }

    status.textContent = 'Checking existing RMRDC opportunities…';
    const existing = await loadExistingTitles();
    const existingByTitle = new Map();
    const existingByPatent = new Map();
    existing.forEach(record => {
      const key = normalizeTitle(record.title);
      if (!existingByTitle.has(key)) existingByTitle.set(key, []);
      existingByTitle.get(key).push(record);
      const summaryPatent = String(record.short_summary || '').match(/Patent reference:\s*([A-Z0-9/.-]+)/i)?.[1];
      const patentKey = normalizeTitle(record.patent_no || summaryPatent);
      if (patentKey) {
        if (!existingByPatent.has(patentKey)) existingByPatent.set(patentKey, []);
        existingByPatent.get(patentKey).push(record);
      }
    });

    const timestamp = new Date().toISOString();
    const toApprove = [];
    const toInsert = [];
    const toProcess = [];
    let alreadyApproved = 0;
    let archived = 0;

    uniqueCards.forEach(card => {
      const matches = (normalizeTitle(card.patent_no) && existingByPatent.get(normalizeTitle(card.patent_no))) ||
        existingByTitle.get(normalizeTitle(card.title)) || [];
      const approvedRecord = matches.find(record => record.visibility === 'approved');
      if (approvedRecord) {
        alreadyApproved++;
        toProcess.push(approvedRecord.id);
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
        toProcess.push(...toApprove);
    }

    let imported = 0;
    for (let offset = 0; offset < toInsert.length; offset += 25) {
      const batch = toInsert.slice(offset, offset + 25);
      const { data, error } = await window.db
        .from('technology_opportunities')
        .insert(batch)
        .select('id');
      if (error) {
          throw new Error(
            `Approved ${toApprove.length} existing drafts and imported ${imported} new records before a batch failed: ${error.message}`
          );
      }
      toProcess.push(...(data || []).map(record => record.id));
      imported += batch.length;
      status.textContent = `Imported ${imported} of ${toInsert.length} new cards…`;
    }

    const processingFailures = [];
    for (let offset = 0; offset < toProcess.length; offset += 3) {
      const batch = toProcess.slice(offset, offset + 3);
      const results = await Promise.all(batch.map(async opportunityId => {
        const { data, error } = await window.db.functions.invoke('on-technology-approved', {
          body: { opportunity_id: opportunityId },
        });
        return {
          opportunityId,
          error: error || (data && data.error ? new Error(data.error) : null),
        };
      }));
      processingFailures.push(...results.filter(result => result.error));
      status.textContent = `Generating recommendations for ${Math.min(offset + batch.length, toProcess.length)} of ${toProcess.length} approved records…`;
    }

    status.textContent =
      `Import complete: ${imported} added, ${toApprove.length} existing drafts approved, ` +
      `${alreadyApproved} already approved, ${archived} archived matches retained with new approved entries.` +
      (processingFailures.length
        ? ` Recommendation generation failed for ${processingFailures.length} records. Open each approved record and select "Refresh recommendations".`
        : ` Recommendations generated for ${toProcess.length} approved records.`);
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
