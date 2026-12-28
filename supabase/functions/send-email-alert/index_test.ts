import { assertEquals, assertStringIncludes } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { handleSendEmailAlert } from "./index.ts";

const serviceRoleToken = "test-service-role-key";
const staffToken = "test-staff-token";

function makeRequest(body: unknown, token = serviceRoleToken, extraHeaders: Record<string, string> = {}) {
  return new Request("https://project.supabase.co/functions/v1/send-email-alert", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...extraHeaders,
    },
    body: JSON.stringify(body),
  });
}

async function withServiceRoleKey<T>(run: () => Promise<T>): Promise<T> {
  const originalKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", serviceRoleToken);
  try {
    return await run();
  } finally {
    if (originalKey === undefined) Deno.env.delete("SUPABASE_SERVICE_ROLE_KEY");
    else Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", originalKey);
  }
}

Deno.test("send-email-alert rejects non-service callers", async () => {
  await withServiceRoleKey(async () => {
    const response = await handleSendEmailAlert(makeRequest({
      to: "person@example.com",
      subject: "Test",
      text: "Test message",
    }, staffToken));
    assertEquals(response.status, 403);
    assertEquals(await response.json(), { error: "Service access is required." });
  });
});

Deno.test("send-email-alert validates recipient and subject before calling Resend", async () => {
  const originalKey = Deno.env.get("RESEND_API_KEY");
  Deno.env.set("RESEND_API_KEY", "re_test_secret");
  try {
    await withServiceRoleKey(async () => {
      const response = await handleSendEmailAlert(makeRequest({
        to: "not-an-email",
        subject: "Invalid",
        text: "Test message",
      }), async () => {
        throw new Error("Resend must not be called for invalid input.");
      });
      assertEquals(response.status, 400);
      assertEquals(await response.json(), { error: "Provide valid recipient email address(es)." });
    });
  } finally {
    if (originalKey === undefined) Deno.env.delete("RESEND_API_KEY");
    else Deno.env.set("RESEND_API_KEY", originalKey);
  }
});

Deno.test("send-email-alert sends approved payload and returns Resend id", async () => {
  const originalKey = Deno.env.get("RESEND_API_KEY");
  const originalFrom = Deno.env.get("RESEND_FROM_EMAIL");
  Deno.env.set("RESEND_API_KEY", "re_test_secret");
  Deno.env.set("RESEND_FROM_EMAIL", "RMRDC Test <test@rmrdc-cas.com.ng>");
  const sent: {
    url?: string;
    headers?: Headers;
    body?: Record<string, unknown>;
  } = {};
  try {
    await withServiceRoleKey(async () => {
      const response = await handleSendEmailAlert(makeRequest({
        to: "person@example.com",
        subject: "New opportunity",
        html: "<p>Approved</p>",
        text: "Approved",
        reply_to: "reply@example.com",
      }, serviceRoleToken, { "Idempotency-Key": "technology-1/user-1" }), async (input, init) => {
        sent.url = String(input);
        sent.headers = new Headers(init?.headers);
        sent.body = JSON.parse(String(init?.body));
        return new Response(JSON.stringify({ id: "re_123" }), { status: 200 });
      });

      assertEquals(response.status, 200);
      assertEquals(await response.json(), { ok: true, id: "re_123" });
    });
    assertEquals(sent.url, "https://api.resend.com/emails");
    assertEquals(sent.headers?.get("authorization"), "Bearer re_test_secret");
    assertEquals(sent.headers?.get("idempotency-key"), "technology-1/user-1");
    assertEquals(sent.body, {
      from: "RMRDC Test <test@rmrdc-cas.com.ng>",
      to: ["person@example.com"],
      subject: "New opportunity",
      html: "<p>Approved</p>",
      text: "Approved",
      reply_to: "reply@example.com",
    });
  } finally {
    if (originalKey === undefined) Deno.env.delete("RESEND_API_KEY");
    else Deno.env.set("RESEND_API_KEY", originalKey);
    if (originalFrom === undefined) Deno.env.delete("RESEND_FROM_EMAIL");
    else Deno.env.set("RESEND_FROM_EMAIL", originalFrom);
  }
});

Deno.test("send-email-alert does not return the Resend API key on provider failure", async () => {
  const originalKey = Deno.env.get("RESEND_API_KEY");
  const originalError = console.error;
  Deno.env.set("RESEND_API_KEY", "re_test_secret");
  console.error = () => {};
  try {
    await withServiceRoleKey(async () => {
      const response = await handleSendEmailAlert(makeRequest({
        to: "person@example.com",
        subject: "Failure test",
        text: "Test message",
      }), async () => new Response(JSON.stringify({ message: "Bearer re_test_secret" }), { status: 401 }));
      const result = await response.text();
      assertEquals(response.status, 502);
      assertStringIncludes(result, "Email delivery failed.");
      assertEquals(result.includes("re_test_secret"), false);
    });
  } finally {
    console.error = originalError;
    if (originalKey === undefined) Deno.env.delete("RESEND_API_KEY");
    else Deno.env.set("RESEND_API_KEY", originalKey);
  }
});
