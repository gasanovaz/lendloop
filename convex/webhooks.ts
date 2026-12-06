import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";
import { automationEventTypeValidator } from "./schema";
import {
  buildCanonicalPayload,
  IDEMPOTENCY_HEADER,
  SIGNATURE_HEADER,
  signHmacSha256,
  TIMESTAMP_HEADER,
} from "./lib/security";

const MAX_ATTEMPTS = 3;
const RETRY_DELAYS_MS = [400, 1200];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Outbound HMAC-SHA256 signed webhook dispatcher (Convex -> n8n).
 * Retries transient 5xx/network failures with exponential backoff and ALWAYS
 * records failure state in `automationEvents` so failed runs never fail silently.
 */
export const dispatchLoanNotification = internalAction({
  args: {
    loanId: v.id("loans"),
    eventType: automationEventTypeValidator,
    idempotencyKey: v.string(),
  },
  handler: async (ctx, args) => {
    const webhookUrl = process.env.N8N_LOAN_EVENT_WEBHOOK_URL?.trim();
    const secret = process.env.N8N_WEBHOOK_SECRET?.trim();

    if (!webhookUrl || !secret) {
      await ctx.runMutation(internal.automations.recordOutboundAttempt, {
        idempotencyKey: args.idempotencyKey,
        status: "skipped",
        attempt: 0,
        summary: "n8n webhook not configured (set N8N_LOAN_EVENT_WEBHOOK_URL & N8N_WEBHOOK_SECRET)",
      });
      return { ok: false, reason: "not_configured" };
    }

    let parsedUrl: URL;
    try {
      parsedUrl = new URL(webhookUrl);
      if (parsedUrl.protocol !== "https:" && parsedUrl.protocol !== "http:") {
        throw new Error("Unsupported protocol");
      }
    } catch {
      await ctx.runMutation(internal.automations.recordOutboundAttempt, {
        idempotencyKey: args.idempotencyKey,
        status: "failed",
        attempt: 1,
        summary: "Invalid n8n webhook URL",
        errorMessage: "N8N_LOAN_EVENT_WEBHOOK_URL must be a valid HTTP(S) URL.",
      });
      return { ok: false, reason: "invalid_url" };
    }

    const payload = await ctx.runQuery(
      internal.automations.getMinimalNotificationPayload,
      {
        loanId: args.loanId,
        eventType: args.eventType,
      }
    );

    if (!payload) {
      await ctx.runMutation(internal.automations.recordOutboundAttempt, {
        idempotencyKey: args.idempotencyKey,
        status: "skipped",
        attempt: 0,
        summary: "Loan record missing before dispatch",
      });
      return { ok: false, reason: "missing_loan" };
    }

    const rawBody = JSON.stringify({
      idempotencyKey: args.idempotencyKey,
      ...payload,
    });

    let lastError = "Unknown delivery error";
    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        const timestampSec = String(Math.floor(Date.now() / 1000));
        const canonical = buildCanonicalPayload({
          timestampSec,
          method: "POST",
          path: parsedUrl.pathname,
          rawBody,
        });
        const signature = await signHmacSha256(secret, canonical);

        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 8000);
        const response = await fetch(webhookUrl, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            [TIMESTAMP_HEADER]: timestampSec,
            [SIGNATURE_HEADER]: signature,
            [IDEMPOTENCY_HEADER]: args.idempotencyKey,
            "user-agent": "LendLoop-Convex-Webhook/1.0",
          },
          body: rawBody,
          signal: controller.signal,
        });
        clearTimeout(timer);

        if (response.ok) {
          let executionId: string | undefined;
          try {
            const json = (await response.json()) as { executionId?: string };
            if (typeof json.executionId === "string") {
              executionId = json.executionId;
            }
          } catch {
            // 200/202 empty body is valid
          }

          await ctx.runMutation(internal.automations.recordOutboundAttempt, {
            idempotencyKey: args.idempotencyKey,
            status: "sent",
            attempt,
            executionId,
            summary: `Notification sent to ${payload.recipientRole} (${payload.eventType.replace("_", " ")})`,
          });
          return { ok: true, attempt };
        }

        const errSnippet = (await response.text().catch(() => "")).slice(0, 180);
        lastError = `HTTP ${response.status}${errSnippet ? `: ${errSnippet}` : ""}`;

        // Do not retry permanent 4xx errors (except 429 rate-limit)
        if (response.status >= 400 && response.status < 500 && response.status !== 429) {
          break;
        }
      } catch (err) {
        lastError = err instanceof Error ? err.message : "Network error";
      }

      const delay = RETRY_DELAYS_MS[attempt - 1];
      if (delay !== undefined) {
        await sleep(delay);
      }
    }

    await ctx.runMutation(internal.automations.recordOutboundAttempt, {
      idempotencyKey: args.idempotencyKey,
      status: "failed",
      attempt: MAX_ATTEMPTS,
      summary: `Notification failed after ${MAX_ATTEMPTS} attempts`,
      errorMessage: lastError,
    });
    return { ok: false, error: lastError };
  },
});
