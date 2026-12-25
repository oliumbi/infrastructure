#!/usr/bin/env node
/**
 * Browser smoke for the running local workspace stack.
 *
 * Uses the zero-dependency headless Chrome CDP driver (scripts/lib/cdp.mjs) to
 * exercise the real browser paths:
 * - every public site, Studio login and static/legal pages render without
 *   uncaught errors;
 * - Studio invalid login shows the error alert; seeded smoke-admin login,
 *   session cookie, asset upload through the UI, logout and cleared cookie;
 * - public newsletter signup -> Mailpit confirmation -> confirm page -> welcome
 *   mail (live SMTP/worker delivery), public contact and Uncle-T inquiry forms
 *   persist and deliver through Mailpit;
 * - a cross-origin browser fetch to a TanStack server function and to Studio's
 *   login route is rejected with 403 (CSRF/same-origin protection).
 *
 * Usage: node scripts/browser-smoke.mjs
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BrowserSession, findBrowser } from "./lib/cdp.mjs";
import { SMOKE_ACCOUNT } from "./lib/smoke-account.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const workspace = path.resolve(root, "..");
const MAILPIT = process.env.MAILPIT_URL ?? "http://localhost:8025";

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

const loginWait =
	"document.readyState === 'complete' && document.querySelector('input[name=\"username\"]') && document.querySelector('input[type=\"password\"]') && document.querySelector('form')";

async function setLoginCredentials(browser, username, password) {
	await browser.call(
		({ username, password }) => {
			const set = (selector, value) => {
				const input = document.querySelector(selector);
				const setter = Object.getOwnPropertyDescriptor(
					HTMLInputElement.prototype,
					"value",
				).set;
				setter.call(input, value);
				input.dispatchEvent(new Event("input", { bubbles: true }));
				input.dispatchEvent(new Event("change", { bubbles: true }));
			};
			set('input[name="username"]', username);
			set('input[type="password"]', password);
			document.querySelector("form").requestSubmit();
		},
		{ username, password },
	);
}

async function submitNamedForm(browser, markerName, values) {
	await browser.call(
		({ markerName, values }) => {
			const marker = document.querySelector(`[name="${markerName}"]`);
			if (!marker) throw new Error(`form field ${markerName} not found`);
			const form = marker.closest("form");
			if (!form) throw new Error(`form containing ${markerName} not found`);
			for (const [name, value] of Object.entries(values)) {
				const field = form.querySelector(`[name="${name}"]`);
				if (!field) throw new Error(`form field ${name} not found`);
				const proto =
					field instanceof HTMLTextAreaElement
						? HTMLTextAreaElement.prototype
						: field instanceof HTMLSelectElement
							? HTMLSelectElement.prototype
							: HTMLInputElement.prototype;
				const setter = Object.getOwnPropertyDescriptor(proto, "value")?.set;
				if (setter) setter.call(field, String(value));
				else field.value = String(value);
				field.dispatchEvent(new Event("input", { bubbles: true }));
				field.dispatchEvent(new Event("change", { bubbles: true }));
			}
			form.requestSubmit();
		},
		{ markerName, values },
	);
}

async function clickText(browser, text, { scope = "document" } = {}) {
	const clicked = await browser.call(
		({ text, scope }) => {
			const root = eval(scope);
			const candidates = [
				...root.querySelectorAll("button, [role='button'], a"),
			].filter((element) => element.textContent?.trim().includes(text));
			if (candidates.length === 0) return false;
			candidates[0].click();
			return true;
		},
		{ text, scope },
	);
	if (!clicked) throw new Error(`clickText: no control containing ${JSON.stringify(text)}`);
}

async function uploadImageInOpenDialog(browser, { imageBase64, alt, fileName }) {
	await browser.call(
		({ imageBase64, alt, fileName }) => {
			const dialog = document.querySelector('[role="dialog"]');
			const input = dialog.querySelector('input[type="file"]');
			const bytes = Uint8Array.from(atob(imageBase64), (character) => character.charCodeAt(0));
			const file = new File([bytes], fileName, { type: "image/png" });
			const transfer = new DataTransfer();
			transfer.items.add(file);
			input.files = transfer.files;
			input.dispatchEvent(new Event("change", { bubbles: true }));
			const field = dialog.querySelector('textarea[name="alt"], input[name="alt"]');
			if (!field) throw new Error("alt field not found");
			const proto =
				field instanceof HTMLTextAreaElement
					? HTMLTextAreaElement.prototype
					: HTMLInputElement.prototype;
			Object.getOwnPropertyDescriptor(proto, "value").set.call(field, alt);
			field.dispatchEvent(new Event("input", { bubbles: true }));
			field.dispatchEvent(new Event("change", { bubbles: true }));
		},
		{ imageBase64, alt, fileName },
	);
	await browser.waitFor(
		`document.querySelector('[role="dialog"]')?.textContent?.includes(${JSON.stringify(fileName)})`,
		{ timeout: 8_000, label: "upload file preview" },
	);
	await clickText(browser, "Bild hochladen", { scope: "document.querySelector('[role=\"dialog\"]')" });
	await browser.waitFor("!document.querySelector('[role=\"dialog\"]')", {
		timeout: 30_000,
		label: "image upload dialog close",
	});
}

async function platformSmokeToken() {
	const response = await fetch("http://localhost:8080/api/v1/auth/sessions", {
		method: "POST",
		headers: { "Content-Type": "application/json" },
		body: JSON.stringify({ name: SMOKE_ACCOUNT.name, password: SMOKE_ACCOUNT.password }),
	});
	if (!response.ok) throw new Error(`smoke API login failed: ${response.status}`);
	const body = await response.json();
	if (!body.token) throw new Error("smoke API login returned no token");
	return body.token;
}

const mailCache = new Map();
async function mailpitList() {
	const response = await fetch(`${MAILPIT}/api/v1/messages?limit=100`, {
		signal: AbortSignal.timeout(5_000),
	});
	if (!response.ok) throw new Error(`mailpit list returned ${response.status}`);
	const body = await response.json();
	return body.messages ?? [];
}

async function mailpitDetail(id) {
	if (!mailCache.has(id)) {
		const response = await fetch(
			`${MAILPIT}/api/v1/message/${encodeURIComponent(id)}`,
			{ signal: AbortSignal.timeout(5_000) },
		);
		if (!response.ok) throw new Error(`mailpit message ${id} returned ${response.status}`);
		mailCache.set(id, await response.json());
	}
	return mailCache.get(id);
}

function addressList(value) {
	if (!value) return [];
	if (Array.isArray(value)) return value.map((entry) => (typeof entry === "string" ? entry : `${entry.Address ?? entry.address ?? ""}`));
	return [String(value)];
}

function mailText(message) {
	return `${message.Subject ?? ""}\n${message.Text ?? ""}\n${message.HTML ?? ""}`;
}

async function waitForMail(predicate, { timeout = 30_000, label = "mailpit message" } = {}) {
	const started = Date.now();
	let lastError = "";
	while (Date.now() - started < timeout) {
		try {
			const messages = await mailpitList();
			for (const summary of messages) {
				const detail = await mailpitDetail(summary.ID ?? summary.id);
				const merged = { ...summary, ...detail };
				if (predicate(merged)) return merged;
			}
		} catch (error) {
			lastError = error instanceof Error ? error.message : String(error);
		}
		await new Promise((resolve) => setTimeout(resolve, 500));
	}
	throw new Error(`Timed out waiting for ${label}${lastError ? ` (${lastError})` : ""}`);
}

const browser = await BrowserSession.start();
const marker = `smoke-${Date.now()}`;
const newsletterEmail = `${marker}-newsletter@example.test`;
const inquiryEmail = `${marker}-inquiry@example.test`;
let failures = 0;
let serverFnPostUrl = null;

async function test(name, fn) {
	try {
		await fn();
		console.log(`ok   ${name}`);
	} catch (error) {
		failures += 1;
		console.error(`FAIL ${name}: ${error instanceof Error ? error.message : String(error)}`);
	}
}

try {
	await browser.setViewport(1280, 900);
	for (const page of pages) {
		const errorsBefore = browser.pageErrors.length;
		await test(page.name, async () => {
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
			if (problems.length) throw new Error(problems.join("; "));
		});
	}

	await test("studio invalid login shows error alert", async () => {
		await browser.navigate("http://localhost:8000/", loginWait);
		await setLoginCredentials(browser, "nobody", "wrong-password");
		await browser.waitFor("document.body.textContent?.includes('Anmeldung fehlgeschlagen')", {
			timeout: 10_000,
			label: "Studio invalid-login error alert",
		});
	});

	await test("public newsletter signup delivers confirmation through Mailpit", async () => {
		await browser.navigate(
			"http://localhost:8003/",
			"document.readyState === 'complete' && Boolean(document.querySelector('input[name=\"email\"]'))",
		);
		const networkStart = browser.network.length;
		await submitNamedForm(browser, "email", { email: newsletterEmail });
		await browser.waitFor(
			"document.body.textContent?.includes('Bitte bestätige deine Anmeldung über den Link in deiner E-Mail.')",
			{ timeout: 15_000, label: "newsletter signup receipt" },
		);
		const confirmation = await waitForMail(
			(message) =>
				addressList(message.To).some((address) => address.includes(newsletterEmail)) &&
				String(message.Subject ?? "").includes("Newsletter bestätigen"),
			{ label: "newsletter confirmation email" },
		);
		const link = mailText(confirmation).match(
			/https?:\/\/[^\s"'<>]+\/newsletter\/confirm\/[A-Za-z0-9_-]+/,
		)?.[0];
		if (!link) throw new Error("confirmation email did not contain a confirm link");

		await browser.navigate(
			link,
			"document.readyState === 'complete' && Boolean(document.body.textContent)",
		);
		await clickText(browser, "Newsletter bestätigen");
		await browser.waitFor(
			"document.body.textContent?.includes('Deine Anmeldung ist bestätigt')",
			{ timeout: 15_000, label: "newsletter confirmation success" },
		);
		await waitForMail(
			(message) =>
				addressList(message.To).some((address) => address.includes(newsletterEmail)) &&
				String(message.Subject ?? "").includes("Willkommen beim Zelglihof"),
			{ label: "newsletter welcome email" },
		);

		const post = await browser.waitForNetwork(
			(entry) =>
				entry.method === "POST" &&
				entry.url.startsWith("http://localhost:8003/_serverFn/") &&
				entry.status >= 200 &&
				entry.status < 300,
			{
				since: networkStart,
				timeout: 15_000,
				label: "newsletter server function response",
			},
		);
		serverFnPostUrl = post.url;
	});

	await test("public contact form queues and delivers notification mail", async () => {
		await browser.navigate(
			"http://localhost:8003/contact",
			"document.readyState === 'complete' && Boolean(document.querySelector('form input[name=\"phone\"]'))",
		);
		const contactMarker = `${marker}-contact`;
		await submitNamedForm(browser, "message", {
			name: "Smoke Browser",
			email: newsletterEmail,
			phone: "+41 79 000 00 00",
			message: `Browser smoke contact ${contactMarker}`,
		});
		await browser.waitFor("document.body.textContent?.includes('Referenz:')", {
			timeout: 15_000,
			label: "contact form receipt",
		});
		await waitForMail(
			(message) =>
				String(message.Subject ?? "").includes("Neue Hofanfrage") &&
				mailText(message).includes(contactMarker),
			{ label: "contact notification email" },
		);
	});

	await test("public Uncle-T inquiry form queues and delivers confirmation mail", async () => {
		await browser.navigate(
			"http://localhost:8002/inquiry",
			"document.readyState === 'complete' && Boolean(document.querySelector('form input[name=\"guests\"]'))",
		);
		const inquiryMarker = `${marker}-inquiry`;
		await submitNamedForm(browser, "guests", {
			name: "Smoke Browser",
			email: inquiryEmail,
			phone: "+41 79 111 11 11",
			guests: "12",
			note: `Browser smoke inquiry ${inquiryMarker}`,
		});
		await browser.waitFor("document.body.textContent?.includes('Deine Referenz:')", {
			timeout: 15_000,
			label: "inquiry form receipt",
		});
		await waitForMail(
			(message) =>
				addressList(message.To).some((address) => address.includes(inquiryEmail)) &&
				String(message.Subject ?? "").includes("Deine Anfrage bei Uncle-T") &&
				mailText(message).includes("Referenz:"),
			{ label: "inquiry confirmation email" },
		);
	});

	await test("studio seeded login, browser image upload and logout cookie flow", async () => {
		await browser.navigate("http://localhost:8000/", loginWait);
		await setLoginCredentials(browser, SMOKE_ACCOUNT.name, SMOKE_ACCOUNT.password);
		await browser.waitFor(
			"!document.querySelector('input[name=\"username\"]') && Boolean(document.querySelector('button[aria-label=\"Abmelden\"]'))",
			{ timeout: 10_000, label: "Studio dashboard after seeded smoke login (run seed-smoke.mjs first)" },
		);
		const cookies = await browser.send("Network.getCookies", { urls: ["http://localhost:8000/"] });
		if (!cookies.cookies.some((cookie) => cookie.name === "studio_session")) {
			throw new Error(`missing studio_session cookie after login: ${JSON.stringify(cookies.cookies.map((cookie) => cookie.name))}`);
		}

		await browser.navigate(
			"http://localhost:8000/?site=zelglihof&area=site&section=images",
			"document.readyState === 'complete' && Array.from(document.querySelectorAll('button')).some((button) => button.textContent?.trim() === 'Bild hochladen')",
		);
		const uploadNetworkStart = browser.network.length;
		await clickText(browser, "Bild hochladen");
		await browser.waitFor("Boolean(document.querySelector('[role=\"dialog\"] input[type=\"file\"]'))", {
			timeout: 8_000,
			label: "image upload dialog",
		});
		const imagePath = path.join(workspace, "web", "sites", "jublawoma", "public", "images", "logos", "logo.png");
		const imageBase64 = readFileSync(imagePath).toString("base64");
		const alt = `Smoke upload ${marker}`;
		await uploadImageInOpenDialog(browser, {
			imageBase64,
			alt,
			fileName: "smoke-upload.png",
		});
		await browser.waitFor(
			`Array.from(document.querySelectorAll('input[name^="alt-"], textarea[name^="alt-"]')).some((field) => field.value === ${JSON.stringify(alt)})`,
			{ timeout: 10_000, label: "uploaded image card with alt text" },
		);
		await browser.waitForNetwork(
			(entry) =>
				entry.method === "GET" &&
				entry.url.startsWith("http://localhost:8000/api/assets/") &&
				entry.status === 200,
			{
				since: uploadNetworkStart,
				timeout: 15_000,
				label: "uploaded image asset response",
			},
		);

		// Uploading from an existing content entry must persist the image to that
		// entry immediately, without a separate Save click.
		const apiToken = await platformSmokeToken();
		const apiHeaders = {
			"Content-Type": "application/json",
			Authorization: `Bearer ${apiToken}`,
		};
		const today = new Date().toISOString().slice(0, 10);
		const end = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);
		const createdResponse = await fetch("http://localhost:8080/api/v1/studio/jublawoma/events", {
			method: "POST",
			headers: apiHeaders,
			body: JSON.stringify({
				name: `Smoke entry ${marker}`,
				description: null,
				location: "Smoke test",
				imageId: null,
				startsOn: today,
				endsOn: end,
			}),
		});
		if (createdResponse.status !== 201) {
			throw new Error(`could not create smoke content entry: ${createdResponse.status}`);
		}
		const createdEvent = await createdResponse.json();
		let persistedEvent = null;
		try {
			await browser.navigate(
				`http://localhost:8000/?site=jublawoma&area=site&section=jublawoma.event&mode=detail&record=${createdEvent.id}`,
				"document.readyState === 'complete' && Array.from(document.querySelectorAll('button')).some((button) => button.textContent?.includes('Neues Bild hochladen'))",
			);
			await clickText(browser, "Neues Bild hochladen");
			await browser.waitFor("Boolean(document.querySelector('[role=\"dialog\"] input[type=\"file\"]'))", {
				timeout: 8_000,
				label: "content entry image upload dialog",
			});
			await uploadImageInOpenDialog(browser, {
				imageBase64,
				alt: `Smoke entry upload ${marker}`,
				fileName: "smoke-entry.png",
			});
			for (let attempt = 0; attempt < 30 && !persistedEvent?.imageId; attempt += 1) {
				const response = await fetch(
					`http://localhost:8080/api/v1/studio/jublawoma/events/${createdEvent.id}`,
					{ headers: { Authorization: `Bearer ${apiToken}` } },
				);
				if (response.ok) {
					const event = await response.json();
					if (event.imageId) persistedEvent = event;
				}
				if (!persistedEvent?.imageId) await browser.sleep(100);
			}
			if (!persistedEvent?.imageId) {
				throw new Error("uploaded image was not attached to the content entry without clicking Save");
			}
		} finally {
			await fetch(
				`http://localhost:8080/api/v1/studio/jublawoma/events/${createdEvent.id}`,
				{ method: "DELETE", headers: { Authorization: `Bearer ${apiToken}` } },
			);
			if (persistedEvent?.imageId) {
				await fetch(
					`http://localhost:8080/api/v1/studio/assets/images/${persistedEvent.imageId}?site=jublawoma`,
					{ method: "DELETE", headers: { Authorization: `Bearer ${apiToken}` } },
				);
			}
		}

		await browser.evaluate("document.querySelector('button[aria-label=\"Abmelden\"]').click()");
		await browser.waitFor(
			"document.readyState === 'complete' && Boolean(document.querySelector('input[name=\"username\"]'))",
			{ timeout: 10_000, label: "Studio login after logout" },
		);
		const afterLogout = await browser.send("Network.getCookies", { urls: ["http://localhost:8000/"] });
		if (afterLogout.cookies.some((cookie) => cookie.name === "studio_session")) {
			throw new Error("studio_session cookie survived logout");
		}
	});

	await test("cross-origin browser fetch to server function is rejected (403)", async () => {
		if (!serverFnPostUrl) throw new Error("no captured server-function POST URL from public form");
		await browser.navigate(
			"http://127.0.0.1:8003/",
			"document.readyState === 'complete' && Boolean(document.querySelector('h1'))",
		);
		const networkStart = browser.network.length;
		await browser.call(
			async ({ url }) => {
				await fetch(url, {
					method: "POST",
					mode: "no-cors",
					headers: { "Content-Type": "text/plain" },
					body: "{}",
				}).catch(() => null);
			},
			{ url: serverFnPostUrl },
		);
		await browser.waitForNetwork(
			(entry) =>
				entry.method === "POST" &&
				entry.url === serverFnPostUrl &&
				entry.status === 403,
			{ since: networkStart, label: "cross-origin server function 403" },
		);
	});

	await test("cross-origin browser fetch to Studio login route is rejected (403)", async () => {
		await browser.navigate(
			"http://127.0.0.1:8000/",
			"document.readyState === 'complete' && Boolean(document.querySelector('input[name=\"username\"]'))",
		);
		const networkStart = browser.network.length;
		await browser.call(async () => {
			await fetch("http://localhost:8000/api/session/login", {
				method: "POST",
				mode: "no-cors",
				headers: { "Content-Type": "text/plain" },
				body: JSON.stringify({ username: "nobody", password: "wrong-password" }),
			}).catch(() => null);
		});
		await browser.waitForNetwork(
			(entry) =>
				entry.method === "POST" &&
				entry.url === "http://localhost:8000/api/session/login" &&
				entry.status === 403,
			{ since: networkStart, label: "cross-origin Studio login 403" },
		);
	});
} finally {
	await browser.close();
}
if (failures) {
	console.error(`\nBrowser smoke failed: ${failures} check(s).`);
	process.exit(1);
}
console.log("\nBrowser smoke passed.");
