import { describe, expect, it, beforeEach } from "vitest";
import { createBillingLedger, type BillingLedgerState } from "../src/ledger";
import { createStripeClient, issueCustomerInvoice } from "../src/client";
import { processPartialRefund, processRefund } from "../src/refunds";
import { handleStripeWebhook } from "../src/webhooks";

describe("acme-billing-api suite", () => {
  const secret = "whsec_acme_123";
  let ledger: BillingLedgerState;

  beforeEach(() => {
    ledger = createBillingLedger();
  });

  it("01 issues a standard USD invoice", () => {
    const client = createStripeClient();
    const inv = issueCustomerInvoice(client, ledger, { customerId: "cus_01", amountCents: 2500 });
    expect(inv.totalCents).toBe(2500);
    expect(inv.currency).toBe("usd");
    expect(inv.status).toBe("open");
  });

  it("02 normalizes uppercase currency codes", () => {
    const client = createStripeClient();
    const inv = issueCustomerInvoice(client, ledger, {
      customerId: "cus_02",
      amountCents: 4000,
      currency: "EUR",
    });
    expect(inv.currency).toBe("eur");
  });

  it("03 includes taxCents in total invoice amount", () => {
    const client = createStripeClient();
    const inv = issueCustomerInvoice(client, ledger, {
      customerId: "cus_03",
      amountCents: 1000,
      taxCents: 150,
    });
    expect(inv.totalCents).toBe(1150);
  });

  it("04 persists issued invoice in billing ledger", () => {
    const client = createStripeClient();
    const inv = issueCustomerInvoice(client, ledger, { customerId: "cus_04", amountCents: 5000 });
    expect(ledger.invoices[inv.id]).toEqual({ status: "open", totalCents: 5000, currency: "usd" });
  });

  it("05 rejects missing customerId", () => {
    const client = createStripeClient();
    expect(() =>
      issueCustomerInvoice(client, ledger, { customerId: "", amountCents: 1200 })
    ).toThrow();
  });

  it("06 rejects non-positive amountCents", () => {
    const client = createStripeClient();
    expect(() =>
      issueCustomerInvoice(client, ledger, { customerId: "cus_06", amountCents: 0 })
    ).toThrow();
  });

  it("07 rejects negative amountCents", () => {
    const client = createStripeClient();
    expect(() =>
      issueCustomerInvoice(client, ledger, { customerId: "cus_07", amountCents: -100 })
    ).toThrow();
  });

  it("08 rejects empty API key", () => {
    expect(() => createStripeClient("")).toThrow();
  });

  it("09 processes a full refund with idempotency key", () => {
    const client = createStripeClient();
    const refund = processRefund(client, ledger, {
      chargeId: "ch_09",
      amountCents: 2500,
      idempotencyKey: "idem_09",
    });
    expect(refund.status).toBe("succeeded");
    expect(refund.refundedCents).toBe(2500);
  });

  it("10 processes a partial refund and records in ledger", () => {
    const client = createStripeClient();
    const refund = processPartialRefund(client, ledger, "ch_10", 750, "idem_10");
    expect(refund.refundedCents).toBe(750);
    expect(ledger.refunds[refund.refundId].chargeId).toBe("ch_10");
  });

  it("11 propagates default idempotency key when omitted", () => {
    const client = createStripeClient();
    const refund = processRefund(client, ledger, { chargeId: "ch_11", amountCents: 500 });
    expect(refund.status).toBe("succeeded");
  });

  it("12 rejects refund with empty chargeId", () => {
    const client = createStripeClient();
    expect(() =>
      processRefund(client, ledger, { chargeId: "", amountCents: 500, idempotencyKey: "idem_12" })
    ).toThrow();
  });

  it("13 accepts zero-amount verification refund", () => {
    const client = createStripeClient();
    const refund = processRefund(client, ledger, {
      chargeId: "ch_13",
      amountCents: 0,
      idempotencyKey: "idem_13",
    });
    expect(refund.refundedCents).toBe(0);
  });

  it("14 supports distinct idempotency keys per charge", () => {
    const client = createStripeClient();
    const r1 = processPartialRefund(client, ledger, "ch_14", 300, "idem_14a");
    const r2 = processPartialRefund(client, ledger, "ch_14", 400, "idem_14b");
    expect(r1.refundId).not.toBe(r2.refundId);
  });

  it("15 verifies valid invoice.paid webhook and updates ledger", () => {
    const client = createStripeClient();
    const inv = issueCustomerInvoice(client, ledger, { customerId: "cus_15", amountCents: 3000 });
    const res = handleStripeWebhook(
      client,
      ledger,
      JSON.stringify({ type: "invoice.paid", data: { invoiceId: inv.id } }),
      `v1=${secret}`,
      secret
    );
    expect(res.valid).toBe(true);
    expect(ledger.invoices[inv.id].status).toBe("paid");
  });

  it("16 verifies charge.refunded webhook and updates ledger", () => {
    const client = createStripeClient();
    const inv = issueCustomerInvoice(client, ledger, { customerId: "cus_16", amountCents: 1800 });
    const res = handleStripeWebhook(
      client,
      ledger,
      JSON.stringify({ type: "charge.refunded", data: { invoiceId: inv.id } }),
      `v1=${secret}`,
      secret
    );
    expect(res.valid).toBe(true);
    expect(ledger.invoices[inv.id].status).toBe("refunded");
  });

  it("17 rejects webhook with invalid signature", () => {
    const client = createStripeClient();
    const res = handleStripeWebhook(
      client,
      ledger,
      JSON.stringify({ type: "invoice.paid", data: { invoiceId: "in_missing" } }),
      "v1=wrong_secret",
      secret
    );
    expect(res.valid).toBe(false);
  });

  it("18 rejects webhook with empty signature header", () => {
    const client = createStripeClient();
    const res = handleStripeWebhook(
      client,
      ledger,
      JSON.stringify({ type: "invoice.paid", data: {} }),
      "",
      secret
    );
    expect(res.valid).toBe(false);
  });

  it("19 preserves unknown event type cleanly", () => {
    const client = createStripeClient();
    const res = handleStripeWebhook(
      client,
      ledger,
      JSON.stringify({ type: "customer.updated", data: { id: "cus_19" } }),
      `v1=${secret}`,
      secret
    );
    expect(res.valid).toBe(true);
    expect(res.eventType).toBe("customer.updated");
  });

  it("20 ignores invoice state transition for untracked invoice IDs", () => {
    const client = createStripeClient();
    const res = handleStripeWebhook(
      client,
      ledger,
      JSON.stringify({ type: "invoice.paid", data: { invoiceId: "in_untracked" } }),
      `v1=${secret}`,
      secret
    );
    expect(res.valid).toBe(true);
    expect(ledger.invoices["in_untracked"]).toBeUndefined();
  });
});
