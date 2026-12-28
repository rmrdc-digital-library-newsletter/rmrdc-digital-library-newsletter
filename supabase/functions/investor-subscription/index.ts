import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

const AMOUNT_KOBO = 2_500_000;
const CURRENCY = "NGN";
const PLAN_CODE = "investor_annual_25000";
const REFERENCE_PATTERN = /^rmrdc_inv_[0-9a-f]{32}$/i;

type JsonRecord = Record<string, unknown>;
type SubscriptionRow = {
  id: string;
  user_id: string;
  plan_code: string;
  status: "pending" | "active" | "expired" | "cancelled";
  starts_at: string | null;
  ends_at: string | null;
  payment_reference: string | null;
  paystack_transaction_id: string | null;
  amount_kobo: number | null;
  currency: string;
  paid_at: string | null;
  updated_at: string;
};
type InvestorSubscriptionDatabase = {
  public: {
    Tables: {
      profiles: {
        Row: { id: string; role: string };
        Insert: { id: string; role?: string };
        Update: { role?: string };
        Relationships: [];
      };
      platform_subscriptions: {
        Row: SubscriptionRow;
        Insert: {
          user_id: string;
          plan_code?: string;
          status?: SubscriptionRow["status"];
          starts_at?: string | null;
          ends_at?: string | null;
          payment_reference?: string | null;
          paystack_transaction_id?: string | null;
          amount_kobo?: number | null;
          currency?: string;
          paid_at?: string | null;
          updated_at?: string;
        };
        Update: Partial<SubscriptionRow>;
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      activate_investor_subscription: {
        Args: {
          p_subscription_id: string;
          p_user_id: string;
          p_transaction_id: string;
          p_paid_at: string;
        };
        Returns: string;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
type AdminClient = SupabaseClient<InvestorSubscriptionDatabase>;

function isRecord(value: unknown): value is JsonRecord {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function allowedOrigins(): string[] {
  return (Deno.env.get("CORS_ALLOWED_ORIGINS") ||
    "https://rmrdc-cas.com.ng,https://www.rmrdc-cas.com.ng,https://rmrdc-cas.netlify.app,http://localhost:3000,http://127.0.0.1:3000")
    .split(",")
    .map(origin => origin.trim())
    .filter(Boolean);
}

function responseHeaders(request: Request) {
  const origin = request.headers.get("origin") || "";
  const origins = allowedOrigins();
  return {
    ...(origin && origins.includes(origin) ? { "Access-Control-Allow-Origin": origin } : {}),
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Cache-Control": "no-store",
    "Vary": "Origin",
    "Content-Type": "application/json",
  };
}

function json(request: Request, body: JsonRecord, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: responseHeaders(request) });
}

export function isMatchingSuccessfulPayment(
  value: unknown,
  expectedAmountKobo: number,
  expectedCurrency: string,
  expectedEmail: string,
): boolean {
  if (!isRecord(value) || !isRecord(value.customer)) return false;
  const transactionId = value.id;
  const email = value.customer.email;
  return value.status === "success" &&
    Number.isSafeInteger(value.amount) &&
    value.amount === expectedAmountKobo &&
    value.currency === expectedCurrency &&
    typeof transactionId === "number" && Number.isSafeInteger(transactionId) && transactionId > 0 &&
    typeof email === "string" &&
    email.trim().toLowerCase() === expectedEmail.trim().toLowerCase();
}

async function cancelPendingSubscription(admin: AdminClient, reference: string) {
  const { error } = await admin
    .from("platform_subscriptions")
    .update({ status: "cancelled", updated_at: new Date().toISOString() })
    .eq("payment_reference", reference)
    .eq("status", "pending");
  if (error) console.error("Could not cancel failed investor subscription checkout.", { code: error.code });
}

async function handleInitialize(
  request: Request,
  admin: AdminClient,
  user: { id: string; email?: string; email_confirmed_at?: string },
  secretKey: string,
  fetcher: typeof fetch,
) {
  const email = user.email?.trim().toLowerCase();
  if (!email || !user.email_confirmed_at) {
    return json(request, { error: "Confirm your investor account email before subscribing." }, 400);
  }

  const activeResult = await admin
    .from("platform_subscriptions")
    .select("ends_at")
    .eq("user_id", user.id)
    .eq("status", "active")
    .or(`ends_at.is.null,ends_at.gt.${new Date().toISOString()}`)
    .limit(10);
  if (activeResult.error) {
    console.error("Could not check investor subscription status.", { code: activeResult.error.code });
    return json(request, { error: "Could not check your current access. Please try again." }, 500);
  }
  if ((activeResult.data || []).some((subscription: { ends_at: string | null }) => subscription.ends_at === null)) {
    return json(request, { error: "Your investor account already has non-expiring access." }, 409);
  }

  const reference = `rmrdc_inv_${crypto.randomUUID().replaceAll("-", "")}`;
  const pendingResult = await admin
    .from("platform_subscriptions")
    .insert({
      user_id: user.id,
      plan_code: PLAN_CODE,
      status: "pending",
      payment_reference: reference,
      amount_kobo: AMOUNT_KOBO,
      currency: CURRENCY,
    })
    .select("id")
    .single();
  if (pendingResult.error || !pendingResult.data) {
    console.error("Could not create pending investor subscription.", { code: pendingResult.error?.code });
    return json(request, { error: "Could not prepare your subscription. Please try again." }, 500);
  }

  let callbackUrl: URL;
  try {
    const siteUrl = Deno.env.get("INVESTOR_PORTAL_URL") ||
      Deno.env.get("SITE_URL") ||
      "https://rmrdc-cas.com.ng";
    callbackUrl = new URL("/investor-portal.html", siteUrl);
    if (callbackUrl.protocol !== "https:" && !["localhost", "127.0.0.1"].includes(callbackUrl.hostname)) {
      throw new Error("Investor portal URL must use HTTPS.");
    }
    callbackUrl.searchParams.set("subscription_payment", "verify");
  } catch {
    await cancelPendingSubscription(admin, reference);
    return json(request, { error: "The investor payment return URL is not configured correctly." }, 503);
  }

  let response: Response;
  try {
    response = await fetcher("https://api.paystack.co/transaction/initialize", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secretKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        email,
        amount: AMOUNT_KOBO,
        currency: CURRENCY,
        reference,
        callback_url: callbackUrl.toString(),
        metadata: {
          user_id: user.id,
          subscription_id: pendingResult.data.id,
          plan_code: PLAN_CODE,
        },
      }),
      signal: AbortSignal.timeout(15000),
    });
  } catch (error) {
    await cancelPendingSubscription(admin, reference);
    console.error("Could not reach Paystack to initialize investor subscription.", {
      error: error instanceof Error ? error.name : "UnknownError",
    });
    return json(request, { error: "Could not reach Paystack. Please try again later." }, 502);
  }

  const result = await response.json().catch(() => null);
  let checkoutUrl: URL | null = null;
  try {
    if (typeof result?.data?.authorization_url === "string") {
      checkoutUrl = new URL(result.data.authorization_url);
    }
  } catch {
    checkoutUrl = null;
  }
  if (!response.ok || result?.status !== true || checkoutUrl?.origin !== "https://checkout.paystack.com") {
    await cancelPendingSubscription(admin, reference);
    console.error("Paystack investor checkout initialization failed.", { status: response.status });
    return json(request, { error: "Could not start payment. Please try again." }, 502);
  }

  return json(request, {
    authorization_url: checkoutUrl.toString(),
    reference,
    amount_kobo: AMOUNT_KOBO,
    currency: CURRENCY,
    access_period: "1 year",
  });
}

async function handleVerify(
  request: Request,
  admin: AdminClient,
  user: { id: string; email?: string },
  secretKey: string,
  reference: string,
  fetcher: typeof fetch,
) {
  if (!REFERENCE_PATTERN.test(reference)) {
    return json(request, { error: "A valid investor payment reference is required." }, 400);
  }

  const subscriptionResult = await admin
    .from("platform_subscriptions")
    .select("id,plan_code,status,payment_reference,amount_kobo,currency,starts_at,ends_at,paid_at,paystack_transaction_id")
    .eq("user_id", user.id)
    .eq("payment_reference", reference)
    .maybeSingle();
  if (subscriptionResult.error) {
    console.error("Could not load investor subscription payment.", { code: subscriptionResult.error.code });
    return json(request, { error: "Could not verify this payment. Please retry shortly." }, 500);
  }
  const subscription = subscriptionResult.data;
  if (!subscription) return json(request, { error: "Investor payment reference was not found." }, 404);
  if (subscription.status === "active" && subscription.paystack_transaction_id) {
    return json(request, {
      status: "success",
      starts_at: subscription.starts_at,
      ends_at: subscription.ends_at,
      already_verified: true,
    });
  }
  if (subscription.status !== "pending" ||
      subscription.plan_code !== PLAN_CODE ||
      Number(subscription.amount_kobo) !== AMOUNT_KOBO ||
      subscription.currency !== CURRENCY) {
    return json(request, { error: "This payment cannot activate investor access." }, 409);
  }

  let response: Response;
  try {
    response = await fetcher(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
      {
        headers: { Authorization: `Bearer ${secretKey}` },
        signal: AbortSignal.timeout(15000),
      },
    );
  } catch (error) {
    console.error("Could not reach Paystack to verify investor subscription.", {
      error: error instanceof Error ? error.name : "UnknownError",
    });
    return json(request, { error: "Could not verify this payment. Please retry shortly." }, 502);
  }

  const result = await response.json().catch(() => null);
  const transaction = result?.data;
  if (!response.ok || result?.status !== true || !isRecord(transaction)) {
    console.error("Paystack investor subscription verification failed.", { status: response.status });
    return json(request, { error: "Could not verify this payment. Please retry shortly." }, 502);
  }
  if (transaction.status === "failed" || transaction.status === "abandoned") {
    const { error } = await admin
      .from("platform_subscriptions")
      .update({ status: "cancelled", updated_at: new Date().toISOString() })
      .eq("id", subscription.id)
      .eq("status", "pending");
    if (error) console.error("Could not mark failed investor payment.", { code: error.code });
    return json(request, { error: "Payment was not completed." }, 402);
  }
  if (!isMatchingSuccessfulPayment(transaction, AMOUNT_KOBO, CURRENCY, user.email || "")) {
    console.error("Paystack investor payment did not match the pending subscription.", { reference });
    return json(request, { error: "Payment details did not match this subscription." }, 402);
  }

  const transactionId = String(transaction.id);
  const paidAt = new Date(
    typeof transaction.paid_at === "string" ? transaction.paid_at : Date.now(),
  );
  if (Number.isNaN(paidAt.getTime())) {
    return json(request, { error: "Paystack returned an invalid payment date." }, 502);
  }

  const activationResult = await admin.rpc("activate_investor_subscription", {
    p_subscription_id: subscription.id,
    p_user_id: user.id,
    p_transaction_id: transactionId,
    p_paid_at: paidAt.toISOString(),
  });
  if (activationResult.error || typeof activationResult.data !== "string") {
    console.error("Verified investor payment could not activate access.", {
      reference,
      code: activationResult.error?.code,
    });
    return json(request, {
      error: "Payment was received, but access could not be activated. Contact RMRDC support with your payment reference.",
    }, 500);
  }

  return json(request, {
    status: "success",
    starts_at: paidAt.toISOString(),
    ends_at: activationResult.data,
    plan_code: PLAN_CODE,
  });
}

export async function handleInvestorSubscription(
  request: Request,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  if (request.method === "OPTIONS") {
    return new Response("ok", { status: 200, headers: responseHeaders(request) });
  }
  if (request.method !== "POST") return json(request, { error: "Method not allowed." }, 405);

  const origin = request.headers.get("origin");
  if (origin && !allowedOrigins().includes(origin)) {
    return json(request, { error: "Request origin is not allowed." }, 403);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const secretKey = Deno.env.get("PAYSTACK_SECRET_KEY");
  const authorization = request.headers.get("authorization");
  if (!authorization) return json(request, { error: "Authentication required." }, 401);
  if (!supabaseUrl || !anonKey || !serviceKey || !secretKey) {
    return json(request, { error: "Investor payment service is not configured." }, 503);
  }

  let body: JsonRecord;
  try {
    const rawBody = await request.text();
    if (new TextEncoder().encode(rawBody).length > 4096) {
      return json(request, { error: "Request body is too large." }, 413);
    }
    const parsed: unknown = JSON.parse(rawBody);
    if (!isRecord(parsed)) throw new Error("Invalid request.");
    body = parsed;
  } catch {
    return json(request, { error: "A valid JSON object is required." }, 400);
  }

  const action = body.action;
  if (action !== "initialize" && action !== "verify") {
    return json(request, { error: "Choose a valid subscription action." }, 400);
  }
  const reference = typeof body.reference === "string" ? body.reference.trim() : "";

  try {
    const authClient = createClient<InvestorSubscriptionDatabase>(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
    });
    const { data: authData, error: authError } = await authClient.auth.getUser();
    const user = authData.user;
    if (authError || !user) return json(request, { error: "Authentication required." }, 401);

    const admin = createClient<InvestorSubscriptionDatabase>(supabaseUrl, serviceKey);
    const { data: profile, error: profileError } = await admin
      .from("profiles")
      .select("role")
      .eq("id", user.id)
      .maybeSingle();
    if (profileError) {
      console.error("Could not verify investor role.", { code: profileError.code });
      return json(request, { error: "Could not verify investor access." }, 500);
    }
    if (profile?.role !== "investor") {
      return json(request, { error: "Only signed-in investors can manage Investor Portal access." }, 403);
    }

    if (action === "initialize") {
      return await handleInitialize(request, admin, user, secretKey, fetcher);
    }
    return await handleVerify(request, admin, user, secretKey, reference, fetcher);
  } catch (error) {
    console.error("Investor subscription processing failed.", {
      action,
      error: error instanceof Error ? error.name : "UnknownError",
    });
    return json(request, { error: "Investor subscription processing failed. Please try again." }, 500);
  }
}

if (import.meta.main) Deno.serve(request => handleInvestorSubscription(request));
