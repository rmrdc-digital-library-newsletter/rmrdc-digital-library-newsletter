type EmailRequest = {
  to: string | string[];
  subject: string;
  html?: string;
  text?: string;
  headers?: Record<string, string>;
  idempotencyKey?: string;
};

const DEFAULT_EMAIL_ENDPOINT = "https://rmrdc-cas.com.ng/.netlify/functions/send-email";

export async function sendTransactionalEmail(payload: EmailRequest): Promise<{ id: string }> {
  const endpoint = Deno.env.get("NETLIFY_EMAIL_ENDPOINT") || DEFAULT_EMAIL_ENDPOINT;
  const token = Deno.env.get("EMAIL_FUNCTION_TOKEN");
  if (!token) throw new Error("EMAIL_FUNCTION_TOKEN is not configured.");

  const endpointUrl = new URL(endpoint);
  if (endpointUrl.protocol !== "https:" &&
    !(endpointUrl.protocol === "http:" && ["localhost", "127.0.0.1"].includes(endpointUrl.hostname))) {
    throw new Error("NETLIFY_EMAIL_ENDPOINT must use HTTPS.");
  }

  const response = await fetch(endpointUrl, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(payload),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || typeof result.id !== "string") {
    throw new Error(
      typeof result.error === "string"
        ? result.error
        : `Email endpoint failed with status ${response.status}.`,
    );
  }
  return { id: result.id };
}

