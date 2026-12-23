#!/usr/bin/env node
/**
 * HTTP smoke check for the local workspace stack (after `docker compose up -d --build`).
 *
 * Polls the platform health endpoint, public site/Studio routes, Mailpit and one
 * public API read model until they pass or the timeout expires.
 *
 * Usage: node scripts/smoke.mjs [--timeout-ms=60000]
 */
const timeoutArg = process.argv.find((arg) => arg.startsWith("--timeout-ms="));
const timeoutMs = timeoutArg ? Number(timeoutArg.split("=")[1]) : 60_000;
if (!Number.isFinite(timeoutMs) || timeoutMs < 0) {
  console.error("Invalid --timeout-ms value");
  process.exit(2);
}

const targets = [
  {
    name: "platform health",
    url: "http://localhost:8080/actuator/health",
    check: async (res) => {
      if (!res.ok) return `status ${res.status}`;
      const body = await res.json();
      return body.status === "UP" ? null : `status ${JSON.stringify(body.status)}`;
    },
  },
  {
    name: "platform Jublawoma events",
    url: "http://localhost:8080/api/v1/public/jublawoma/events",
    check: async (res) => {
      if (!res.ok) return `status ${res.status}`;
      const body = await res.json();
      return Array.isArray(body.items) ? null : "response has no items array";
    },
  },
  { name: "studio", url: "http://localhost:8000/", check: html },
  { name: "jublawoma", url: "http://localhost:8001/", check: html },
  { name: "unclet", url: "http://localhost:8002/", check: html },
  { name: "zelglihof", url: "http://localhost:8003/", check: html },
  { name: "oliumbi", url: "http://localhost:8004/", check: html },
  { name: "mailpit", url: "http://localhost:8025/", check: html },
];

async function html(res) {
  if (!res.ok) return `status ${res.status}`;
  const text = await res.text();
  return /<html[\s>]/i.test(text) ? null : "response is not HTML";
}

async function checkTarget(target) {
  try {
    const res = await fetch(target.url, { signal: AbortSignal.timeout(5_000) });
    const problem = await target.check(res);
    return problem;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

const deadline = Date.now() + timeoutMs;
let lastProblems = new Map();
let ready = false;
while (true) {
  const results = await Promise.all(
    targets.map(async (target) => ({ target, problem: await checkTarget(target) })),
  );
  const problems = new Map(results.filter((r) => r.problem).map((r) => [r.target.name, r.problem]));
  lastProblems = problems;
  if (problems.size === 0) {
    ready = true;
    for (const target of targets) console.log(`ok   ${target.name} (${target.url})`);
    break;
  }
  if (Date.now() >= deadline) break;
  await new Promise((resolve) => setTimeout(resolve, 1_000));
}

if (!ready) {
  for (const target of targets) {
    const problem = lastProblems.get(target.name);
    if (problem) console.error(`FAIL ${target.name} (${target.url}): ${problem}`);
    else console.log(`ok   ${target.name} (${target.url})`);
  }
  console.error(`\nWorkspace smoke failed after ${timeoutMs}ms.`);
  process.exit(1);
}

const securityChecks = [
  {
    name: "studio login rejects missing same-origin signals",
    expected: [403],
    headers: {},
  },
  {
    name: "studio login rejects cross-origin origin",
    expected: [403],
    headers: { Origin: "https://evil.example.test" },
  },
  {
    name: "studio login accepts same-origin (bad credentials -> 401)",
    expected: [401],
    headers: { Origin: "http://localhost:8000" },
  },
];
let securityFailures = 0;
for (const check of securityChecks) {
  try {
    const res = await fetch("http://localhost:8000/api/session/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...check.headers },
      body: JSON.stringify({ username: "nobody", password: "wrong-password" }),
      signal: AbortSignal.timeout(5_000),
    });
    await res.body?.cancel();
    if (!check.expected.includes(res.status)) {
      securityFailures += 1;
      console.error(`FAIL ${check.name}: expected ${check.expected.join("/")}, got ${res.status}`);
    } else {
      console.log(`ok   ${check.name}`);
    }
  } catch (error) {
    securityFailures += 1;
    console.error(`FAIL ${check.name}: ${error instanceof Error ? error.message : String(error)}`);
  }
}
if (securityFailures) {
  console.error(`\nWorkspace smoke failed: ${securityFailures} security route check(s).`);
  process.exit(1);
}
console.log("\nWorkspace smoke passed.");
