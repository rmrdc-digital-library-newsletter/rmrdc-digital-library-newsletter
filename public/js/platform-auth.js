/* RMRDC platform authentication + role routing. Database-aligned with profiles + role profile tables. */
(function(){
  const ROLE_ROUTES={researcher:'researcher-portal.html',investor:'investor-portal.html',fabricator:'fabricator-portal.html',library_user:'library-user-portal.html',admin:'admin/index.html',editor:'admin/index.html'};
  const USER_ROLES=['researcher','investor','fabricator','library_user','admin','editor'];
  const safeRole=r=>USER_ROLES.includes(r)?r:'library_user';
  const resolveRole=(user,platformProfile,legacyProfile,researcherProfile)=>{
    const metadataRole=user?.user_metadata?.role;
    if(researcherProfile) return 'researcher';
    if(['admin','editor'].includes(metadataRole)||['admin','editor'].includes(legacyProfile?.role)) {
      return ['admin','editor'].includes(metadataRole) ? metadataRole : legacyProfile.role;
    }
    if(['researcher','investor','fabricator','library_user'].includes(metadataRole)) return metadataRole;
    if(['researcher','investor','fabricator','library_user'].includes(platformProfile?.role)) return platformProfile.role;
    if(['researcher','investor','fabricator','library_user'].includes(legacyProfile?.role)) return legacyProfile.role;
    return 'library_user';
  };
  let routePromise = null;
  let authLoading = Boolean(window.db?.auth);
  let authSession = null;
  let resolveAuthReady;
  const authReady = new Promise(resolve => { resolveAuthReady = resolve; });

  function finishAuthInitialization(session){
    if(!authLoading)return;
    authSession=session||null;
    authLoading=false;
    resolveAuthReady(authSession);
  }

  if(window.db?.auth){
    window.db.auth.onAuthStateChange((_event,session)=>{
      authSession=session||null;
      finishAuthInitialization(authSession);
    });
    window.db.auth.getSession().then(({data,error})=>{
      if(error){
        console.error('Initial Supabase session lookup failed:',error);
        finishAuthInitialization(null);
        return;
      }
      finishAuthInitialization(data?.session||null);
    }).catch(error=>{
      console.error('Initial Supabase session lookup failed:',error);
      finishAuthInitialization(null);
    });
  }else{
    finishAuthInitialization(null);
  }

  const isPortalRole=role=>['researcher','investor','fabricator','library_user'].includes(role);

  async function addUserRole(user,role){
    if(!window.db||!user?.id)throw new Error('Authentication service is not configured.');
    if(!isPortalRole(role))throw new Error('This portal role cannot be assigned to an account.');
    const {data:existing,error:readError}=await window.db.from('user_roles').select('role').eq('user_id',user.id).eq('role',role).maybeSingle();
    if(readError)throw readError;
    if(existing)return;
    const {error}=await window.db.from('user_roles').insert({user_id:user.id,role});
    if(error&&error.code!=='23505')throw error;
  }

  function getCachedProfile(){
    try {
      return JSON.parse(localStorage.getItem('rmrdc_platform_profile') || 'null');
    } catch (error) {
      console.warn('Platform profile cache is unreadable:', error);
      return null;
    }
  }

  function setCachedProfile(identity, fallbackUser){
    const user = identity?.user || fallbackUser || {};
    const baseProfile = identity?.baseProfile || {};
    const detail = identity?.detail || {};
    const role = safeRole(identity?.role || baseProfile.role || 'library_user');
    const profile = {
      id: user.id || baseProfile.id || '',
      full_name: baseProfile.full_name || detail.full_name || user.email || 'RMRDC User',
      role,
      organisation: baseProfile.organisation || detail.organisation || '',
      location: detail.location || baseProfile.location || '',
      interests: Array.isArray(baseProfile.research_areas) ? baseProfile.research_areas : (Array.isArray(detail.research_areas) ? detail.research_areas : []),
      email: user.email || baseProfile.email || '',
      research_areas: Array.isArray(baseProfile.research_areas) ? baseProfile.research_areas : (Array.isArray(detail.research_areas) ? detail.research_areas : [])
    };
    try {
      localStorage.setItem('rmrdc_platform_profile', JSON.stringify(profile));
    } catch (error) {
      console.warn('Unable to cache platform profile:', error);
    }
    return profile;
  }

  async function getSafeProfileRow(tableName, keyName, value){
    if(!window.db || !tableName || !keyName) return null;
    try {
      const {data,error}=await window.db.from(tableName).select('*').eq(keyName, value).maybeSingle();
      if(error && error.code !== 'PGRST116') {
        console.warn(`Profile lookup failed for ${tableName}:`, error);
        return null;
      }
      return data || null;
    } catch (error) {
      console.warn(`Profile lookup error for ${tableName}:`, error);
      return null;
    }
  }

  async function getRoleProfile(tableName, value, preferredKey = 'profile_id'){
    const alternateKey = preferredKey === 'profile_id' ? 'user_id' : 'profile_id';
    return await getSafeProfileRow(tableName, preferredKey, value) || await getSafeProfileRow(tableName, alternateKey, value);
  }

  async function getPlatformIdentity(preferredRoles=[]){
    if(!window.db) throw new Error('Authentication service is not configured.');
    await authReady;
    const {data:{session}}=await window.db.auth.getSession();
    authSession=session||null;
    if(!authSession?.user){try{localStorage.removeItem('rmrdc_platform_profile')}catch(e){console.warn('Unable to clear stale platform profile cache:',e)}return null;}
    const {data:{user},error}=await window.db.auth.getUser();
    if(error) throw error;
    if(!user){try{localStorage.removeItem('rmrdc_platform_profile')}catch(e){console.warn('Unable to clear stale platform profile cache:',e)}return null;}

    const [platformProfile,legacyProfile,researcherProfile]=await Promise.all([
      getSafeProfileRow('platform_profiles','user_id',user.id),
      getSafeProfileRow('profiles','id',user.id),
      getRoleProfile('researcher_profiles',user.id,'profile_id')
    ]);
    let roleRows=[];
    const {data:storedRoles,error:rolesError}=await window.db.from('user_roles').select('role').eq('user_id',user.id);
    if(rolesError){
      if(!['42P01','PGRST205'].includes(rolesError.code))throw rolesError;
      console.warn('The user_roles migration is not installed; using the account primary role.');
    }else{
      roleRows=storedRoles||[];
    }
    if(!platformProfile&&!legacyProfile&&!researcherProfile) throw new Error('Your account profile is missing. Please use the central registration page or contact RMRDC support.');
    if(!platformProfile&&legacyProfile?.role==='viewer') throw new Error('Your account setup is incomplete. Please sign in through the central account page or contact RMRDC support.');

    const baseProfile={...(legacyProfile||{}),...(platformProfile||{})};
    baseProfile.id=user.id;
    baseProfile.full_name=platformProfile?.full_name||legacyProfile?.full_name||user.user_metadata?.full_name||user.email;
    baseProfile.organisation=platformProfile?.organisation||legacyProfile?.organisation||'';
    baseProfile.research_areas=Array.isArray(platformProfile?.interest_data)?platformProfile.interest_data:(Array.isArray(legacyProfile?.research_areas)?legacyProfile.research_areas:[]);
    const roles=[...new Set([
      ...roleRows.map(row=>row.role).filter(isPortalRole),
      ...(isPortalRole(platformProfile?.role)?[platformProfile.role]:[]),
      ...(isPortalRole(legacyProfile?.role)?[legacyProfile.role]:[]),
      ...(researcherProfile?['researcher']:[]),
      ...(isPortalRole(user.user_metadata?.role)?[user.user_metadata.role]:[])
    ])];
    const role=preferredRoles.find(candidate=>roles.includes(candidate))||resolveRole(user,platformProfile,legacyProfile,researcherProfile);
    if(isPortalRole(role)&&!roles.includes(role))roles.push(role);
    const roleTables={researcher:['researcher_profiles','profile_id'],investor:['investor_profiles_v2','user_id'],library_user:['library_user_profiles','user_id'],fabricator:['fabricator_profiles_v2','user_id']};
    const detail=roleTables[role]?await getRoleProfile(roleTables[role][0],user.id,roleTables[role][1]):null;
    const identity={user,baseProfile,detail,role,roles};
    setCachedProfile(identity,user);
    return identity;
  }

  async function ensureProfileFromMetadata(user){
    if(!user||!window.db)return null;
    const platformProfile=await getSafeProfileRow('platform_profiles','user_id',user.id);
    if(platformProfile?.role)return platformProfile;
    const existing=await getSafeProfileRow('profiles','id',user.id);
    if(existing?.role&&existing.role!=='viewer')return existing;
    const requestedRole=['researcher','investor','fabricator','library_user'].includes(user.user_metadata?.role)?user.user_metadata.role:'library_user';
    if(existing?.role==='viewer'){
      const {data,error}=await window.db.from('profiles').update({role:requestedRole,full_name:existing.full_name||user.user_metadata?.full_name||user.email,email:user.email}).eq('id',user.id).select('*').single();
      if(error)throw new Error('Your account profile could not be completed. Please contact RMRDC support.');
      return data;
    }
    throw new Error('Your account profile has not been created. Please contact RMRDC support.');
  }

  async function routeAuthenticatedUser(){
    const identity=await getPlatformIdentity();
    if(!identity) throw new Error('No authenticated account was found. Please sign in again.');
    const cached = setCachedProfile(identity, identity.user);
    localStorage.setItem('rmrdc_platform_profile', JSON.stringify(cached));
    return identity;
  }

  async function routeAfterLogin(){
    if(routePromise) return routePromise;
    routePromise = routeAfterLoginOnce();
    try { return await routePromise; } finally { routePromise = null; }
  }

  async function routeAfterLoginOnce(){
    if(!window.db || !window.db.auth || !window.db.auth.getUser){
      throw new Error('Authentication service is not configured.');
    }
    const {data:{user},error}=await window.db.auth.getUser();
    if(error)throw error;
    if(!user){
      try { localStorage.removeItem('rmrdc_platform_profile'); } catch (e) { console.warn('Unable to clear stale platform profile cache:', e); }
      throw new Error('Your session has expired. Please sign in again.');
    }
    await ensureProfileFromMetadata(user);
    try {
      const {error}=await window.db.functions.invoke('send-welcome-email');
      if(error)throw error;
    } catch(error) {
      console.warn('Welcome email could not be sent:',error);
    }
    const requested= new URLSearchParams(window.location.search).get('next');
    const requestedPath=requested?.split(/[?#]/)[0]?.replace(/^\/+/,'');
    const requestedRouteRole=Object.keys(ROLE_ROUTES).find(role=>ROLE_ROUTES[role]===requestedPath);
    const queryRole=new URLSearchParams(window.location.search).get('role');
    const requestedPortalRole=isPortalRole(queryRole)?queryRole:(isPortalRole(requestedRouteRole)?requestedRouteRole:null);
    let identity=await routeAuthenticatedUser();
    if(requestedPortalRole&&!identity.roles?.includes(requestedPortalRole)){
      try{
        await addUserRole(user,requestedPortalRole);
        identity=await getPlatformIdentity([requestedPortalRole]);
      }catch(activationError){
        console.error(`Could not activate the ${requestedPortalRole} portal:`,activationError);
        throw new Error(`We could not activate the ${requestedPortalRole} portal for this account. Please try again or contact RMRDC support.`);
      }
    }
    const rawMaterialsPath=['raw-materials/index.html','raw-materials/material.html'].includes(requestedPath);
    const safeRequested=requested && !requested.startsWith('//') && !/^[a-z][a-z\d+.-]*:/i.test(requested) && !/[\\]/.test(requested) && ((requestedRouteRole&&identity.roles?.includes(requestedRouteRole)) || (rawMaterialsPath&&identity.roles?.some(isPortalRole))) ? requested : '';
    if(safeRequested){window.location.replace(safeRequested);return identity;}
    const redirectRole=requestedPortalRole&&identity.roles?.includes(requestedPortalRole)?requestedPortalRole:identity.role;
    if(identity && ROLE_ROUTES[redirectRole]) {
      const currentPath = window.location.pathname.split('/').pop() || 'index.html';
      if(['login.html','login','subscribe.html','subscribe','index.html',''].includes(currentPath)) {
        window.location.replace(ROLE_ROUTES[redirectRole]);
      }
    }
    if(!identity || !ROLE_ROUTES[redirectRole]) throw new Error('Your account role is not configured for a portal.');
    return identity;
  }

  async function guardPage(allowedRoles){
    try {
      const identity=await getPlatformIdentity(allowedRoles||[]);
      const currentPath=window.location.pathname.split('/').pop()||'index.html';
      if(!identity){window.location.href=`/login.html?next=${encodeURIComponent(window.location.pathname+window.location.search+window.location.hash)}`;return null;}
      if(currentPath==='library-user-portal.html'&&['admin','editor'].includes(identity.role)){document.body.classList.remove('portal-pending');return identity;}
      if(allowedRoles&&!allowedRoles.some(role=>identity.roles?.includes(role)||identity.role===role)){const redirectRole=identity.roles?.find(role=>ROLE_ROUTES[role]);window.location.href=ROLE_ROUTES[redirectRole]||'researcher-login.html';return null;}
      document.documentElement.classList.remove('auth-pending');
      document.body.classList.remove('portal-pending');
      return identity;
    } catch(error) {
      console.error('Protected route authentication failed:',error);
      document.documentElement.classList.remove('auth-pending');
      document.body.classList.remove('portal-pending');
      const notice=document.createElement('main');
      notice.className='auth-guard-error';
      notice.setAttribute('role','alert');
      notice.textContent='We could not verify your RMRDC account. Please refresh or sign in again.';
      document.body.replaceChildren(notice);
      return null;
    }
  }
  window.RMRDCAuth={ROLE_ROUTES,getPlatformIdentity,ensureProfileFromMetadata,routeAuthenticatedUser,guardPage,routeAfterLogin,addUserRole,get authState(){return {isLoading:authLoading,session:authSession};}};
})();
