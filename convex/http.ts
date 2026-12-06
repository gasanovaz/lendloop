import { httpRouter } from "convex/server";
import { internal } from "./_generated/api";
import { httpAction } from "./_generated/server";
import {
  IDEMPOTENCY_HEADER,
  SIGNATURE_HEADER,
  TIMESTAMP_HEADER,
  verifySignedRequest,
} from "./lib/security";
import { isValidIsoDate } from "./lib/domain";

const http = httpRouter();

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

const VALID_EVENTS = new Set([
  "request_created",
  "request_approved",
  "request_declined",
  "loan_returned",
  "request_cancelled",
  "overdue_reminder",
  "workflow_error",
]);

const VALID_STATUSES = new Set(["queued", "sent", "failed", "skipped"]);

/**
 * Health check (returns no sensitive info).
 */
http.route({
  path: "/api/health",
  method: "GET",
  handler: httpAction(async () => {
    return jsonResponse({ ok: true, service: "lendloop-convex" });
  }),
});

/**
 * GET /api/n8n/overdue-loans
 * Called daily by n8n workflow `02-overdue-loan-reminders.json`.
 * Protected by HMAC-SHA256 signature (`CONVEX_N8N_SHARED_SECRET`) + ±5 min replay window.
 */
http.route({
  path: "/api/n8n/overdue-loans",
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const url = new URL(request.url);
    const pathWithQuery = `${url.pathname}${url.search}`;

    const auth = await verifySignedRequest({
      secret: process.env.CONVEX_N8N_SHARED_SECRET,
      method: "GET",
      path: pathWithQuery,
      rawBody: "",
      signatureHeader: request.headers.get(SIGNATURE_HEADER),
      timestampHeader: request.headers.get(TIMESTAMP_HEADER),
    });

    if (!auth.ok) {
      return jsonResponse({ ok: false, error: auth.error }, auth.status);
    }

    const asOfParam = url.searchParams.get("asOf");
    if (asOfParam && !isValidIsoDate(asOfParam)) {
      return jsonResponse(
        { ok: false, error: "Query parameter `asOf` must be YYYY-MM-DD." },
        400
      );
    }

    const data = await ctx.runQuery(internal.automations.listOverdueForN8n, {
      asOfDate: asOfParam ?? undefined,
    });
    return jsonResponse({ ok: true, ...data }, 200);
  }),
});

/**
 * POST /api/n8n/reminder-status
 * Idempotent write-back endpoint for n8n overdue reminders, notification confirmations,
 * and workflow error alerts (`03-automation-error-handler.json`).
 */
http.route({
  path: "/api/n8n/reminder-status",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const rawBody = await request.text();
    if (rawBody.length > 32_768) {
      return jsonResponse({ ok: false, error: "Payload too large." }, 413);
    }

    const url = new URL(request.url);
    const auth = await verifySignedRequest({
      secret: process.env.CONVEX_N8N_SHARED_SECRET,
      method: "POST",
      path: url.pathname,
      rawBody,
      signatureHeader: request.headers.get(SIGNATURE_HEADER),
      timestampHeader: request.headers.get(TIMESTAMP_HEADER),
    });

    if (!auth.ok) {
      return jsonResponse({ ok: false, error: auth.error }, auth.status);
    }

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawBody) as Record<string, unknown>;
    } catch {
      return jsonResponse({ ok: false, error: "Invalid JSON body." }, 400);
    }

    const idempotencyKey = String(
      request.headers.get(IDEMPOTENCY_HEADER) ?? parsed.idempotencyKey ?? ""
    ).trim();
    if (idempotencyKey.length < 4 || idempotencyKey.length > 160) {
      return jsonResponse(
        { ok: false, error: "Missing or invalid idempotencyKey." },
        400
      );
    }

    const eventType = String(parsed.eventType ?? "overdue_reminder");
    const status = String(parsed.status ?? "sent");
    if (!VALID_EVENTS.has(eventType)) {
      return jsonResponse({ ok: false, error: "Unsupported eventType." }, 400);
    }
    if (!VALID_STATUSES.has(status)) {
      return jsonResponse({ ok: false, error: "Unsupported status." }, 400);
    }

    const result = await ctx.runMutation(internal.automations.recordInboundStatus, {
      idempotencyKey,
      loanId: typeof parsed.loanId === "string" ? parsed.loanId : undefined,
      eventType: eventType as
        | "request_created"
        | "request_approved"
        | "request_declined"
        | "loan_returned"
        | "request_cancelled"
        | "overdue_reminder"
        | "workflow_error",
      status: status as "queued" | "sent" | "failed" | "skipped",
      channel: typeof parsed.channel === "string" ? parsed.channel : "n8n_mock_log",
      summary:
        typeof parsed.summary === "string"
          ? parsed.summary
          : "Reminder status recorded",
      workflowName:
        typeof parsed.workflowName === "string"
          ? parsed.workflowName
          : "02-overdue-loan-reminders",
      executionId:
        typeof parsed.executionId === "string" ? parsed.executionId : undefined,
      errorMessage:
        typeof parsed.errorMessage === "string" ? parsed.errorMessage : undefined,
      recipientEmailHint:
        typeof parsed.recipientEmailHint === "string"
          ? parsed.recipientEmailHint
          : undefined,
    });

    return jsonResponse({ ok: true, ...result }, 200);
  }),
});

export default http;
