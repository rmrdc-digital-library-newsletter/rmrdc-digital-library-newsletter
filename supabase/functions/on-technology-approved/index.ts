import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": (Deno.env.get("CORS_ALLOWED_ORIGINS") || "*").split(",")[0].trim(),
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...corsHeaders, "Content-Type": "application/json" },
});

type Opportunity = {
  id: string;
  title: string;
  patent_no?: string | null;
  sector?: string | null;
  state?: string | null;
  capex_value?: number | null;
  deal_structure?: string | null;
  relevance?: string | null;
  short_summary?: string | null;
  executive_summary?: string | null;
  abstract?: string | null;
  problem_addressed?: string | null;
  technical_specifications?: string | null;
  fabrication_requirements?: string | null;
  scale_up_requirements?: string | null;
  category?: string | null;
  estimated_investment?: number | null;
  raw_materials?: string[] | null;
  raw_material_locations?: string[] | null;
  engagement_models?: string[] | null;
  trl?: number | null;
  visibility: string;
};

async function embedOpportunity(opportunity: Opportunity, apiKey: string): Promise<number[]> {
  const text = [
    `Title: ${opportunity.title}`,
    `Patent: ${opportunity.patent_no || ""}`,
    `Sector: ${opportunity.sector || ""}`,
    `Category: ${opportunity.category || ""}`,
    `State: ${opportunity.state || (opportunity.raw_material_locations || []).join(", ")}`,
    `Relevance: ${opportunity.relevance || ""}`,
    `Summary: ${opportunity.short_summary || opportunity.executive_summary || opportunity.abstract || ""}`,
    `Problem addressed: ${opportunity.problem_addressed || ""}`,
    `Technical specifications: ${opportunity.technical_specifications || ""}`,
    `Fabrication requirements: ${opportunity.fabrication_requirements || ""}`,
    `Scale-up requirements: ${opportunity.scale_up_requirements || ""}`,
    `Raw materials: ${(opportunity.raw_materials || []).join(", ")}`,
    `Deal structure: ${opportunity.deal_structure || (opportunity.engagement_models || []).join(", ")}`,
  ].join("\n").slice(0, 12000);
  const model = Deno.env.get("GEMINI_EMBEDDING_MODEL") || "gemini-embedding-001";
  if (!/^(?:models\/)?[a-z0-9-]+$/i.test(model)) {
    throw new Error("GEMINI_EMBEDDING_MODEL has an invalid value.");
  }
  const modelName = model.startsWith("models/") ? model : `models/${model}`;
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/${modelName}:embedContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: modelName,
        content: { parts: [{ text }] },
        taskType: "RETRIEVAL_DOCUMENT",
        outputDimensionality: 768,
      }),
      signal: AbortSignal.timeout(30000),
    },
  );
  if (!response.ok) {
    console.error("Gemini technology embedding failed:", response.status, await response.text());
    throw new Error("Gemini could not create a technology embedding.");
  }

  const payload = await response.json();
  const values = payload.embedding?.values;
  if (!Array.isArray(values) || values.length !== 768 ||
      values.some((value: unknown) => typeof value !== "number" || !Number.isFinite(value))) {
    throw new Error("Gemini returned an embedding with an unexpected dimension.");
  }
  return values;
}

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

async function sendTechnologyWhatsApp(params: {
  token: string;
  phoneNumberId: string;
  templateName: string;
  to: string;
  fullName: string;
  title: string;
  matchReason: string;
  url: string;
}) {
  const response = await fetch(
    `https://graph.facebook.com/v20.0/${params.phoneNumberId}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${params.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: params.to,
        type: "template",
        template: {
          name: params.templateName,
          language: { code: "en" },
          components: [{
            type: "body",
            parameters: [
              { type: "text", text: params.fullName || "RMRDC member" },
              { type: "text", text: params.title || "New RMRDC technology" },
              { type: "text", text: params.matchReason || "Matches your interests" },
              { type: "text", text: params.url || "RMRDC Digital Library" },
            ],
          }],
        },
      }),
    },
  );
  if (!response.ok) {
    throw new Error((await response.text()) || `WhatsApp failed with status ${response.status}`);
  }
  return response.json();
}

async function sendEmailAlert(
  supabaseUrl: string,
  serviceKey: string,
  payload: { to: string; subject: string; html: string; text: string },
  idempotencyKey: string,
) {
  const response = await fetch(`${supabaseUrl.replace(/\/+$/, "")}/functions/v1/send-email-alert`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${serviceKey}`,
      apikey: serviceKey,
      "Content-Type": "application/json",
      "Idempotency-Key": idempotencyKey,
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(20000),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || typeof result.id !== "string") {
    throw new Error(`Email alert failed with status ${response.status}.`);
  }
  return result.id as string;
}

