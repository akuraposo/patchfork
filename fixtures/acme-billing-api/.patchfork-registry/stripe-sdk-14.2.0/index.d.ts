export interface CreateInvoiceParams {
  customerId: string;
  amount: number;
  currency: string;
  taxCents?: number;
}

export interface InvoiceRecord {
  id: string;
  customerId: string;
  totalCents: number;
  currency: string;
  status: "open" | "paid";
}

export interface RefundChargeParams {
  chargeId: string;
  amount?: number;
  idempotencyKey: string;
}

export interface RefundRecord {
  refundId: string;
  chargeId: string;
  refundedCents: number;
  idempotencyKey: string;
  status: "succeeded";
}

export interface VerifyWebhookParams {
  rawBody: string;
  signature: string;
  secret: string;
  toleranceSec?: number;
}

export interface WebhookVerificationResult {
  valid: boolean;
  eventType: string;
  payload: Record<string, unknown>;
}

export declare class StripeSdkClient {
  constructor(apiKey: string);
  createInvoice(params: CreateInvoiceParams): InvoiceRecord;
  refundCharge(params: RefundChargeParams): RefundRecord;
  verifyWebhook(params: VerifyWebhookParams): WebhookVerificationResult;
}
