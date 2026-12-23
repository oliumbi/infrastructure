#!/usr/bin/env node
/**
 * Browser smoke for the running local workspace stack.
 *
 * Uses the zero-dependency headless Chrome CDP driver (same approach as design
 * and study) to load every public site, Studio's login page and a static legal
 * page in a real browser, asserting rendered headings/forms and no uncaught
 * page exceptions.
 *
 * Usage: node scripts/browser-smoke.mjs
 */
import { BrowserSession, findBrowser } from "./lib/cdp.mjs";
import { SMOKE_ACCOUNT } from "./lib/smoke-account.mjs";

const browserPath = findBrowser();
if (!browserPath) {
  console.error("Browser smoke needs Chrome/Chromium/Edge. Set CHROME_PATH or install one; browser checks are not silently skipped.");
  process.exit(1);
}

const pages = [
  {
    name: "studio login",
    url: "http://localhost:8000/",
    wait: "document.readyState === 'complete' && document.querySelector('input[name=\"username\"]') && document.querySelector('input[type=\"password\"]')",
    titleIncludes: "studio.oliumbi",
  },
  {
    name: "jublawoma home",
    url: "http://localhost:8001/",
    wait: "document.readyState === 'complete' && Boolean(document.querySelector('h1'))",
    titleIncludes: "Jubla WOMA",
  },
  {
    name: "jublawoma privacy (static)",
    url: "http://localhost:8001/privacy",
    wait: "document.readyState === 'complete' && Boolean(document.querySelector('h1'))",
    h1Includes: "Datenschutz",
  },
  {
    name: "unclet home",
    url: "http://localhost:8002/",
    wait: "document.readyState === 'complete' && Boolean(document.querySelector('h1'))",
    titleIncludes: "Uncle-T",
  },
  {
    name: "zelglihof home",
    url: "http://localhost:8003/",
    wait: "document.readyState === 'complete' && Boolean(document.querySelector('h1'))",
    titleIncludes: "Zelglihof",
  },
  {
    name: "oliumbi home",
    url: "http://localhost:8004/",
    wait: "document.readyState === 'complete' && Boolean(document.querySelector('h1'))",
    titleIncludes: "oliumbi",
  },
];

const browser = await BrowserSession.start();
let failures = 0;
try {
  await browser.setViewport(1280, 900);
  for (const page of pages) {
    const errorsBefore = browser.pageErrors.length;
    try {
      await browser.navigate(page.url, page.wait);
      const info = await browser.evaluate(`({
        title: document.title,
        h1: document.querySelector('h1')?.textContent?.trim() ?? '',
        path: location.pathname,
        lang: document.documentElement.lang
      })`);
      const problems = [];
      if (page.titleIncludes && !info.title.includes(page.titleIncludes)) {
        problems.push(`title ${JSON.stringify(info.title)} lacks ${JSON.stringify(page.titleIncludes)}`);
      }
      if (page.h1Includes && !info.h1.includes(page.h1Includes)) {
        problems.push(`h1 ${JSON.stringify(info.h1)} lacks ${JSON.stringify(page.h1Includes)}`);
      }
      if (!info.h1 && page.name !== "oliumbi home") problems.push("missing h1");
      const newErrors = browser.pageErrors.slice(errorsBefore);
      if (newErrors.length) problems.push(`uncaught page errors: ${newErrors.join(" | ")}`);
      if (problems.length) {
        failures += 1;
        console.error(`FAIL ${page.name}: ${problems.join("; ")}`);
      } else {
        console.log(`ok   ${page.name} (${info.title || info.path})`);
      }
    } catch (error) {
      failures += 1;
      console.error(`FAIL ${page.name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  try {
    const loginWait =
      "document.readyState === 'complete' && document.querySelector('input[name=\"username\"]') && document.querySelector('input[type=\"password\"]') && document.querySelector('form')";
    await browser.navigate("http://localhost:8000/", loginWait);
    await browser.evaluate(`(() => {
      const set = (selector, value) => {
        const input = document.querySelector(selector);
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
        setter.call(input, value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      };
      set('input[name="username"]', "nobody");
      set('input[type="password"]', "wrong-password");
      document.querySelector("form").requestSubmit();
    })()`);
    await browser.waitFor("document.body.textContent?.includes('Anmeldung fehlgeschlagen')", {
      timeout: 10_000,
      label: "Studio invalid-login error alert",
    });
    console.log("ok   studio invalid login shows error alert");
  } catch (error) {
    failures += 1;
    console.error(`FAIL studio invalid login: ${error instanceof Error ? error.message : String(error)}`);
  }

  try {
    const loginWait =
      "document.readyState === 'complete' && document.querySelector('input[name=\"username\"]') && document.querySelector('input[type=\"password\"]') && document.querySelector('form')";
    await browser.navigate("http://localhost:8000/", loginWait);
    await browser.evaluate(`(() => {
      const set = (selector, value) => {
        const input = document.querySelector(selector);
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
        setter.call(input, value);
        input.dispatchEvent(new Event("input", { bubbles: true }));
      };
      set('input[name="username"]', ${JSON.stringify(SMOKE_ACCOUNT.name)});
      set('input[type="password"]', ${JSON.stringify(SMOKE_ACCOUNT.password)});
      document.querySelector("form").requestSubmit();
    })()`);
    await browser.waitFor(
      "!document.querySelector('input[name=\"username\"]') && Boolean(document.querySelector('button[aria-label=\"Abmelden\"]'))",
      { timeout: 10_000, label: "Studio dashboard after seeded smoke login (run seed-smoke.mjs first)" },
    );
    const cookies = await browser.send("Network.getCookies", {
      urls: ["http://localhost:8000/"],
    });
    if (!cookies.cookies.some((cookie) => cookie.name === "studio_session")) {
      throw new Error(`missing studio_session cookie after login: ${JSON.stringify(cookies.cookies.map((cookie) => cookie.name))}`);
    }
    await browser.evaluate("document.querySelector('button[aria-label=\"Abmelden\"]').click()");
    await browser.waitFor(
      "document.readyState === 'complete' && Boolean(document.querySelector('input[name=\"username\"]'))",
      { timeout: 10_000, label: "Studio login after logout" },
    );
    const afterLogout = await browser.send("Network.getCookies", {
      urls: ["http://localhost:8000/"],
    });
    if (afterLogout.cookies.some((cookie) => cookie.name === "studio_session")) {
      throw new Error("studio_session cookie survived logout");
    }
    console.log("ok   studio seeded login/logout cookie flow");
  } catch (error) {
    failures += 1;
    console.error(`FAIL studio seeded login/logout: ${error instanceof Error ? error.message : String(error)}`);
  }
} finally {
  await browser.close();
}
if (failures) {
  console.error(`\nBrowser smoke failed: ${failures} page(s).`);
  process.exit(1);
}
console.log("\nBrowser smoke passed.");
