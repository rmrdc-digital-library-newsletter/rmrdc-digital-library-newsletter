import { buildWelcomeEmail, escapeHtml } from "./email-content.ts";

Deno.test("escapeHtml protects markup and attribute values", () => {
  if (escapeHtml(`<Researcher & "Co">`) !== "&lt;Researcher &amp; &quot;Co&quot;&gt;") {
    throw new Error("HTML characters were not escaped.");
  }
});

Deno.test("welcome email personalizes safely and links to the configured site", () => {
  const email = buildWelcomeEmail(`A <B>`, "https://rmrdc-cas.com.ng");

  if (email.subject !== "Welcome to the RMRDC Digital Library") {
    throw new Error("Welcome email subject is incorrect.");
  }
  if (!email.html.includes("Dear A &lt;B&gt;,")) {
    throw new Error("Welcome email did not escape the recipient name.");
  }
  if (!email.html.includes('href="https://rmrdc-cas.com.ng"')) {
    throw new Error("Welcome email is missing the configured site link.");
  }
  if (!email.text.includes("Dear A <B>,")) {
    throw new Error("Plain-text welcome email should preserve the recipient's name.");
  }
});
