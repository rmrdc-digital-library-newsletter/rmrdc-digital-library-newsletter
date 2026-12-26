import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { buildWelcomeEmail } from "../_shared/email-content.ts";
import { sendTransactionalEmail } from "../_shared/netlify-email.ts";

const allowedOrigins = (Deno.env.get("CORS_ALLOWED_ORIGINS") ||
  "https://rmrdc-cas.com.ng,http://localhost:5500,http://127.0.0.1:5500,http://localhost:5501,http://127.0.0.1:5501")
  .split(",").map((origin) => origin.trim()).filter(Boolean);

function corsHeaders(req: Request) {
  const origin = req.headers.get("origin") || "";
  return {
    "Access-Control-Allow-Origin": allowedOrigins.includes(origin) ? origin : "null",
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

function jsonResponse(req: Request, body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(req), "Content-Type": "application/json" },
  });
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders(req) });
  }
  if (req.method !== "POST") {
    return jsonResponse(req, { error: "Method not allowed." }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ||
      Deno.env.get("SERVICE_ROLE_KEY");
    if (!serviceRoleKey) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not configured.");

    const authorization = req.headers.get("Authorization") || "";
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
    });
    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: authData, error: authError } = await userClient.auth.getUser();
    const user = authData?.user;
    if (authError || !user) {
      return jsonResponse(req, { error: "Not authenticated." }, 401);
    }
    if (!user.email_confirmed_at || !user.email) {
      return jsonResponse(req, { error: "Confirm your email before receiving a welcome message." }, 403);
    }

    const { data: profile, error: profileError } = await adminClient
      .from("profiles")
      .select("full_name")
      .eq("id", user.id)
      .maybeSingle();
    if (profileError) throw profileError;

    const { data: claimed, error: claimError } = await adminClient
      .rpc("claim_cas_welcome_email", { p_user_id: user.id });
    if (claimError) throw claimError;
    if (claimed !== true) {
      return jsonResponse(req, { sent: false, reason: "not_eligible_or_already_sent" });
    }

    const siteUrl = (Deno.env.get("SITE_URL") || "https://rmrdc-cas.com.ng").replace(/\/$/, "");
    const email = buildWelcomeEmail(
      profile?.full_name || user.user_metadata?.full_name || user.email,
      siteUrl,
    );

    try {
      await sendTransactionalEmail({
        to: user.email,
        subject: email.subject,
        text: email.text,
        html: email.html,
        idempotencyKey: `cas-welcome/${user.id}/v1`,
      });
    } catch (sendError) {
      const { error: finishError } = await adminClient.rpc("finish_cas_welcome_email", {
        p_user_id: user.id,
        p_sent: false,
      });
      if (finishError) console.error("Could not release failed welcome-email claim:", finishError);
      throw sendError;
    }

    const { error: finishError } = await adminClient.rpc("finish_cas_welcome_email", {
      p_user_id: user.id,
      p_sent: true,
    });
    if (finishError) throw finishError;
    return jsonResponse(req, { sent: true });
  } catch (error) {
    console.error("Welcome email delivery failed:", error);
    return jsonResponse(req, { error: "Welcome email could not be sent." }, 500);
  }
});
