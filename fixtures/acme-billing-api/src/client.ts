import { StripeSdkClient, type InvoiceRecord } from "stripe-sdk";
import type { BillingLedgerState } from "./ledger";

export interface IssueInvoiceInput {
  customerId: string;
  amountCents: number;
  currency?: string;
  taxCents?: number;
}

export function createStripeClient(apiKey = "sk_test_acme_billing"): StripeSdkClient {
  return new StripeSdkClient(apiKey);
}

export function issueCustomerInvoice(
  client: StripeSdkClient,
  ledger: BillingLedgerState,
  input: IssueInvoiceInput
): InvoiceRecord {
  const invoice = client.createInvoice(
    input.customerId,
    input.amountCents + (input.taxCents ?? 0),
    input.currency ?? "usd"
  );
  ledger.invoices[invoice.id] = {
    status: invoice.status,
    totalCents: invoice.totalCents,
    currency: invoice.currency,
  };
  return invoice;
}
