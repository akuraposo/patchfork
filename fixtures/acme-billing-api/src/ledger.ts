export interface BillingLedgerState {
  invoices: Record<string, { status: "open" | "paid" | "refunded"; totalCents: number; currency: string }>;
  refunds: Record<string, { chargeId: string; refundedCents: number }>;
}

export function createBillingLedger(): BillingLedgerState {
  return {
    invoices: {},
    refunds: {},
  };
}