async function deliverTechnologyNotifications(
  service: any,
  supabaseUrl: string,
  serviceKey: string,
  technologyId: string,
) {
  const notificationResult = await service
    .from("notifications_feed")
    .select("id,user_id,technology_id,match_reason,channel_status")
    .eq("technology_id", technologyId)
    .limit(500);
  if (notificationResult.error) throw notificationResult.error;
  const notifications = (notificationResult.data || []) as Array<{
    id: string;
    user_id: string;
    match_reason: string;
    channel_status: Record<string, unknown>;
  }>;
  const technologyResult = await service
    .from("technologies")
    .select("title,patent_no,sector,capex_value,capex,relevance,summary")
    .eq("id", technologyId)
    .maybeSingle();
  if (technologyResult.error) throw technologyResult.error;
  const technology = (technologyResult.data || {}) as {
    title?: string;
    patent_no?: string | null;
    sector?: string | null;
    capex_value?: number | null;
    capex?: number | null;
    relevance?: string | null;
    summary?: string | null;
  };

  const token = Deno.env.get("WHATSAPP_TOKEN");
  const phoneNumberId = Deno.env.get("WHATSAPP_PHONE_NUMBER_ID");
  const whatsappTemplateName =
    Deno.env.get("WHATSAPP_TEMPLATE_NAME") || "technology_recommendation_alert";
  const siteUrl = (Deno.env.get("SITE_URL") || "https://rmrdc-cas.com.ng").replace(/\/+$/, "");
  let delivered = 0;
  let failed = 0;

  for (const notification of notifications || []) {
    const status = (notification.channel_status || {}) as Record<string, unknown>;
    const wantsEmail = status.email === "pending";
    const wantsWhatsApp = status.whatsapp === "pending";
    if (!wantsEmail && !wantsWhatsApp) continue;

    const nextStatus: Record<string, unknown> = { ...status };
    const title = technology.title || "New RMRDC technology";
    const patentNo = technology.patent_no || "Not specified";
    const sector = technology.sector || "Not specified";
    const capexValue = technology.capex_value ?? technology.capex;
    const capex = typeof capexValue === "number"
      ? `₦${new Intl.NumberFormat("en-NG").format(capexValue)}`
      : "Not specified";
    const relevance = technology.relevance || technology.summary || notification.match_reason;
    const detailUrl = `${siteUrl}/technology-opportunity.html?id=${encodeURIComponent(technologyId)}`;

    const { data: authUser } = await service.auth.admin.getUserById(notification.user_id);
    const email = authUser?.user?.email?.trim().toLowerCase();
    const fullName = authUser?.user?.user_metadata?.full_name ||
      authUser?.user?.user_metadata?.name || "RMRDC member";

    let phone: string | null = null;
    const profileResult = await service
      .from("profiles")
      .select("phone")
      .eq("id", notification.user_id)
      .maybeSingle();
    const profile = (profileResult.data || {}) as { phone?: string };
    phone = typeof profile.phone === "string" ? profile.phone : null;
    if (!phone) {
      const subscriberResult = await service
        .from("research_subscribers")
        .select("phone")
        .eq("profile_id", notification.user_id)
        .maybeSingle();
      const subscriber = (subscriberResult.data || {}) as { phone?: string };
      phone = typeof subscriber.phone === "string" ? subscriber.phone : null;
    }

    if (wantsEmail) {
      if (!email) {
        nextStatus.email = "skipped";
      } else {
        try {
          await sendEmailAlert(supabaseUrl, serviceKey, {
            to: email,
            subject: `RMRDC recommendation: ${title}`,
            html: `<div style="margin:0;padding:24px;background:#f4f7f5;font-family:Arial,sans-serif;color:#24352b">
              <div style="max-width:640px;margin:0 auto;background:#fff;border:1px solid #dbe5df">
                <div style="padding:20px 24px;background:#0f5a2d;color:#fff">
                  <strong style="font-size:18px">RMRDC Research-to-Industry Intelligence Platform</strong>
                </div>
                <div style="padding:24px">
                  <p style="margin-top:0">Dear ${escapeHtml(fullName)},</p>
                  <p>A technology has been approved and matched to your alert preferences.</p>
                  <table role="presentation" style="width:100%;border-collapse:collapse;margin:18px 0">
                    <tr><th align="left" style="padding:9px;border-bottom:1px solid #e4ebe7;color:#52665b">Patent No.</th><td style="padding:9px;border-bottom:1px solid #e4ebe7">${escapeHtml(patentNo)}</td></tr>
                    <tr><th align="left" style="padding:9px;border-bottom:1px solid #e4ebe7;color:#52665b">Title</th><td style="padding:9px;border-bottom:1px solid #e4ebe7"><strong>${escapeHtml(title)}</strong></td></tr>
                    <tr><th align="left" style="padding:9px;border-bottom:1px solid #e4ebe7;color:#52665b">Sector</th><td style="padding:9px;border-bottom:1px solid #e4ebe7">${escapeHtml(sector)}</td></tr>
                    <tr><th align="left" style="padding:9px;border-bottom:1px solid #e4ebe7;color:#52665b">CapEx</th><td style="padding:9px;border-bottom:1px solid #e4ebe7">${escapeHtml(capex)}</td></tr>
                  </table>
                  <p><strong>Relevance</strong><br>${escapeHtml(relevance)}</p>
                  <p style="color:#52665b">${escapeHtml(notification.match_reason)}</p>
                  <p style="margin:24px 0">
                    <a href="${escapeHtml(detailUrl)}" style="display:inline-block;padding:12px 18px;background:#0f5a2d;color:#fff;text-decoration:none;font-weight:bold">View technology opportunity</a>
                  </p>
                  <p style="margin-bottom:0;font-size:12px;color:#66766d">RMRDC Research-to-Industry Intelligence Platform</p>
                </div>
              </div>
            </div>`,
            text: `RMRDC Research-to-Industry Intelligence Platform

Dear ${fullName},

A technology has been approved and matched to your alert preferences.

Patent No.: ${patentNo}
Title: ${title}
Sector: ${sector}
CapEx: ${capex}
Relevance: ${relevance}

${notification.match_reason}

View technology opportunity: ${detailUrl}`,
          }, `rmrdc-recommendation/${technologyId}/${notification.user_id}/email`);
          nextStatus.email = "sent";
          delivered += 1;
        } catch (deliveryError) {
          nextStatus.email = "failed";
          nextStatus.email_error = "Email delivery failed.";
          console.error("Technology recommendation email delivery failed.", {
            notificationId: notification.id,
            error: deliveryError instanceof Error ? deliveryError.name : "UnknownError",
          });
          failed += 1;
        }
      }
    }

    if (wantsWhatsApp) {
      const normalizedPhone = phone ? phone.replace(/\D/g, "") : "";
      if (!normalizedPhone) {
        nextStatus.whatsapp = "skipped";
      } else if (!token || !phoneNumberId) {
        nextStatus.whatsapp = "failed";
        nextStatus.whatsapp_error = "WhatsApp credentials are not configured.";
        failed += 1;
      } else {
        try {
          await sendTechnologyWhatsApp({
            token,
            phoneNumberId,
            templateName: whatsappTemplateName,
            to: normalizedPhone,
            fullName: String(fullName),
            title,
            matchReason: notification.match_reason,
            url: detailUrl,
          });
          nextStatus.whatsapp = "sent";
          delivered += 1;
        } catch (deliveryError) {
          nextStatus.whatsapp = "failed";
          nextStatus.whatsapp_error = deliveryError instanceof Error
            ? deliveryError.message
            : "WhatsApp delivery failed.";
          failed += 1;
        }
      }
    }

    const { error: updateError } = await service
      .from("notifications_feed")
      .update({ channel_status: nextStatus })
      .eq("id", notification.id);
    if (updateError) throw updateError;
  }

  return { delivered, failed };
}

