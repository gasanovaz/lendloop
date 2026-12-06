import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const WORKFLOW_DIR = path.resolve(process.cwd(), "n8n/workflows");
const EXPECTED_FILES = [
  "01-loan-request-notification.json",
  "02-overdue-loan-reminders.json",
  "03-automation-error-handler.json",
];

// Reject accidental hardcoded secrets in exported workflow JSONs
const SECRET_PATTERNS = [
  /sk_(live|test)_[A-Za-z0-9]{16,}/,
  /pk_(live|test)_[A-Za-z0-9]{16,}/,
  /xox[baprs]-[A-Za-z0-9-]{16,}/,
  /ghp_[A-Za-z0-9]{20,}/,
  /hooks\.slack\.com\/services\/[A-Za-z0-9/]+/,
  /discord\.com\/api\/webhooks\/\d+\/[A-Za-z0-9_-]+/,
  /Bearer\s+[A-Za-z0-9._-]{20,}/,
];

let checked = 0;

for (const file of EXPECTED_FILES) {
  const fullPath = path.join(WORKFLOW_DIR, file);
  assert.ok(fs.existsSync(fullPath), `Missing workflow export: ${file}`);

  const raw = fs.readFileSync(fullPath, "utf8");
  for (const rx of SECRET_PATTERNS) {
    assert.ok(!rx.test(raw), `Potential hardcoded secret matched ${rx} in ${file}`);
  }

  const wf = JSON.parse(raw);
  assert.equal(typeof wf.name, "string", `${file}: missing workflow name`);
  assert.ok(Array.isArray(wf.nodes) && wf.nodes.length >= 3, `${file}: expected >= 3 nodes`);
  assert.equal(typeof wf.connections, "object", `${file}: missing connections`);
  assert.equal(wf.active, false, `${file}: exported workflow should default to active=false`);

  const nodeNames = new Set(wf.nodes.map((n) => n.name));
  assert.equal(nodeNames.size, wf.nodes.length, `${file}: duplicate node names found`);

  // Verify every connection endpoint matches an existing node
  for (const [source, outputs] of Object.entries(wf.connections)) {
    assert.ok(nodeNames.has(source), `${file}: connection source "${source}" not found`);
    for (const branch of outputs.main || []) {
      for (const edge of branch) {
        assert.ok(
          nodeNames.has(edge.node),
          `${file}: connection target "${edge.node}" not found`
        );
      }
    }
  }

  if (file.startsWith("01-") || file.startsWith("02-")) {
    assert.equal(
      wf.settings?.errorWorkflow,
      "LendLoop - 03 Automation Error Handler",
      `${file}: must reference the centralized error workflow`
    );

    const httpNodes = wf.nodes.filter((n) => n.type === "n8n-nodes-base.httpRequest");
    assert.ok(httpNodes.length >= 2, `${file}: expected outbound HTTP nodes`);
    for (const node of httpNodes) {
      assert.equal(
        node.retryOnFail,
        true,
        `${file}: HTTP node "${node.name}" must enable retryOnFail`
      );
      assert.ok(
        (node.maxTries ?? 0) >= 2,
        `${file}: HTTP node "${node.name}" must retry at least twice`
      );
    }
  }

  if (file.startsWith("01-")) {
    assert.ok(
      raw.includes("timingSafeEqual"),
      `${file}: inbound webhook must verify HMAC with crypto.timingSafeEqual`
    );
    assert.ok(
      raw.includes("N8N_WEBHOOK_SECRET") &&
        (raw.includes("$env") || raw.includes("$vars")),
      `${file}: must load N8N_WEBHOOK_SECRET from $env`
    );
  }

  if (file.startsWith("02-")) {
    assert.ok(
      raw.includes("CONVEX_N8N_SHARED_SECRET") &&
        (raw.includes("$env") || raw.includes("$vars")),
      `${file}: must load CONVEX_N8N_SHARED_SECRET from $env`
    );
    assert.ok(
      raw.includes("x-idempotency-key"),
      `${file}: must send x-idempotency-key on write-back`
    );
  }

  checked++;
  console.log(`PASS ${file} (${wf.nodes.length} nodes, 0 secrets, connections valid)`);
}

console.log(`All ${checked} n8n workflow exports verified.`);
