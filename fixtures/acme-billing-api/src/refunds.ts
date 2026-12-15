import { StripeSdkClient, type RefundRecord } from "stripe-sdk";
import type { BillingLedgerState } from "./ledger";

export interface RefundRequest {
  chargeId: string;
  amountCents: number;
  idempotencyKey?: string;
}

export function processRefund(
  client: StripeSdkClient,
  ledger: BillingLedgerState,
  request: RefundRequest
): RefundRecord {
  const refund = client.refundCharge(request.chargeId, request.amountCents);
  ledger.refunds[refund.refundId] = {
    chargeId: refund.chargeId,
    refundedCents: refund.refundedCents,
  };
  return refund;
}

export function processPartialRefund(
  client: StripeSdkClient,
  ledger: BillingLedgerState,
  chargeId: string,
  amountCents: number,
  idempotencyKey: string
): RefundRecord {
  return processRefund(client, ledger, { chargeId, amountCents, idempotencyKey });
}
