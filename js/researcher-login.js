(function () {
  const form = document.getElementById('researcherLoginForm');
  const message = document.getElementById('researcherLoginMessage');
  const submit = document.getElementById('researcherLoginSubmit');

  function showMessage(text, isError = false) {
    message.textContent = text;
    message.classList.remove('hidden');
    message.classList.toggle('error', isError);
  }

  async function openExistingResearcherSession() {
    if (!window.db) return;
    const { data: { session } } = await window.db.auth.getSession();
    if (!session?.user) return;
    const identity = await window.RMRDCAuth?.getPlatformIdentity(['researcher']);
    if (identity?.roles?.includes('researcher')) {
      sessionStorage.setItem('rmrdc_researcher_verified', 'true');
      window.location.replace('researcher-portal.html');
    }
  }

  form?.addEventListener('submit', async event => {
    event.preventDefault();
    if (!window.db) return showMessage('Authentication service is not configured.', true);
    submit.disabled = true;
    showMessage('Signing in...');
    try {
      const email = document.getElementById('researcherLoginEmail').value.trim().toLowerCase();
      const password = document.getElementById('researcherLoginPassword').value;
      const { data, error } = await window.db.auth.signInWithPassword({ email, password });
      if (error) throw error;
      if (!data.session?.user) throw new Error('Please confirm your email before signing in.');

      const identity = await window.RMRDCAuth?.getPlatformIdentity(['researcher']);
      if (!identity?.roles?.includes('researcher')) {
        throw new Error('This account is not registered as a researcher.');
      }

      sessionStorage.setItem('rmrdc_researcher_verified', 'true');
      window.location.replace('researcher-portal.html');
    } catch (error) {
      console.error('Researcher sign-in failed:', error);
      showMessage(error.message || 'Unable to sign in.', true);
    } finally {
      submit.disabled = false;
    }
  });

  openExistingResearcherSession().catch(error => console.warn('Existing researcher session check failed:', error));
})();