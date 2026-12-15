export class StripeSdkClient {
  constructor(apiKey) {
    if (!apiKey) throw new Error("API key is required");
    this.apiKey = apiKey;
  }

  createInvoice(params) {
    if (!params || typeof params !== "object") {
      throw new TypeError("v14 createInvoice requires an options object");
    }
    const { customerId, amount, currency, taxCents = 0 } = params;
    if (!customerId) throw new Error("customerId is required");
    if (typeof amount !== "number" || amount <= 0) {
      throw new Error("amount must be positive");
    }
    if (!currency) throw new Error("currency is required");
    return {
      id: `in_${customerId}_${amount + taxCents}`,
      customerId,
      totalCents: amount + taxCents,
      currency: currency.toLowerCase(),
      status: "open",
    };
  }

  refundCharge(params) {
    if (!params || typeof params !== "object") {
      throw new TypeError("v14 refundCharge requires an options object");
    }
    const { chargeId, amount = 0, idempotencyKey } = params;
    if (!chargeId) throw new Error("chargeId is required");
    if (!idempotencyKey || typeof idempotencyKey !== "string" || idempotencyKey.trim() === "") {
      throw new Error("v14 refundCharge requires a non-empty idempotencyKey");
    }
    if (amount < 0) throw new Error("refund amount cannot be negative");
    return {
      refundId: `re_${chargeId}_${idempotencyKey}`,
      chargeId,
      refundedCents: amount,
      idempotencyKey,
      status: "succeeded",
    };
  }

  verifyWebhook(params) {
    if (!params || typeof params !== "object") {
      throw new TypeError("v14 verifyWebhook requires an options object");
    }
    const { rawBody, signature, secret, toleranceSec = 300 } = params;
    if (!signature || !secret || !signature.startsWith("v1=") || !signature.includes(secret)) {
      return { valid: false, eventType: "unknown", payload: {} };
    }
    const parsed = JSON.parse(rawBody);
    if (typeof parsed.issuedAtSec === "number" && toleranceSec > 0) {
      const ageSec = Math.abs(Math.floor(Date.now() / 1000) - parsed.issuedAtSec);
      if (ageSec > toleranceSec) {
        return { valid: false, eventType: "expired", payload: {} };
      }
    }
    return {
      valid: true,
      eventType: String(parsed.type ?? "unknown"),
      payload: parsed.data ?? {},
    };
  }
}
