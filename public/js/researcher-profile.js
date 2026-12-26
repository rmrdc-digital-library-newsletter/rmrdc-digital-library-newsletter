(function () {
  const loading = document.getElementById('profileLoading');
  const errorMessage = document.getElementById('profileError');
  const emptyMessage = document.getElementById('profileEmpty');
  const content = document.getElementById('profileContent');
  const query = new URLSearchParams(window.location.search);
  const researcherId = query.get('id') || '';
  const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

  function showError(message) {
    loading.hidden = true;
    errorMessage.textContent = message;
    errorMessage.hidden = false;
  }

  function makeTag(text) {
    const tag = document.createElement('span');
    tag.className = 'research-profile-tag';
    tag.textContent = text;
    return tag;
  }

  function initials(name) {
    return name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase() || 'R';
  }

  function renderTechnologies(rows) {
    const technologyList = document.getElementById('technologyList');
    technologyList.replaceChildren();
    rows.forEach(row => {
      const card = document.createElement('article');
      card.className = 'research-profile-work-card';

      const meta = document.createElement('div');
      meta.className = 'research-profile-work-meta';
      if (row.sector) {
        const sector = document.createElement('span');
        sector.textContent = row.sector;
        meta.append(sector);
      }
      if (row.trl) {
        const trl = document.createElement('span');
        trl.textContent = `TRL ${row.trl}`;
        meta.append(trl);
      }

      const title = document.createElement('h3');
      title.textContent = row.title || 'Untitled technology';
      const summary = document.createElement('p');
      summary.textContent = row.short_summary || 'Explore this RMRDC-approved technology opportunity.';
      const link = document.createElement('a');
      link.href = `technology-opportunity.html?id=${encodeURIComponent(row.opportunity_id)}`;
      link.textContent = 'Explore opportunity →';
      link.setAttribute('aria-label', `Explore ${row.title || 'technology opportunity'}`);

      card.append(meta, title, summary, link);
      technologyList.append(card);
    });
  }

  function setProfileName(name) {
    const safeName = name || 'RMRDC Researcher';
    document.getElementById('researcherName').textContent = safeName;
    document.getElementById('researcherInitials').textContent = initials(safeName);
    document.title = `${safeName} | RMRDC Researcher Profile`;
  }

  async function loadProfile() {
    if (!uuidPattern.test(researcherId)) {
      showError('This researcher profile link is missing a valid profile ID.');
      return;
    }
    if (!window.db) {
      showError('The profile service is unavailable right now. Please try again later.');
      return;
    }

    const { data, error } = await window.db
      .from('public_researcher_portfolio')
      .select('researcher_id,researcher_name,institution,opportunity_id,title,short_summary,sector,trl,created_at')
      .eq('researcher_id', researcherId)
      .order('created_at', { ascending: false })
      .limit(24);

    loading.hidden = true;
    if (error) {
      console.error('Public researcher profile could not be loaded:', error);
      showError(error.code === '42P01' || error.code === 'PGRST205'
        ? 'The public profile feature is not configured yet. Please ask the RMRDC administrator to apply the researcher portfolio database update.'
        : 'We could not load this researcher profile. Please try again later.');
      return;
    }

    const rows = data || [];
    if (!rows.length) {
      emptyMessage.textContent = 'This researcher has no RMRDC-approved technologies to display yet.';
      emptyMessage.hidden = false;
      return;
    }

    const name = rows.find(row => row.researcher_name)?.researcher_name || 'RMRDC Researcher';
    const institution = rows.find(row => row.institution)?.institution;
    setProfileName(name);
    document.getElementById('researcherInstitution').textContent = institution || 'RMRDC Research-to-Industry';

    const sectors = [...new Set(rows.map(row => String(row.sector || '').trim()).filter(Boolean))];
    const areas = document.getElementById('researchAreas');
    const focus = document.getElementById('researchFocus');
    areas.replaceChildren(...sectors.slice(0, 4).map(makeTag));
    focus.replaceChildren(...sectors.slice(0, 6).map(makeTag));
    if (!sectors.length) focus.textContent = 'Research areas will appear as approved work is added.';

    document.getElementById('technologyCount').textContent = String(rows.length);
    document.getElementById('sectorCount').textContent = String(sectors.length);
    const maxTrl = Math.max(...rows.map(row => Number(row.trl) || 0));
    document.getElementById('highestTrl').textContent = maxTrl ? `TRL ${maxTrl}` : '—';
    renderTechnologies(rows);
    content.hidden = false;
  }

  document.getElementById('shareProfile').addEventListener('click', async () => {
    const message = document.getElementById('shareMessage');
    try {
      await navigator.clipboard.writeText(window.location.href);
      message.textContent = 'Profile link copied.';
    } catch (error) {
      console.error('Could not copy researcher profile link:', error);
      message.textContent = 'Copy is unavailable here. You can copy the page address from your browser.';
    }
  });

  loadProfile().catch(error => {
    console.error('Public researcher profile failed to load:', error);
    showError('We could not load this researcher profile. Please try again later.');
  });
})();
