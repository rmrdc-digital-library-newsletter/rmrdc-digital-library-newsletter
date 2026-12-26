const ALLOWED_ADMIN_ROLES = new Set(['admin', 'editor']);

function response(statusCode, body) {
  return {
    statusCode,
    headers: {
      'Cache-Control': 'no-store',
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(body)
  };
}

async function requireAdmin(event) {
  const authorization = event.headers?.authorization || event.headers?.Authorization || '';
  const match = /^Bearer\s+(\S+)$/i.exec(authorization);
  if (!match) {
    return { error: response(401, { error: 'A valid Supabase access token is required.' }) };
  }

  const supabaseUrl = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anonKey = process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !anonKey) {
    console.error('Admin Gemini function is missing Supabase URL or anon key configuration.');
    return { error: response(503, { error: 'Admin authorization is not configured.' }) };
  }

  const baseUrl = supabaseUrl.replace(/\/+$/, '');
  const headers = { apikey: anonKey, Authorization: `Bearer ${match[1]}` };
  try {
    const userResponse = await fetch(`${baseUrl}/auth/v1/user`, { headers });
    if (userResponse.status === 401 || userResponse.status === 403) {
      return { error: response(401, { error: 'Your admin session has expired. Sign in again.' }) };
    }
    if (!userResponse.ok) {
      console.error('Supabase admin token verification failed:', userResponse.status);
      return { error: response(503, { error: 'Could not verify the admin session. Please try again.' }) };
    }

    const user = await userResponse.json();
    if (!user?.id) {
      return { error: response(401, { error: 'Your admin session is invalid. Sign in again.' }) };
    }

    const profileUrl = new URL(`${baseUrl}/rest/v1/profiles`);
    profileUrl.searchParams.set('select', 'role');
    profileUrl.searchParams.set('id', `eq.${user.id}`);
    profileUrl.searchParams.set('limit', '1');
    const profileResponse = await fetch(profileUrl, { headers });
    if (profileResponse.status === 401 || profileResponse.status === 403) {
      return { error: response(401, { error: 'Your admin session has expired. Sign in again.' }) };
    }
    if (!profileResponse.ok) {
      console.error('Supabase admin role lookup failed:', profileResponse.status);
      return { error: response(503, { error: 'Could not verify admin permissions. Please try again.' }) };
    }

    const profiles = await profileResponse.json();
    if (!Array.isArray(profiles) || !ALLOWED_ADMIN_ROLES.has(profiles[0]?.role)) {
      return { error: response(403, { error: 'Admin or editor access is required.' }) };
    }

    return { user, role: profiles[0].role, token: match[1] };
  } catch (error) {
    console.error('Supabase admin authorization request failed:', error);
    return { error: response(503, { error: 'Could not verify admin permissions. Please try again.' }) };
  }
}

module.exports = { requireAdmin, response };
