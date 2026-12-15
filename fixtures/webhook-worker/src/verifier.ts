import { computeSignature, verifySignature } from "webhook-signer";

export interface IncomingWebhook {
  id: string;
  event: string;
  payload: string;
  signature: string;
  timestampMs?: number;
}

export function signTestWebhook(payload: string, secret: string): string {
  return computeSignature(payload, secret);
}

export function verifyIncomingWebhook(webhook: IncomingWebhook, secret: string): boolean {
  return verifySignature(webhook.payload, webhook.signature, secret);
}