Deno.serve(async request => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Method not allowed." }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const geminiKey = Deno.env.get("GEMINI_API_KEY");
  if (!url || !anonKey || !serviceKey || !geminiKey) {
    return json({ error: "Technology recommendation processing is not configured." }, 503);
  }

  const authorization = request.headers.get("Authorization");
  if (!authorization) return json({ error: "Authentication required." }, 401);

  try {
    const userClient = createClient(url, anonKey, {
      global: { headers: { Authorization: authorization } },
    });
    const { data: authData, error: authError } = await userClient.auth.getUser();
    if (authError || !authData.user) return json({ error: "Authentication required." }, 401);

    const service = createClient(url, serviceKey);
    const { data: profile, error: profileError } = await service
      .from("profiles")
      .select("role")
      .eq("id", authData.user.id)
      .maybeSingle();
    if (profileError) throw profileError;
    if (!["admin", "editor"].includes(profile?.role || "")) {
      return json({ error: "Only RMRDC staff can process approved technologies." }, 403);
    }

    let body: { opportunity_id?: unknown };
    try {
      body = await request.json();
    } catch {
      return json({ error: "A valid JSON request is required." }, 400);
    }
    const opportunityId = String(body.opportunity_id || "");
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(opportunityId)) {
      return json({ error: "A valid opportunity_id is required." }, 400);
    }

    const { data: opportunity, error: opportunityError } = await service
      .from("technology_opportunities")
      .select("*")
      .eq("id", opportunityId)
      .maybeSingle();
    if (opportunityError) throw opportunityError;
    if (!opportunity) return json({ error: "Technology opportunity not found." }, 404);
    if (opportunity.visibility !== "approved") {
      return json({ error: "Only approved technologies can be recommended." }, 409);
    }

    const locations = Array.isArray(opportunity.raw_material_locations)
      ? opportunity.raw_material_locations.filter((value: unknown): value is string => typeof value === "string")
      : [];
    const dealStructure = opportunity.deal_structure ||
      (Array.isArray(opportunity.engagement_models) ? opportunity.engagement_models.join(", ") : null);
    const technologyFields = {
      title: opportunity.title,
      patent_no: opportunity.patent_no || null,
      sector: opportunity.sector || null,
      state: opportunity.state || locations.join(", ") || null,
      locations,
      capex_value: opportunity.capex_value ?? opportunity.estimated_investment ?? null,
      capex: opportunity.capex_value ?? opportunity.estimated_investment ?? null,
      deal_structure: dealStructure,
      engagement_models: Array.isArray(opportunity.engagement_models) ? opportunity.engagement_models : [],
      relevance: opportunity.relevance || opportunity.short_summary ||
        opportunity.executive_summary || opportunity.abstract || opportunity.problem_addressed || null,
      summary: opportunity.short_summary || opportunity.executive_summary || opportunity.abstract || null,
      trl: opportunity.trl || null,
      technology_interests: [opportunity.sector, opportunity.category].filter(Boolean),
      verification_status: "Published",
      status: "approved",
    };
    let technology: { id: string } | null = null;

    if (typeof opportunity.technology_id === "string") {
      const { data: linkedTechnology, error: linkedTechnologyError } = await service
        .from("technologies")
        .select("id,source_opportunity_id")
        .eq("id", opportunity.technology_id)
        .maybeSingle();
      if (linkedTechnologyError) throw linkedTechnologyError;
      if (linkedTechnology) {
        const updateFields = linkedTechnology.source_opportunity_id
          ? technologyFields
          : { ...technologyFields, source_opportunity_id: opportunity.id };
        const { data, error } = await service
          .from("technologies")
          .update(updateFields)
          .eq("id", linkedTechnology.id)
          .select("id")
          .single();
        if (error) throw error;
        technology = data;
      }
    }

    if (!technology) {
      const { data, error } = await service
        .from("technologies")
        .upsert({
          ...technologyFields,
          source_opportunity_id: opportunity.id,
        }, { onConflict: "source_opportunity_id" })
        .select("id")
        .single();
      if (error) throw error;
      technology = data;
    }

    const { data: existingEmbedding, error: existingEmbeddingError } = await service
      .from("technology_embeddings")
      .select("technology_id")
      .eq("technology_id", technology.id)
      .maybeSingle();
    if (existingEmbeddingError) throw existingEmbeddingError;

    if (!existingEmbedding) {
      const embedding = await embedOpportunity(opportunity as Opportunity, geminiKey);
      const { error: embeddingError } = await service
        .from("technology_embeddings")
        .upsert({
          technology_id: technology.id,
          content_embedding: JSON.stringify(embedding),
          updated_at: new Date().toISOString(),
        });
      if (embeddingError) throw embeddingError;
    }

    const { error: linkError } = await service
      .from("technology_opportunities")
      .update({ technology_id: technology.id })
      .eq("id", opportunity.id);
    if (linkError) throw linkError;

    const { data: distributedCount, error: distributionError } = await service.rpc(
      "distribute_technology_recommendations",
      { p_technology_id: technology.id, p_match_threshold: 20 },
    );
    if (distributionError) throw distributionError;

    const delivery = await deliverTechnologyNotifications(service, url, serviceKey, technology.id);

    return json({
      ok: true,
      technology_id: technology.id,
      notifications_created: Number(distributedCount) || 0,
      delivery,
    });
  } catch (error) {
    console.error("Approved technology recommendation processing failed:", error);
    return json({ error: "The technology was approved, but recommendations could not be generated." }, 500);
  }
});
