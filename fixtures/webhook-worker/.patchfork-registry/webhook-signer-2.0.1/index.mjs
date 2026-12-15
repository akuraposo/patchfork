import { createHmac, timingSafeEqual } from "node:crypto";

export function computeSignature(payload, secret) {
  return createHmac("sha256", secret).update(payload).digest("hex");
}

export function verifySignatureStrict(options) {
  const { payload, signature, secret, timestampMs, maxAgeMs = 300000 } = options ?? {};
  if (!payload || !signature || !secret) return false;
  if (typeof timestampMs === "number") {
    if (Math.abs(Date.now() - timestampMs) > maxAgeMs) return false;
  }
  const expectedBuf = Buffer.from(computeSignature(payload, secret), "utf8");
  const actualBuf = Buffer.from(String(signature), "utf8");
  if (expectedBuf.length !== actualBuf.length) return false;
  return timingSafeEqual(expectedBuf, actualBuf);
}
