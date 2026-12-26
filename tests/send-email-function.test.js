const assert = require("node:assert/strict");
const test = require("node:test");
const { handler } = require("../netlify/functions/send-email");

const TOKEN = "test-email-function-token";
const authHeaders = { authorization: `Bearer ${TOKEN}` };

function event(method, body, headers = authHeaders) {
  return {
    httpMethod: method,
    headers,
    body: typeof body === "string" ? body : JSON.stringify(body),
  };
}

test("send-email rejects non-POST requests", async () => {
  const response = await handler(event("GET", {}));
  assert.equal(response.statusCode, 405);
  assert.deepEqual(JSON.parse(response.body), { error: "Method not allowed. Use POST." });
});

test("send-email requires its server-to-server token", async () => {
  const previousToken = process.env.EMAIL_FUNCTION_TOKEN;
  process.env.EMAIL_FUNCTION_TOKEN = TOKEN;
  try {
    const response = await handler(event("POST", {
      to: "a@example.com",
      subject: "Test email",
      text: "Hello",
    }, {}));
    assert.equal(response.statusCode, 401);
  } finally {
    if (previousToken === undefined) delete process.env.EMAIL_FUNCTION_TOKEN;
    else process.env.EMAIL_FUNCTION_TOKEN = previousToken;
  }
});

test("send-email rejects invalid required fields before calling Resend", async () => {
  process.env.EMAIL_FUNCTION_TOKEN = TOKEN;
  const response = await handler(event("POST", {
    to: "not-an-email",
    subject: "",
    html: "",
  }), {}, {
    Resend: class {
      constructor() {
        throw new Error("Resend must not be constructed for invalid input.");
      }
    },
  });
  assert.equal(response.statusCode, 400);
});

test("send-email sends through Resend with the verified sender and returns only its ID", async () => {
  const previousToken = process.env.EMAIL_FUNCTION_TOKEN;
  const previousKey = process.env.RESEND_API_KEY;
  process.env.EMAIL_FUNCTION_TOKEN = TOKEN;
  process.env.RESEND_API_KEY = "test-key-not-a-real-secret";
  let sendArguments;
  try {
    const response = await handler(event("POST", {
      to: ["one@example.com", "two@example.com"],
      subject: "Test email",
      html: "<p>Hello</p>",
      text: "Hello",
      headers: { "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
      idempotencyKey: "test-message-1",
    }), {}, {
      Resend: class {
        constructor(apiKey) {
          assert.equal(apiKey, "test-key-not-a-real-secret");
          this.emails = {
            send: async (...args) => {
              sendArguments = args;
              return { data: { id: "email-test-id" }, error: null };
            },
          };
        }
      },
    });

    assert.equal(response.statusCode, 200);
    assert.deepEqual(JSON.parse(response.body), { id: "email-test-id" });
    assert.deepEqual(sendArguments, [
      {
        from: "RMRDC CAS <noreply@rmrdc-cas.com.ng>",
        to: ["one@example.com", "two@example.com"],
        subject: "Test email",
        html: "<p>Hello</p>",
        text: "Hello",
        headers: { "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
      },
      { idempotencyKey: "test-message-1" },
    ]);
  } finally {
    if (previousToken === undefined) delete process.env.EMAIL_FUNCTION_TOKEN;
    else process.env.EMAIL_FUNCTION_TOKEN = previousToken;
    if (previousKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = previousKey;
  }
});

test("send-email returns a provider error without exposing provider details", async () => {
  const previousToken = process.env.EMAIL_FUNCTION_TOKEN;
  const previousKey = process.env.RESEND_API_KEY;
  process.env.EMAIL_FUNCTION_TOKEN = TOKEN;
  process.env.RESEND_API_KEY = "test-key-not-a-real-secret";
  const originalError = console.error;
  console.error = () => {};
  try {
    const response = await handler(event("POST", {
      to: "one@example.com",
      subject: "Test email",
      text: "Hello",
    }), {}, {
      Resend: class {
        constructor() {
          this.emails = { send: async () => ({ error: { message: "provider detail" } }) };
        }
      },
    });
    assert.equal(response.statusCode, 502);
    assert.deepEqual(JSON.parse(response.body), { error: "Email delivery failed." });
  } finally {
    console.error = originalError;
    if (previousToken === undefined) delete process.env.EMAIL_FUNCTION_TOKEN;
    else process.env.EMAIL_FUNCTION_TOKEN = previousToken;
    if (previousKey === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = previousKey;
  }
});

