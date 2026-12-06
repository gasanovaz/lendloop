#!/usr/bin/env node
/**
 * Developer utility to send an HMAC-SHA256 signed test request to n8n or Convex.
 * Usage:
 *   N8N_WEBHOOK_SECRET=<hex> node scripts/simulate-signed-webhook.mjs loan-event http://localhost:5678/webhook/lendloop-loan-event
 *   CONVEX_N8N_SHARED_SECRET=<hex> node scripts/simulate-signed-webhook.mjs overdue https://your-app.convex.site/api/n8n/overdue-loans
 */
import crypto from "node:crypto";

const [mode, targetUrl] = process.argv.slice(2);
if (!mode || !targetUrl) {
  console.error(
    "Usage: node scripts/simulate-signed-webhook.mjs <loan-event|overdue> <url>"
  );
  process.exit(1);
}

const url = new URL(targetUrl);
const ts = String(Math.floor(Date.now() / 1000));

if (mode === "loan-event") {
  const secret = (process.env.N8N_WEBHOOK_SECRET || "").trim();
  if (secret.length < 16) {
    console.error("Set N8N_WEBHOOK_SECRET (>= 16 chars) in environment.");
    process.exit(1);
  }
  const idempotencyKey = `smoke:loan_demo:${Date.now()}`;
  const body = JSON.stringify({
    idempotencyKey,
    loanId: "demo_loan_id",
    eventType: "request_created",
    status: "requested",
    toolName: "DeWalt 20V Cordless Hammer Drill",
    toolCategory: "power_tools",
    startDate: new Date().toISOString().slice(0, 10),
    endDate: new Date(Date.now() + 2 * 86_400_000).toISOString().slice(0, 10),
    recipientRole: "owner",
    recipientName: "Maya R.",
    recipientEmail: "maya.demo@example.invalid",
    counterpartName: "Omar K.",
    occurredAt: new Date().toISOString(),
  });
  const canonical = `${ts}.POST.${url.pathname}.${body}`;
  const sig =
    "sha256=" +
    crypto.createHmac("sha256", secret).update(canonical, "utf8").digest("hex");

  const res = await fetch(url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-lendloop-timestamp": ts,
      "x-lendloop-signature": sig,
      "x-idempotency-key": idempotencyKey,
    },
    body,
  });
  console.log("HTTP", res.status, await res.text());
} else if (mode === "overdue") {
  const secret = (process.env.CONVEX_N8N_SHARED_SECRET || "").trim();
  if (secret.length < 16) {
    console.error("Set CONVEX_N8N_SHARED_SECRET (>= 16 chars) in environment.");
    process.exit(1);
  }
  const pathWithQuery = `${url.pathname}${url.search}`;
  const canonical = `${ts}.GET.${pathWithQuery}.`;
  const sig =
    "sha256=" +
    crypto.createHmac("sha256", secret).update(canonical, "utf8").digest("hex");

  const res = await fetch(url, {
    method: "GET",
    headers: {
      "x-lendloop-timestamp": ts,
      "x-lendloop-signature": sig,
    },
  });
  console.log("HTTP", res.status, await res.text());
} else {
  console.error(`Unknown mode "${mode}". Use "loan-event" or "overdue".`);
  process.exit(1);
}
