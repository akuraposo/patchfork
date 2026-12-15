import { describe, expect, it } from "vitest";
import { signTestWebhook, verifyIncomingWebhook } from "../src/verifier";
import { WebhookQueue } from "../src/queue";

describe("webhook-worker suite", () => {
  const secret = "whsec_worker_prod_99";

  it("01 accepts validly signed webhook", () => {
    const payload = JSON.stringify({ event: "job.created", id: "evt_01" });
    const signature = signTestWebhook(payload, secret);
    expect(
      verifyIncomingWebhook({ id: "evt_01", event: "job.created", payload, signature }, secret)
    ).toBe(true);
  });

  it("02 rejects tampered payload", () => {
    const payload = JSON.stringify({ event: "job.created", id: "evt_02" });
    const signature = signTestWebhook(payload, secret);
    expect(
      verifyIncomingWebhook(
        { id: "evt_02", event: "job.created", payload: `${payload} `, signature },
        secret
      )
    ).toBe(false);
  });

  it("03 rejects mismatched length signature", () => {
    const payload = JSON.stringify({ id: "evt_03" });
    expect(
      verifyIncomingWebhook({ id: "evt_03", event: "ping", payload, signature: "short" }, secret)
    ).toBe(false);
  });

  it("04 rejects empty signature", () => {
    expect(
      verifyIncomingWebhook({ id: "evt_04", event: "ping", payload: "{}", signature: "" }, secret)
    ).toBe(false);
  });

  it("05 rejects empty payload", () => {
    const signature = signTestWebhook("{}", secret);
    expect(
      verifyIncomingWebhook({ id: "evt_05", event: "ping", payload: "", signature }, secret)
    ).toBe(false);
  });

  it("06 rejects empty secret", () => {
    const signature = signTestWebhook("{}", secret);
    expect(
      verifyIncomingWebhook({ id: "evt_06", event: "ping", payload: "{}", signature }, "")
    ).toBe(false);
  });

  it("07 dispatches valid webhook through queue", () => {
    const queue = new WebhookQueue();
    const payload = JSON.stringify({ id: "evt_07" });
    const signature = signTestWebhook(payload, secret);
    const res = queue.dispatch({ id: "evt_07", event: "sync", payload, signature }, secret);
    expect(res.accepted).toBe(true);
    expect(res.processedIds).toEqual(["evt_07"]);
  });

  it("08 blocks duplicate delivery idempotently", () => {
    const queue = new WebhookQueue();
    const payload = JSON.stringify({ id: "evt_08" });
    const signature = signTestWebhook(payload, secret);
    queue.dispatch({ id: "evt_08", event: "sync", payload, signature }, secret);
    const dup = queue.dispatch({ id: "evt_08", event: "sync", payload, signature }, secret);
    expect(dup.accepted).toBe(false);
    expect(dup.reason).toBe("duplicate_delivery");
  });

  it("09 blocks invalid signature in queue", () => {
    const queue = new WebhookQueue();
    const res = queue.dispatch(
      { id: "evt_09", event: "sync", payload: "{}", signature: "bad" },
      secret
    );
    expect(res.accepted).toBe(false);
    expect(res.reason).toBe("invalid_signature");
  });

  it("10 tracks multiple distinct accepted deliveries", () => {
    const queue = new WebhookQueue();
    for (const id of ["evt_10a", "evt_10b"]) {
      const payload = JSON.stringify({ id });
      const signature = signTestWebhook(payload, secret);
      queue.dispatch({ id, event: "sync", payload, signature }, secret);
    }
    const last = queue.dispatch(
      {
        id: "evt_10c",
        event: "sync",
        payload: JSON.stringify({ id: "evt_10c" }),
        signature: signTestWebhook(JSON.stringify({ id: "evt_10c" }), secret),
      },
      secret
    );
    expect(last.processedIds).toEqual(["evt_10a", "evt_10b", "evt_10c"]);
  });

  it("11 produces deterministic HMAC digests", () => {
    const a = signTestWebhook("alpha", secret);
    const b = signTestWebhook("alpha", secret);
    expect(a).toBe(b);
    expect(a.length).toBe(64);
  });

  it("12 isolates different secrets", () => {
    const sig = signTestWebhook("beta", secret);
    expect(verifyIncomingWebhook({ id: "evt_12", event: "ping", payload: "beta", signature: sig }, "other")).toBe(false);
  });
});
