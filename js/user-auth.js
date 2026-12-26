const loginForm = document.getElementById('loginForm');
const loginMessage = document.getElementById('loginMessage');
const loginButton = loginForm?.querySelector('button[type="submit"]');
const resetPasswordButton = document.getElementById('resetPasswordBtn');
const registerLink = document.getElementById('registerLink');
const loginPanel = document.getElementById('loginPanel');
const loginTitle = document.getElementById('loginTitle');
const loginDescription = document.getElementById('loginDescription');
const loginKicker = document.getElementById('loginKicker');
const loginSystemName = document.getElementById('loginSystemName');
const loginWelcomeTitle = document.getElementById('loginWelcomeTitle');
const loginWelcomeDescription = document.getElementById('loginWelcomeDescription');
const loginReturnLink = document.getElementById('loginReturnLink');
const loginParams = new URLSearchParams(window.location.search);
const portalRoles = ['library_user', 'researcher', 'investor', 'fabricator'];
const roleRoutes = {
  library_user: 'library-user-portal.html',
  researcher: 'researcher-portal.html',
  investor: 'investor-portal.html',
  fabricator: 'fabricator-portal.html'
};
const portalDetails = {
  library_user: {
    name: 'User Dashboard',
    system: 'RMRDC User Dashboard',
    kicker: 'USER DASHBOARD ACCESS',
    title: 'Sign in to your dashboard',
    description: 'Access your saved publications, research interests and library updates.',
    registerText: 'Create an account',
    registerHref: 'subscribe.html?tab=register&role=library_user'
  },
  researcher: {
    name: 'Researcher Portal',
    system: 'RMRDC Researcher Workspace',
    kicker: 'RESEARCHER PORTAL ACCESS',
    title: 'Sign in to your researcher portal',
    description: 'Manage your research profile, technology submissions and engagement activity.',
    registerText: 'Create researcher account',
    registerHref: 'researcher-register.html'
  },
  investor: {
    name: 'Investor Portal',
    system: 'RMRDC Investor Workspace',
    kicker: 'INVESTOR PORTAL ACCESS',
    title: 'Sign in to your investor portal',
    description: 'Discover research-backed opportunities and manage your investment interests.',
    registerText: 'Create an investor account',
    registerHref: 'subscribe.html?tab=register&role=investor'
  },
  fabricator: {
    name: 'Fabricator Portal',
    system: 'RMRDC Fabricator Workspace',
    kicker: 'FABRICATOR PORTAL ACCESS',
    title: 'Sign in to your fabricator portal',
    description: 'Find technology opportunities and manage fabrication collaboration requests.',
    registerText: 'Create a fabricator account',
    registerHref: 'subscribe.html?tab=register&role=fabricator'
  }
};
const requestedPath = loginParams.get('next')?.split(/[?#]/)[0]?.replace(/^\/+/, '');
const roleFromNext = Object.entries(roleRoutes).find(([, route]) => route === requestedPath)?.[0];
const requestedRole = portalRoles.includes(loginParams.get('role'))
  ? loginParams.get('role')
  : roleFromNext;
const portal = portalDetails[requestedRole];

function showLoginMessage(message, isError = false) {
  if (!loginMessage) return;
  loginMessage.textContent = message;
  loginMessage.classList.remove('hidden');
  loginMessage.classList.toggle('error', isError);
}

if (portal) {
  if (loginPanel) loginPanel.hidden = false;
  if (loginTitle) loginTitle.textContent = portal.title;
  if (loginDescription) loginDescription.textContent = portal.description;
  if (loginKicker) loginKicker.textContent = portal.kicker;
  if (loginSystemName) loginSystemName.textContent = portal.system;
  if (loginWelcomeTitle) loginWelcomeTitle.textContent = portal.name;
  if (loginWelcomeDescription) loginWelcomeDescription.textContent = portal.description;
  if (loginReturnLink) {
    loginReturnLink.href = 'index.html#portals';
    loginReturnLink.textContent = '← Choose a different portal';
  }
  if (registerLink) {
    registerLink.href = portal.registerHref;
    registerLink.textContent = portal.registerText;
  }
  document.title = `${portal.name} Sign In | RMRDC`;
} else {
  if (loginPanel) loginPanel.hidden = true;
  window.location.replace('index.html#portals');
}

async function redirectIfLoggedIn() {
  if (!portal) return;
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
