import { verifyIncomingWebhook, type IncomingWebhook } from "./verifier";

export interface DispatchResult {
  accepted: boolean;
  reason?: string;
  processedIds: string[];
}

export class WebhookQueue {
  private readonly seenIds = new Set<string>();
  private readonly processed: string[] = [];

  dispatch(webhook: IncomingWebhook, secret: string): DispatchResult {
    if (this.seenIds.has(webhook.id)) {
      return {
        accepted: false,
        reason: "duplicate_delivery",
        processedIds: [...this.processed],
      };
    }

    if (!verifyIncomingWebhook(webhook, secret)) {
      return {
        accepted: false,
        reason: "invalid_signature",
        processedIds: [...this.processed],
      };
    }

    this.seenIds.add(webhook.id);
    this.processed.push(webhook.id);
    return {
      accepted: true,
      processedIds: [...this.processed],
    };
  }
}
