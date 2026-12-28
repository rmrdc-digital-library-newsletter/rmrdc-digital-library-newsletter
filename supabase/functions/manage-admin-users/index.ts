import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient, type SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2";

const allowedOrigins = (Deno.env.get("CORS_ALLOWED_ORIGINS") ||
  "https://rmrdc-cas.netlify.app,https://rmrdc-cas.com.ng,http://localhost:3000,http://127.0.0.1:3000")
  .split(",").map(origin => origin.trim()).filter(Boolean);

function corsHeaders(req: Request) {
  const origin = req.headers.get("origin") || "";
  return {
    "Access-Control-Allow-Origin": allowedOrigins.includes(origin) ? origin : "null",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

function json(req: Request, body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(req), "Content-Type": "application/json" },
  });
}

async function listAccounts(admin: SupabaseClient<any>) {
  const accounts = [];
  for (let page = 1; ; page += 1) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error(`Could not list accounts: ${error.message}`);
    accounts.push(...data.users);
    if (data.users.length < 1000) break;
  }

  const users = [];
  const { data: protectedAccounts, error: protectedError } = await admin
    .from("super_admins")
    .select("user_id");
  if (protectedError) throw new Error(`Could not verify protected accounts: ${protectedError.message}`);
  const protectedIds = new Set((protectedAccounts || []).map(account => account.user_id));
  for (let offset = 0; offset < accounts.length; offset += 500) {
    const batch = accounts.slice(offset, offset + 500);
    const { data: profiles, error } = await admin
      .from("profiles")
      .select("id,full_name,role")
      .in("id", batch.map(user => user.id));
    if (error) throw new Error(`Could not list account profiles: ${error.message}`);

    const profilesById = new Map((profiles || []).map(profile => [profile.id, profile]));
    users.push(...batch.map(user => {
      const profile = profilesById.get(user.id);
      return {
        id: user.id,
        email: user.email || "",
        full_name: profile?.full_name || user.user_metadata?.full_name || "",
        role: profile?.role || "viewer",
        invited: Boolean(user.invited_at && !user.confirmed_at),
        is_super_admin: protectedIds.has(user.id),
      };
    }));
  }
  return users.sort((a, b) => (a.full_name || a.email).localeCompare(b.full_name || b.email));
}

serve(async req => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  if (req.method !== "POST") return json(req, { error: "Method not allowed." }, 405);

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return json(req, { error: "Admin account management is not configured." }, 503);
  }

  const authorization = req.headers.get("Authorization") || "";
  const token = authorization.replace(/^Bearer\s+/i, "");
  if (!token) return json(req, { error: "Sign in to continue." }, 401);

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data: authData, error: authError } = await userClient.auth.getUser(token);
  if (authError || !authData.user) return json(req, { error: "Your session is invalid. Sign in again." }, 401);

  const admin = createClient(supabaseUrl, serviceRoleKey);
  const actorId = authData.user.id;
  const { data: superAdmin, error: privilegeError } = await admin
    .from("super_admins")
    .select("user_id")
    .eq("user_id", actorId)
    .maybeSingle();
  if (privilegeError) {
    console.error("Super Admin lookup failed:", privilegeError);
    return json(req, { error: "Could not verify Super Admin access. Apply the Super Admin database upgrade." }, 503);
  }

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json(req, { error: "A valid JSON request is required." }, 400);
  }

  if (body.action === "list") {
    if (!superAdmin) return json(req, { is_super_admin: false });
    try {
      return json(req, { is_super_admin: true, users: await listAccounts(admin) });
    } catch (error) {
      console.error("Could not load accounts for Super Admin:", error);
      return json(req, { error: error instanceof Error ? error.message : "Could not load accounts." }, 500);
    }
  }

  if (!superAdmin) return json(req, { error: "Super Admin access is required." }, 403);

  if (body.action === "set-admin") {
    const userId = String(body.user_id || "");
    if (!/^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(userId) || typeof body.is_admin !== "boolean") {
      return json(req, { error: "Choose an account and specify whether Admin access should be enabled." }, 400);
    }

    const { data: target, error: targetError } = await admin.auth.admin.getUserById(userId);
    if (targetError || !target.user) return json(req, { error: "The selected account could not be found." }, 404);

    const { data: targetProfile, error: profileError } = await admin
      .from("profiles")
      .select("id")
      .eq("id", userId)
      .maybeSingle();
    if (profileError) return json(req, { error: `Could not verify the selected account: ${profileError.message}` }, 500);
    if (!targetProfile) {
      const { error: createProfileError } = await admin.from("profiles").insert({
        id: userId,
        full_name: target.user.user_metadata?.full_name || target.user.email || "RMRDC staff",
        role: "viewer",
      });
      if (createProfileError) return json(req, { error: `Could not prepare the selected account: ${createProfileError.message}` }, 500);
    }

    const { data: role, error: roleError } = await admin.rpc("set_managed_admin_role", {
      p_actor_id: actorId,
      p_user_id: userId,
      p_is_admin: body.is_admin,
    });
    if (roleError) {
      const status = roleError.message.includes("Super Admin accounts") ? 400 : 500;
      return json(req, { error: roleError.message }, status);
    }
    return json(req, { ok: true, role });
  }

  if (body.action === "invite") {
    const email = String(body.email || "").trim().toLowerCase();
    const fullName = String(body.full_name || "").trim();
    let redirectTo: URL;
    try {
      redirectTo = new URL(String(body.redirect_to || ""));
    } catch {
      return json(req, { error: "The invitation redirect URL is invalid." }, 400);
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !fullName) {
      return json(req, { error: "Enter the new admin's full name and a valid email address." }, 400);
    }
    if (!allowedOrigins.includes(redirectTo.origin) || redirectTo.pathname !== "/reset-password.html") {
      return json(req, { error: "The invitation must redirect to the approved password setup page." }, 400);
    }

    const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
      data: { full_name: fullName },
      redirectTo: redirectTo.toString(),
    });
    if (error || !data.user) {
      const message = error?.message || "The invitation could not be created.";
      const status = /already|registered|exists/i.test(message) ? 409 : 400;
      return json(req, {
        error: status === 409
          ? "An account already exists for this email. Find it in the account list and grant Admin access."
          : `Could not invite this account: ${message}`,
      }, status);
    }

    const { error: profileError } = await admin.from("profiles").upsert({
      id: data.user.id,
      full_name: fullName,
      role: "viewer",
    }, { onConflict: "id", ignoreDuplicates: true });
    if (profileError) {
      console.error("Admin invite sent but profile setup failed:", profileError);
      return json(req, {
        error: "The invitation was sent, but the account profile could not be prepared. Retry after the person accepts the invite.",
        invitation_sent: true,
      }, 500);
    }

    const { error: roleError } = await admin.rpc("set_managed_admin_role", {
      p_actor_id: actorId,
      p_user_id: data.user.id,
      p_is_admin: true,
    });
    if (roleError) {
      console.error("Admin invite sent but Admin access could not be assigned:", roleError);
      return json(req, {
        error: "The invitation was sent, but Admin access could not be assigned. Find the account in the list and retry.",
        invitation_sent: true,
      }, 500);
    }
    return json(req, { ok: true, invited: true, email });
  }

  return json(req, { error: "Unknown account-management action." }, 400);
});
