import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { handleInvestorSubscription, isMatchingSuccessfulPayment } from "./index.ts";

Deno.test("investor-subscription requires authenticated POST requests", async () => {
  const getResponse = await handleInvestorSubscription(new Request("https://project.supabase.co/functions/v1/investor-subscription"));
  assertEquals(getResponse.status, 405);

  const postResponse = await handleInvestorSubscription(new Request("https://project.supabase.co/functions/v1/investor-subscription", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "initialize" }),
  }));
  assertEquals(postResponse.status, 401);
});

Deno.test("investor-subscription accepts only successful matching Paystack payments", () => {
  const transaction = {
    id: 12345,
    status: "success",
    amount: 2_500_000,
    currency: "NGN",
    customer: { email: "investor@example.com" },
  };

  assertEquals(isMatchingSuccessfulPayment(transaction, 2_500_000, "NGN", "INVESTOR@example.com"), true);
  assertEquals(isMatchingSuccessfulPayment({ ...transaction, amount: 2_499_999 }, 2_500_000, "NGN", "investor@example.com"), false);
  assertEquals(isMatchingSuccessfulPayment({ ...transaction, currency: "USD" }, 2_500_000, "NGN", "investor@example.com"), false);
  assertEquals(isMatchingSuccessfulPayment({ ...transaction, customer: { email: "other@example.com" } }, 2_500_000, "NGN", "investor@example.com"), false);
  assertEquals(isMatchingSuccessfulPayment({ ...transaction, status: "pending" }, 2_500_000, "NGN", "investor@example.com"), false);
});
