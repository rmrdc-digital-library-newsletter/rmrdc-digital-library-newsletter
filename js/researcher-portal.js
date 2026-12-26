(function () {
  const rows = document.getElementById('technologyRows');
  const message = document.getElementById('technologyMessage');
  const form = document.getElementById('technologyForm');
  const submitSection = document.getElementById('submit');
  const search = document.getElementById('technologySearch');
  const status = document.getElementById('technologyStatus');
  let userId = null;
  let technologies = [];
  let channel = null;

  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const showMessage = (text, error = false) => { message.textContent = text; message.classList.remove('hidden'); message.classList.toggle('error', error); };

  function render() {
    const query = search.value.trim().toLowerCase();
    const filter = status.value;
    const visible = technologies.filter(item => (!filter || item.visibility === filter) && (!query || `${item.title} ${item.sector}`.toLowerCase().includes(query)));
    if (!visible.length) {
      rows.innerHTML = '<tr><td colspan="5" class="portal-empty">No technologies have been submitted yet.</td></tr>';
      return;
    }
    rows.innerHTML = visible.map(item => {
      const title = item.visibility === 'approved'
        ? `<a href="technology-opportunity.html?id=${encodeURIComponent(item.id)}">${escapeHtml(item.title)}</a>`
        : `<strong>${escapeHtml(item.title)}</strong>`;
      return `<tr><td>${title}<br /><small>${escapeHtml(item.short_summary || '')}</small></td><td>${escapeHtml(item.sector || '—')}</td><td>${item.trl ? `TRL ${escapeHtml(item.trl)}` : '—'}</td><td><span class="pill ${item.visibility === 'approved' ? 'green' : 'blue'}">${escapeHtml(item.visibility || 'draft')}</span></td><td>${escapeHtml(new Date(item.created_at).toLocaleDateString())}</td></tr>`;
    }).join('');
  }

  function openSubmitForm(event) {
    event?.preventDefault();
    submitSection.hidden = false;
    document.querySelectorAll('[aria-controls="submit"]').forEach(button => button.setAttribute('aria-expanded', 'true'));
    submitSection.scrollIntoView({ behavior: 'smooth' });
  }

  async function loadData() {
    const [technologyResult, interestResult, viewResult] = await Promise.all([
      window.db.from('technology_opportunities').select('id,title,sector,trl,visibility,short_summary,created_at').eq('created_by', userId).order('created_at', { ascending: false }),
      window.db.from('researcher_investor_interests').select('id', { count: 'exact', head: true }).eq('researcher_user_id', userId),
      window.db.from('view_events').select('*', { count: 'exact', head: true })
    ]);
    if (technologyResult.error && technologyResult.error.code !== '42P01') throw technologyResult.error;
    if (interestResult.error && interestResult.error.code !== '42P01') throw interestResult.error;
    if (viewResult.error) throw viewResult.error;
    technologies = technologyResult.data || [];
    const published = technologies.filter(item => item.visibility === 'approved').length;
    document.getElementById('submissionCount').textContent = technologies.length.toLocaleString();
    document.getElementById('publishedCount').textContent = published.toLocaleString();
    document.getElementById('interestCount').textContent = (interestResult.count || 0).toLocaleString();
    document.getElementById('viewCount').textContent = (viewResult.count || 0).toLocaleString();
    document.getElementById('submissionHint').textContent = technologies.length ? `${technologies.length - published} awaiting review` : 'No submissions yet';
    render();
  }

  async function init() {
    if (!window.db || !window.RMRDCAuth) return window.location.replace('login.html?role=researcher');
    const identity = await window.RMRDCAuth.guardPage(['researcher']);
    if (!identity) return;
    const user = identity.user;
    const profile = identity.baseProfile;
    document.body.classList.remove('portal-pending');
    userId = user.id;
    const name = profile?.full_name || user.user_metadata?.full_name || user.email;
    document.getElementById('researcherName').textContent = name;
    document.getElementById('researcherAvatar').textContent = name.split(/\s+/).map(part => part[0]).slice(0, 2).join('').toUpperCase();
    document.getElementById('welcomeTitle').textContent = `Welcome, ${name.split(/\s+/)[0]}`;
    document.getElementById('researcherInstitution').textContent = profile?.organisation || user.user_metadata?.organisation || 'Your RMRDC research-to-industry workspace.';
    const profilePreview = document.createElement('a');
    profilePreview.className = 'outline-btn';
    profilePreview.href = `researcher-profile.html?id=${encodeURIComponent(user.id)}`;
    profilePreview.target = '_blank';
    profilePreview.rel = 'noopener';
    profilePreview.textContent = 'Preview public profile';
    document.getElementById('openSubmit')?.parentElement.append(profilePreview);
    await loadData();
    channel = window.db.channel(`researcher-workspace-${user.id}`).on('postgres_changes', { event: '*', schema: 'public', table: 'technology_opportunities', filter: `created_by=eq.${user.id}` }, () => loadData().catch(console.warn)).subscribe();
  }

  let wizardStep = 1;
  const wizardNext = document.getElementById('wizardNext');
  const wizardBack = document.getElementById('wizardBack');
  const submitButton = document.getElementById('submitTechnology');
  function showWizardStep(step) {
    wizardStep = step;
    form.querySelectorAll('.wizard-step').forEach(panel => { panel.hidden = Number(panel.dataset.step) !== step; });
    form.querySelectorAll('.wizard-progress span').forEach((label, index) => label.classList.toggle('active', index + 1 === step));
    wizardBack.hidden = step === 1;
    wizardNext.hidden = step === 3;
    submitButton.hidden = step !== 3;
  }
  wizardNext?.addEventListener('click', () => {
    const current = form.querySelector(`.wizard-step[data-step="${wizardStep}"]`);
    if (![...current.querySelectorAll('[required]')].every(field => field.reportValidity())) return;
    showWizardStep(Math.min(3, wizardStep + 1));
  });
  wizardBack?.addEventListener('click', () => showWizardStep(Math.max(1, wizardStep - 1)));
  showWizardStep(1);

  form.addEventListener('submit', async event => {
    event.preventDefault();
    const submit = document.getElementById('submitTechnology');
    submit.disabled = true;
    showMessage('Submitting for RMRDC review...');
    try {
      const data = Object.fromEntries(new FormData(form));
      const leanCanvas = {
        problem: data.lean_problem,
        solution: data.lean_solution,
        uniqueValueProp: data.lean_unique_value_prop,
        unfairAdvantage: data.lean_unfair_advantage,
        customerSegments: data.lean_customer_segments,
        keyMetrics: data.lean_key_metrics,
        channels: data.lean_channels,
        costStructure: data.lean_cost_structure,
        revenueStreams: data.lean_revenue_streams
      };
      const dealEngineRecord = {
        hsCode: data.hs_code,
        marketMacro: { depositStates: String(data.deposit_states || '').split(',').map(item => item.trim()).filter(Boolean), annualImportGapNgn: Number(data.import_gap || 0) },
        financials: { pilotCapexNgn: Number(data.pilot_capex || 0), targetRaiseNgn: Number(data.target_raise || 0), estimatedPaybackMonths: Number(data.payback_months || 0), projectedGrossMarginPercent: Number(data.gross_margin || 0) },
        leanCanvas,
        technicalSpecs: { purityOrGrade: data.purity_grade, feedstockCapacityPerDay: data.feedstock_capacity, dueDiligenceDocs: String(data.due_diligence_docs || '').split(',').map(item => item.trim()).filter(Boolean) }
      };
      const payload = {
        title: data.title,
        sector: data.sector,
        trl: data.trl ? Number(data.trl) : null,
        researcher_name: data.researcher_name,
        problem_addressed: data.problem_addressed,
        short_summary: data.short_summary,
        raw_materials: String(data.raw_materials || '').split(',').map(item => item.trim()).filter(Boolean),
        supporting_documents: [dealEngineRecord],
        created_by: userId,
        visibility: 'under_review'
      };
      const { error } = await window.db.from('technology_opportunities').insert(payload);
      if (error) throw error;
      form.reset();
      showMessage('Technology submitted for RMRDC review.');
      await loadData();
    } catch (error) {
      showMessage(error.message || 'Submission failed.', true);
    } finally { submit.disabled = false; }
  });
  search.addEventListener('input', render);
  status.addEventListener('change', render);
  document.getElementById('researcherSignOut')?.addEventListener('click', async event => { event.preventDefault(); await window.db.auth.signOut(); window.location.replace('researcher-login.html'); });
  document.getElementById('openSubmit')?.addEventListener('click', openSubmitForm);
  init().catch(error => { console.error('Researcher portal failed to load:', error); window.location.replace('login.html?role=researcher'); });
})();