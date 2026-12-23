#!/usr/bin/env node
/**
 * Browser smoke for degraded mode: run while the platform container is stopped
 * (verify.mjs orchestrates stop/start). Static/legal pages must stay available
 * and dynamic pages must show the disclosed platform-unavailable state instead
 * of hanging or blanking.
 *
 * Usage: node scripts/degraded-smoke.mjs
 */
import { BrowserSession, findBrowser } from "./lib/cdp.mjs";

const browserPath = findBrowser();
if (!browserPath) {
  console.error("Degraded browser smoke needs Chrome/Chromium/Edge. Set CHROME_PATH or install one; browser checks are not silently skipped.");
  process.exit(1);
}

const cases = [
  {
    name: "jublawoma static privacy page stays available",
    url: "http://localhost:8001/privacy",
    wait: "document.readyState === 'complete' && document.body.textContent?.includes('Datenschutz')",
    mustContain: "Datenschutz",
  },
  {
    name: "jublawoma dynamic home discloses platform degradation",
    url: "http://localhost:8001/",
    wait: "document.readyState === 'complete' && document.body.textContent?.includes('Inhalte sind gerade nicht verfügbar')",
    mustContain: "Inhalte sind gerade nicht verfügbar",
    timeout: 15_000,
  },
  {
    name: "oliumbi root remains available",
    url: "http://localhost:8004/",
    wait: "document.readyState === 'complete' && Boolean(document.querySelector('h1'))",
    mustContain: "oliumbi",
  },
  {
    name: "studio login screen remains available",
    url: "http://localhost:8000/",
    wait: "document.readyState === 'complete' && (document.querySelector('input[name=\"username\"]') || document.body.textContent?.includes('nicht verfügbar'))",
    bodyAny: true,
  },
];

const browser = await BrowserSession.start();
let failures = 0;
try {
  await browser.setViewport(1280, 900);
  for (const item of cases) {
    try {
      await browser.send("Page.navigate", { url: item.url });
      await browser.waitFor(item.wait, { timeout: item.timeout ?? 20_000, label: item.name });
      const text = await browser.evaluate("document.body.textContent ?? ''");
      if (!item.bodyAny && item.mustContain && !text.includes(item.mustContain)) {
        throw new Error(`missing ${JSON.stringify(item.mustContain)}`);
      }
      console.log(`ok   ${item.name}`);
    } catch (error) {
      failures += 1;
      console.error(`FAIL ${item.name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
} finally {
  await browser.close();
}
if (failures) {
  console.error(`\nDegraded browser smoke failed: ${failures} case(s).`);
  process.exit(1);
}
console.log("\nDegraded browser smoke passed.");
