const corsHeaders = {
  "Access-Control-Allow-Origin": (Deno.env.get("CORS_ALLOWED_ORIGINS") || "*").split(",")[0].trim(),
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...corsHeaders, "Content-Type": "application/json" },
});

const escapeHtml = (value: unknown) => String(value ?? "")
  .replaceAll("&", "&amp;")
  .replaceAll("<", "&lt;")
  .replaceAll(">", "&gt;")
  .replaceAll('"', "&quot;")
  .replaceAll("'", "&#039;");

const staffEmails = () => (Deno.env.get("RMRDC_STAFF_EMAILS") || Deno.env.get("ADMIN_EMAIL") || "")
  .split(",").map(email => email.trim().toLowerCase()).filter(Boolean);

async function sendEmail(to: string[], subject: string, html: string) {
  const key = Deno.env.get("RESEND_API_KEY");
  if (!key || !to.length) return { skipped: true };
  const from = Deno.env.get("NOTIFICATION_FROM_EMAIL") || "RMRDC Research-to-Industry <onboarding@resend.dev>";
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to, subject, html }),
  });
  if (!response.ok) throw new Error(await response.text());
  return await response.json();
}

async function resolveEmails(client: any, profiles: Array<{ id: string }>) {
  const users = await Promise.all(profiles.map(async profile => {
    const result = await client.auth.admin.getUserById(profile.id);
    return { id: profile.id, email: result.data?.user?.email || "" };
  }));
  return users.filter(user => user.email);
}

Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  try {
    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    if (!url || !serviceKey || !anonKey) return json({ error: "The notification service is temporarily unavailable." }, 500);

    const { createClient } = await import("https://esm.sh/@supabase/supabase-js@2");
    const authClient = createClient(url, anonKey, {
      global: { headers: { Authorization: request.headers.get("Authorization") || "" } },
    });
    const serviceClient = createClient(url, serviceKey);
    const { data: authData } = await authClient.auth.getUser();
    const actor = authData.user;
    if (!actor) return json({ error: "Authentication required." }, 401);

    const body = await request.json();
    const event = String(body.event || "");
    const testOnly = event === "test";
    const opportunityId = String(body.opportunity_id || "");
    if (!["submitted", "approved", "test"].includes(event) || !opportunityId) {
      return json({ error: "event and opportunity_id are required." }, 400);
    }

    const { data: opportunity, error: opportunityError } = await serviceClient
      .from("technology_opportunities")
      .select("id,title,sector,category,trl,short_summary,abstract,executive_summary,problem_addressed,market_summary,estimated_investment,created_by,approved_by,approved_at,visibility")
      .eq("id", opportunityId).single();
    if (opportunityError || !opportunity) return json({ error: "Technology opportunity not found." }, 404);

    const { data: actorProfile, error: actorProfileError } = await serviceClient.from("profiles").select("id,role").eq("id", actor.id).maybeSingle();
    if (actorProfileError) return json({ error: "Could not verify account access." }, 500);
    const isStaff = ["admin", "editor"].includes(actorProfile?.role);
    if (testOnly && actorProfile?.role !== "investor") return json({ error: "Investor access is required for a test email." }, 403);
    if (event === "submitted" && opportunity.created_by !== actor.id) return json({ error: "Only the submitting researcher can send this event." }, 403);
    if (event === "approved" && !isStaff) return json({ error: "Only RMRDC staff can send approval events." }, 403);
    if (testOnly) {
      if (opportunity.visibility !== "approved") return json({ error: "Only approved opportunities can be emailed." }, 403);
      const { data: subscriptions, error: subscriptionError } = await authClient
        .from("platform_subscriptions")
        .select("id")
        .eq("user_id", actor.id)
        .eq("status", "active")
        .or(`ends_at.is.null,ends_at.gt.${new Date().toISOString()}`)
        .limit(1);
      if (subscriptionError) return json({ error: "Could not verify subscription access." }, 500);
      if (!subscriptions?.length) return json({ error: "An active subscription is required to send a test email." }, 403);
      const { data: accessibleOpportunity, error: accessError } = await authClient
        .from("technology_opportunities")
        .select("id")
        .eq("id", opportunityId)
        .eq("visibility", "approved")
        .maybeSingle();
      if (accessError) return json({ error: "Could not verify opportunity access." }, 500);
      if (!accessibleOpportunity) return json({ error: "This approved opportunity is not available to your account." }, 403);
      if (!actor.email) return json({ error: "No email address is associated with this account." }, 400);
    }

    const { data: staffProfiles } = await serviceClient.from("profiles").select("id,role").in("role", ["admin", "editor"]);
    const staff = await resolveEmails(serviceClient, staffProfiles || []);
    const staffIds = (staff || []).map(person => person.id).filter(Boolean);
    const title = escapeHtml(opportunity.title);
    const sector = escapeHtml(opportunity.sector || "Not specified");
    const trl = opportunity.trl ? `TRL ${opportunity.trl}` : "TRL not specified";

    if (event === "submitted") {
      if (staffIds.length) {
        await serviceClient.from("platform_notifications").insert(staffIds.map(userId => ({
          user_id: userId,
          notification_type: "technology_submitted",
          title: "New technology awaiting review",
          message: `${opportunity.title} was submitted by a researcher and is ready for RMRDC approval.`,
          link_url: "admin/technology-opportunities.html",
          entity_type: "technology_opportunity",
          entity_id: opportunity.id,
        })));
      }
      const html = `<div style="font-family:Arial,sans-serif;max-width:640px;color:#173d30"><div style="background:#075c36;padding:22px 26px;color:#fff"><strong style="font-size:18px">RMRDC Research-to-Industry</strong><div style="margin-top:5px;opacity:.82">Technology review request</div></div><div style="padding:26px"><h2 style="margin:0 0 10px">New technology submitted for approval</h2><p>A researcher has submitted a technology profile for RMRDC review.</p><table style="border-collapse:collapse;width:100%;margin:20px 0"><tr><td style="padding:9px 0;color:#68776f">Technology</td><td style="padding:9px 0;font-weight:bold">${title}</td></tr><tr><td style="padding:9px 0;color:#68776f">Sector</td><td style="padding:9px 0">${sector}</td></tr><tr><td style="padding:9px 0;color:#68776f">Readiness</td><td style="padding:9px 0">${trl}</td></tr></table><a href="${Deno.env.get("ADMIN_PORTAL_URL") || "https://rmrdc.gov.ng/admin/technology-opportunities.html"}" style="display:inline-block;background:#075c36;color:#fff;padding:12px 16px;text-decoration:none;border-radius:6px">Open review queue</a><p style="font-size:12px;color:#68776f;margin-top:24px">Review the evidence, commercial details and disclosure permissions before approving publication.</p></div></div>`;
      await sendEmail([...new Set([...staffEmails(), ...staff.map(person => person.email)])], `Review required: ${opportunity.title}`, html);
      return json({ ok: true, event, notified_staff: staffIds.length });
    }

    const { data: investorProfiles, error: investorsError } = testOnly
      ? { data: [], error: null }
      : await serviceClient.from("profiles").select("id,role").eq("role", "investor");
    if (investorsError) return json({ error: "Could not resolve investor recipients." }, 500);
    const investors = testOnly ? [] : await resolveEmails(serviceClient, investorProfiles || []);
    const investorIds = investors.map(investor => investor.id).filter(Boolean);
    if (!testOnly && investorIds.length) {
      await serviceClient.from("platform_notifications").insert(investorIds.map(userId => ({
        user_id: userId,
        notification_type: "technology_approved",
        title: "New RMRDC technology opportunity",
        message: `${opportunity.title} has been approved and is now available for investor discovery.`,
        link_url: "investor-portal.html#discover",
        entity_type: "technology_opportunity",
        entity_id: opportunity.id,
      })));
    }
    let businessPitch: any = null;
    try {
      const pitchResponse = await fetch(`${url}/functions/v1/generate-investor-business-model`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${serviceKey}`,
          apikey: serviceKey,
          "Content-Type": "application/json",
          "X-Internal-Processing-Secret": Deno.env.get("DOCUMENT_PROCESSING_INTERNAL_SECRET") || "",
        },
        body: JSON.stringify({ opportunity_id: opportunityId }),
      });
      if (pitchResponse.ok) businessPitch = (await pitchResponse.json()).model;
      else {
        const detail = await pitchResponse.text();
        console.error("Business-model pitch generation failed:", pitchResponse.status, detail);
        return json({ error: "Could not generate the Lean Canvas email content." }, 502);
      }
    } catch (error) {
      console.error("Business-model pitch generation failed:", error);
      return json({ error: "Could not generate the Lean Canvas email content." }, 502);
    }
    if (!businessPitch) return json({ error: "Could not generate the Lean Canvas email content." }, 502);
    const recipientEmails = testOnly ? [actor.email] : investors.map(investor => investor.email).filter(Boolean);
    const testBanner = testOnly
      ? '<div style="background:#fff4d6;color:#684f12;padding:10px 14px;border-radius:8px;margin-bottom:18px;font-size:13px;font-weight:bold">TEST EMAIL — sent only to your account</div>'
      : "";
    const approvalLabel = testOnly ? "PREVIEW ONLY" : "RMRDC APPROVED";
    const emailHeadline = testOnly ? "Preview: investor opportunity email" : "A new technology matches your investment interests";
    const opportunityIntro = testOnly
      ? "This synthetic QA opportunity is for email preview only; it is not a real RMRDC technology or investment offer."
      : `${title} has completed RMRDC review and is now available for investor discovery.`;
    const pitchHtml = businessPitch ? `
      <h3>Business model</h3>
      <p>${escapeHtml(businessPitch.opening_hook)}</p>
      <table style="border-collapse:collapse;width:100%;margin:16px 0">
        <tr><td style="padding:8px 0;color:#68776f;width:28%">Problem</td><td style="padding:8px 0">${escapeHtml(businessPitch.problem)}</td></tr>
        <tr><td style="padding:8px 0;color:#68776f">Solution</td><td style="padding:8px 0">${escapeHtml(businessPitch.solution)}</td></tr>
        <tr><td style="padding:8px 0;color:#68776f">Unique value</td><td style="padding:8px 0">${escapeHtml(businessPitch.unique_value)}</td></tr>
        <tr><td style="padding:8px 0;color:#68776f">Revenue streams</td><td style="padding:8px 0">${escapeHtml((businessPitch.revenue_streams || []).join("; "))}</td></tr>
        <tr><td style="padding:8px 0;color:#68776f">Pricing</td><td style="padding:8px 0">${escapeHtml(businessPitch.pricing)}</td></tr>
        <tr><td style="padding:8px 0;color:#68776f">Unit economics</td><td style="padding:8px 0">${escapeHtml(businessPitch.unit_economics)}</td></tr>
        <tr><td style="padding:8px 0;color:#68776f">Investment case</td><td style="padding:8px 0">${escapeHtml(businessPitch.investment_case)}</td></tr>
      </table>
      <p><strong>${escapeHtml(businessPitch.call_to_action)}</strong></p>
      ${(businessPitch.assumptions || []).length ? `<p style="font-size:12px;color:#68776f">Commercial assumptions requiring validation: ${escapeHtml((businessPitch.assumptions || []).join("; "))}</p>` : ""}` : "";
    const portalBaseUrl = (Deno.env.get("INVESTOR_PORTAL_URL") || "https://rmrdc.gov.ng/investor-portal.html")
      .replace(/\/$/, "");
    const opportunityUrl = `${portalBaseUrl.replace(/investor-portal\.html(?:#.*)?$/, "")}/investor-opportunity.html?id=${encodeURIComponent(opportunityId)}`;
    const actionUrl = testOnly ? portalBaseUrl : opportunityUrl;
    const actionLabel = testOnly ? "Open investor portal" : "View full business model &amp; 5-year projection";
    const html = `<div style="font-family:Arial,sans-serif;max-width:640px;color:#173d30"><div style="background:#075c36;padding:22px 26px;color:#fff"><strong style="font-size:18px">RMRDC Research-to-Industry</strong><div style="margin-top:5px;opacity:.82">Investor opportunity alert</div></div><div style="padding:26px">${testBanner}<div style="display:inline-block;background:#e7f5eb;color:#087244;padding:6px 10px;border-radius:20px;font-size:12px;font-weight:bold">${approvalLabel}</div><h2 style="margin:16px 0 10px">${emailHeadline}</h2><p>${opportunityIntro}</p><table style="border-collapse:collapse;width:100%;margin:20px 0"><tr><td style="padding:9px 0;color:#68776f">Technology</td><td style="padding:9px 0">${title}</td></tr><tr><td style="padding:9px 0;color:#68776f">Sector</td><td style="padding:9px 0">${sector}</td></tr><tr><td style="padding:9px 0;color:#68776f">Readiness</td><td style="padding:9px 0">${trl}</td></tr></table>${pitchHtml}<a href="${escapeHtml(actionUrl)}" style="display:inline-block;background:#087244;color:#fff;padding:12px 16px;text-decoration:none;border-radius:6px">${actionLabel}</a><p style="font-size:12px;color:#68776f;margin-top:24px">Sign in to review the full Lean Canvas, FlexShift 5-Year Revenue Growth Projection, evidence, assumptions and controlled investment materials from RMRDC.</p></div></div>`;
    const emailResult = await sendEmail(recipientEmails, `${testOnly ? "[TEST] " : ""}New RMRDC opportunity: ${opportunity.title}`, html);
    if (emailResult.skipped) return json({ error: "Email delivery was skipped because the provider or recipient is not configured." }, 503);
    return json({
      ok: true,
      event,
      email_status: "accepted",
      email_id: emailResult.id || null,
      emailed_recipients: recipientEmails.length,
      notified_investors: investorIds.length,
    });
  } catch (error) {
    console.error("Technology workflow notification failed:", error);
    return json({ error: "The notification service is temporarily unavailable." }, 500);
  }
});
