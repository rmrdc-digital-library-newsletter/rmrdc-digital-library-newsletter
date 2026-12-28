// Run from the repository root after configuring the Resend sender domain:
// supabase secrets set RESEND_API_KEY="<YOUR_RESEND_API_KEY>"
// supabase secrets set RESEND_FROM_EMAIL="RMRDC Intelligence Platform <noreply@rmrdc-cas.com.ng>"
// supabase functions deploy send-email-alert

const DEFAULT_FROM_EMAIL = "RMRDC Intelligence Platform <noreply@rmrdc-cas.com.ng>";
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_BODY_BYTES = 256 * 1024;

function allowedOrigins() {
  return (Deno.env.get("CORS_ALLOWED_ORIGINS") ||
    "https://rmrdc-cas.com.ng,https://rmrdc-cas.netlify.app,http://localhost:3000,http://127.0.0.1:3000")
    .split(",").map(origin => origin.trim()).filter(Boolean);
}

function responseHeaders(request: Request) {
  const origin = request.headers.get("origin") || "";
  const origins = allowedOrigins();
  return {
    ...(origin && origins.includes(origin) ? { "Access-Control-Allow-Origin": origin } : {}),
    "Access-Control-Allow-Headers": "authorization, apikey, content-type, idempotency-key",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Cache-Control": "no-store",
    "Vary": "Origin",
    "Content-Type": "application/json",
  };
}

function json(request: Request, body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: responseHeaders(request) });
}

function hasServiceRole(request: Request) {
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim();
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")?.trim();
  if (!token || !serviceKey || token.length !== serviceKey.length) return false;

  // Constant-time comparison to prevent timing attacks
  let diff = 0;
  for (let i = 0; i < token.length; i++) {
    diff |= token.charCodeAt(i) ^ serviceKey.charCodeAt(i);
  }
  return diff === 0;
}

function validateEmailList(value: unknown): string[] | null {
  const recipients = Array.isArray(value) ? value : [value];
  if (recipients.length < 1 || recipients.length > 50 ||
      recipients.some(address => typeof address !== "string" ||
        !EMAIL_PATTERN.test(address.trim()) || address.length > 254)) {
    return null;
  }
  return recipients.map(address => (address as string).trim());
}

export async function handleSendEmailAlert(
  request: Request,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  if (request.method === "OPTIONS") return new Response("ok", { headers: responseHeaders(request) });
  if (request.method !== "POST") return json(request, { error: "Method not allowed." }, 405);
  if (!hasServiceRole(request)) return json(request, { error: "Service access is required." }, 403);

  const apiKey = Deno.env.get("RESEND_API_KEY");
  if (!apiKey) return json(request, { error: "Email delivery is not configured." }, 503);

  let body: Record<string, unknown>;
  try {
    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).length > MAX_BODY_BYTES) {
      return json(request, { error: "Email content exceeds the allowed size." }, 413);
    }
    body = JSON.parse(rawBody);
    if (!body || typeof body !== "object" || Array.isArray(body)) throw new Error("Invalid body.");
  } catch {
    return json(request, { error: "A valid JSON object is required." }, 400);
  }

  const to = validateEmailList(body.to);
  const subject = typeof body.subject === "string" ? body.subject.trim() : "";
  const html = body.html;
  const text = body.text;
  const replyTo = body.reply_to;
  if (!to) return json(request, { error: "Provide valid recipient email address(es)." }, 400);
  if (!subject || subject.length > 998 || /[\r\n]/.test(subject)) {
    return json(request, { error: "Provide a valid email subject." }, 400);
  }
  if ((html === undefined && text === undefined) ||
      (html !== undefined && (typeof html !== "string" || !html.trim())) ||
      (text !== undefined && (typeof text !== "string" || !text.trim())) ||
      (typeof html === "string" && new TextEncoder().encode(html).length > MAX_BODY_BYTES) ||
      (typeof text === "string" && new TextEncoder().encode(text).length > MAX_BODY_BYTES)) {
    return json(request, { error: "Provide non-empty HTML or text email content." }, 400);
  }
  if (replyTo !== undefined &&
      (typeof replyTo !== "string" || !EMAIL_PATTERN.test(replyTo.trim()) ||
        replyTo.length > 254 || /[\r\n]/.test(replyTo))) {
    return json(request, { error: "Reply-to address is invalid." }, 400);
  }

  const idempotencyKey = request.headers.get("idempotency-key");
  if (idempotencyKey && (idempotencyKey.length > 256 || /[\r\n]/.test(idempotencyKey))) {
    return json(request, { error: "Idempotency key is invalid." }, 400);
  }

  const FROM_EMAIL = Deno.env.get("RESEND_FROM_EMAIL") ?? DEFAULT_FROM_EMAIL;
  const email: Record<string, unknown> = {
    from: FROM_EMAIL,
    to,
    subject,
    ...(typeof html === "string" ? { html } : {}),
    ...(typeof text === "string" ? { text } : {}),
    ...(typeof replyTo === "string" ? { reply_to: replyTo.trim() } : {}),
  };

  try {
    const response = await fetcher("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        ...(idempotencyKey ? { "Idempotency-Key": idempotencyKey } : {}),
      },
      body: JSON.stringify(email),
      signal: AbortSignal.timeout(15000),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || typeof result.id !== "string" || !result.id) {
      console.error("Resend email request failed.", { status: response.status });
      return json(request, { error: "Email delivery failed." }, 502);
    }
    return json(request, { ok: true, id: result.id });
  } catch (error) {
    console.error("Resend email request could not be completed.", {
      error: error instanceof Error ? error.name : "UnknownError",
    });
    return json(request, { error: "Email delivery failed." }, 502);
  }
}

if (import.meta.main) Deno.serve(request => handleSendEmailAlert(request));