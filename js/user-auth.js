const loginForm = document.getElementById('loginForm');
const loginMessage = document.getElementById('loginMessage');
const loginButton = loginForm?.querySelector('button[type="submit"]');
const resetPasswordButton = document.getElementById('resetPasswordBtn');
const registerLink = document.getElementById('registerLink');
const loginParams = new URLSearchParams(window.location.search);
const requestedRole = loginParams.get('role');
const portalRoles = ['library_user', 'researcher', 'investor', 'fabricator'];

function showLoginMessage(message, isError = false) {
  if (!loginMessage) return;
  loginMessage.textContent = message;
  loginMessage.classList.remove('hidden');
  loginMessage.classList.toggle('error', isError);
}

if (portalRoles.includes(requestedRole) && registerLink) {
  registerLink.href = `subscribe.html?tab=register&role=${encodeURIComponent(requestedRole)}`;
}

async function redirectIfLoggedIn() {
  if (!window.db) {
    showLoginMessage('Sign-in is temporarily unavailable. Please try again later.', true);
    return;
  }
  try {
    const { data, error } = await window.db.auth.getSession();
    if (error) throw error;
    if (data?.session?.user) {
      if (!window.RMRDCAuth) throw new Error('Account routing is unavailable.');
      await window.RMRDCAuth.routeAfterLogin();
    }
  } catch (error) {
    console.error('Existing session routing failed:', error);
    showLoginMessage(error instanceof Error ? error.message : 'We could not verify your account session. Please sign in again.', true);
  }
}

loginForm?.addEventListener('submit', async event => {
  event.preventDefault();
  if (!window.db) {
    showLoginMessage('Sign-in is temporarily unavailable. Please try again later.', true);
    return;
  }

  const email = document.getElementById('loginEmail')?.value.trim().toLowerCase();
  const password = document.getElementById('loginPassword')?.value;
  if (!email || !password) return;

  if (loginButton) {
    loginButton.disabled = true;
    loginButton.textContent = 'Signing in…';
  }
  showLoginMessage('Signing in…');

  try {
    const { data, error } = await window.db.auth.signInWithPassword({ email, password });
    if (error) throw error;
    if (!data?.session) {
      showLoginMessage('Please confirm your email address before signing in.', true);
      return;
    }

    showLoginMessage('Sign-in successful. Opening your workspace.');
    if (!window.RMRDCAuth) throw new Error('Account routing is unavailable.');
    await window.RMRDCAuth.routeAfterLogin();
  } catch (error) {
    console.error('Sign-in failed:', error);
    showLoginMessage(error instanceof Error ? error.message : 'Sign-in failed. Check your email and password, then try again.', true);
  } finally {
    if (loginButton) {
      loginButton.disabled = false;
      loginButton.textContent = 'Sign in';
    }
  }
});

resetPasswordButton?.addEventListener('click', async () => {
  const email = document.getElementById('loginEmail')?.value.trim().toLowerCase();
  if (!email) {
    showLoginMessage('Enter your email address first, then choose “Forgot password?”.', true);
    document.getElementById('loginEmail')?.focus();
    return;
  }
  if (!window.db) {
    showLoginMessage('Password reset is temporarily unavailable. Please try again later.', true);
    return;
  }

  resetPasswordButton.disabled = true;
  try {
    const redirectTo = new URL('reset-password.html', window.location.href).href;
    const { error } = await window.db.auth.resetPasswordForEmail(email, { redirectTo });
    if (error) throw error;
    showLoginMessage('Password reset instructions have been sent to your email.');
  } catch (error) {
    console.error('Password reset request failed:', error);
    showLoginMessage('Password reset could not be sent. Please try again later.', true);
  } finally {
    resetPasswordButton.disabled = false;
  }
});

redirectIfLoggedIn();
