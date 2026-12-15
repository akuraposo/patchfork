import { StripeSdkClient, type WebhookVerificationResult } from "stripe-sdk";
import type { BillingLedgerState } from "./ledger";

export function handleStripeWebhook(
  client: StripeSdkClient,
  ledger: BillingLedgerState,
  rawBody: string,
  sigHeader: string,
  secret: string
): WebhookVerificationResult {
  const verified = client.verifyWebhook(rawBody, sigHeader, secret);
  if (!verified.valid) {
    return verified;
  }

  const invoiceId = typeof verified.payload.invoiceId === "string" ? verified.payload.invoiceId : null;
  if (verified.eventType === "invoice.paid" && invoiceId && ledger.invoices[invoiceId]) {
    ledger.invoices[invoiceId].status = "paid";
  } else if (verified.eventType === "charge.refunded" && invoiceId && ledger.invoices[invoiceId]) {
    ledger.invoices[invoiceId].status = "refunded";
  }
  return verified;
}
