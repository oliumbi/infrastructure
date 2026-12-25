/* ==========================================================================
   design.oliumbi â€” zero-dependency headless Chrome driver (CDP)
   Starts a local static server for the repository root, launches the system
   Chrome/Edge in headless mode and talks to it over the DevTools protocol
   using Node's built-in WebSocket. No Playwright/Puppeteer dependency.
   ========================================================================== */

import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, rmSync, statSync, createReadStream } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import http from "node:http";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".md": "text/markdown; charset=utf-8",
  ".png": "image/png",
};

export function findBrowser() {
  const candidates = [
    process.env.CHROME_PATH,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ].filter(Boolean);
  return candidates.find((candidate) => existsSync(candidate)) || null;
}

export async function startStaticServer(root) {
  const server = http.createServer((req, res) => {
    let urlPath;
    try {
      urlPath = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
    } catch (error) {
      res.writeHead(400, { "content-type": "text/plain" });
      res.end("Bad request");
      return;
    }
    let file = path.join(root, urlPath);
    if (existsSync(file) && statSync(file).isDirectory()) file = path.join(file, "index.html");
    const resolvedRoot = path.resolve(root);
    if (!path.resolve(file).startsWith(resolvedRoot) || !existsSync(file)) {
      res.writeHead(404, { "content-type": "text/plain" });
      res.end("Not found");
      return;
    }
    res.writeHead(200, { "content-type": MIME[path.extname(file)] || "text/plain; charset=utf-8" });
    createReadStream(file).pipe(res);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  return {
    url: `http://127.0.0.1:${port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

export class BrowserSession {
  constructor() {
    this.ws = null;
    this.nextId = 0;
    this.pending = new Map();
    this.pageErrors = [];
    this.consoleErrors = [];
    this.network = [];
    this.requests = new Map();
    this.chrome = null;
    this.userDir = null;
    this.debugPort = 0;
  }

  static async start() {
    const browserPath = findBrowser();
    if (!browserPath) {
      throw new Error(
        "No Chrome/Chromium/Edge found for the end-to-end suite. Install one or set CHROME_PATH. " +
          "Do not treat browser checks as passed without a browser."
      );
    }
    const session = new BrowserSession();
    await session.launch(browserPath);
    return session;
  }

  async launch(browserPath) {
    this.userDir = mkdtempSync(path.join(tmpdir(), "oliumbi-workspace-cdp-"));
    this.debugPort = 9500 + Math.floor(Math.random() * 400);
    this.chrome = spawn(
      browserPath,
      [
        "--headless=new",
        "--disable-gpu",
        "--no-first-run",
        "--no-default-browser-check",
        "--disable-extensions",
        "--disable-background-networking",
        "--window-size=1280,900",
        `--remote-debugging-port=${this.debugPort}`,
        `--user-data-dir=${this.userDir}`,
        "about:blank",
      ],
      { stdio: "ignore" }
    );
    let target = null;
    for (let attempt = 0; attempt < 120 && !target; attempt += 1) {
      try {
        const response = await fetch(`http://127.0.0.1:${this.debugPort}/json`);
        const list = await response.json();
        target = list.find((item) => item.type === "page");
      } catch (error) {
        /* browser still starting */
      }
      if (!target) await new Promise((resolve) => setTimeout(resolve, 100));
    }
    if (!target) throw new Error("Could not connect to headless Chrome DevTools endpoint");
    this.ws = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      this.ws.onopen = resolve;
      this.ws.onerror = reject;
    });
    this.ws.onmessage = (event) => {
      const message = JSON.parse(event.data);
      if (message.id && this.pending.has(message.id)) {
        const { resolve, reject } = this.pending.get(message.id);
        this.pending.delete(message.id);
        if (message.error) reject(new Error(JSON.stringify(message.error)));
        else resolve(message.result);
        return;
      }
      if (message.method === "Runtime.exceptionThrown") {
        const details = message.params.exceptionDetails;
        this.pageErrors.push(details.exception?.description || details.text || "Uncaught exception");
      } else if (message.method === "Runtime.consoleAPICalled" && message.params.type === "error") {
        this.consoleErrors.push(message.params.args.map((arg) => arg.value ?? arg.description ?? "").join(" "));
      } else if (message.method === "Network.requestWillBeSent") {
        const { requestId, request } = message.params;
        this.requests.set(requestId, { url: request.url, method: request.method });
      } else if (message.method === "Network.responseReceived") {
        const { requestId, response, type } = message.params;
        const request = this.requests.get(requestId);
        this.requests.delete(requestId);
        this.network.push({
          url: response.url,
          status: response.status,
          method: request?.method ?? "GET",
          type,
        });
      } else if (message.method === "Network.loadingFailed") {
        this.requests.delete(message.params.requestId);
      }
    };
    await this.send("Page.enable");
    await this.send("Runtime.enable");
    await this.send("Log.enable");
    await this.send("Network.enable");
  }

  send(method, params = {}) {
    const id = ++this.nextId;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }

  async evaluate(expression, { awaitPromise = false } = {}) {
    const result = await this.send("Runtime.evaluate", {
      expression,
      awaitPromise,
      returnByValue: true,
      userGesture: true,
    });
    if (result.exceptionDetails) {
      const description = result.exceptionDetails.exception?.description || result.exceptionDetails.text;
      throw new Error(`Page evaluation failed: ${description}`);
    }
    return result.result.value;
  }

  async call(fn, ...args) {
    const serialized = args.map((arg) => JSON.stringify(arg)).join(", ");
    return this.evaluate(`(${fn.toString()})(${serialized})`, { awaitPromise: fn.constructor.name === "AsyncFunction" });
  }

  async sleep(ms) {
    await new Promise((resolve) => setTimeout(resolve, ms));
  }

  async waitFor(expression, { timeout = 8000, interval = 35, label = expression } = {}) {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      try {
        const value = await this.evaluate(`Boolean(${expression})`);
        if (value) return true;
      } catch (error) {
        /* navigation in progress */
      }
      await this.sleep(interval);
    }
    throw new Error(`Timed out waiting for: ${label}`);
  }

  async waitForNetwork(predicate, { since = 0, timeout = 15000, label = "network response" } = {}) {
    const started = Date.now();
    while (Date.now() - started < timeout) {
      const found = this.network.slice(since).find(predicate);
      if (found) return found;
      await this.sleep(50);
    }
    throw new Error(`Timed out waiting for: ${label}`);
  }

  async navigate(url, waitExpression = "document.readyState === 'complete'") {
    await this.send("Page.navigate", { url });
    await this.waitFor(waitExpression, { label: url });
  }

  async reload(waitExpression = "document.readyState === 'complete'") {
    await this.send("Page.reload");
    await this.waitFor(waitExpression, { label: "reload" });
  }

  async setViewport(width, height = 900) {
    await this.send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await this.sleep(120);
  }

  async click(selector) {
    const ok = await this.call((sel) => {
      const el = document.querySelector(sel);
      if (!el) return false;
      el.click();
      return true;
    }, selector);
    if (!ok) throw new Error(`click: element not found: ${selector}`);
  }

  async pressKey(key, code, windowsVirtualKeyCode) {
    await this.send("Input.dispatchKeyEvent", { type: "keyDown", key, code, windowsVirtualKeyCode });
    await this.send("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode });
  }

  async close() {
    try {
      if (this.ws) this.ws.close();
    } catch (error) {
      /* already closed */
    }
    try {
      if (this.chrome) this.chrome.kill();
    } catch (error) {
      /* already gone */
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
    try {
      if (this.userDir) rmSync(this.userDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 120 });
    } catch (error) {
      /* temp profile may still be locked for a moment on Windows */
    }
  }
}
