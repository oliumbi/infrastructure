#!/usr/bin/env node
/**
 * Workspace verification entry point.
 *
 * Full mode (default): workspace-check + compose build/boot + HTTP smoke +
 * browser smoke + platform test suite against a disposable PostgreSQL 18
 * container (integration tests run, nothing skipped). The compose stack is
 * stopped and its volumes removed afterwards.
 *
 * Fast mode (--fast): no Docker/Postgres/browser: workspace-check --skip-docker,
 * platform unit suite (integration skipped explicitly by Maven output), and
 * web check/test when present. Use full mode before cutover/shared changes.
 *
 * Usage: node scripts/verify.mjs [--fast] [--keep-stack] [--no-build]
 */
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const workspace = path.resolve(root, "..");
const args = new Set(process.argv.slice(2));
const fast = args.has("--fast");
const keepStack = args.has("--keep-stack");
const noBuild = args.has("--no-build");

function quoteWindowsArg(value) {
	return /[\s"]/.test(value) ? `"${value.replaceAll('"', '\\"')}"` : value;
}

function run(command, commandArgs, { cwd = root, env = process.env } = {}) {
	console.log(`\n$ ${command} ${commandArgs.join(" ")}`);
	let executable = command;
	let args = commandArgs;
	if (
		process.platform === "win32" &&
		(command.endsWith(".cmd") || command === "pnpm")
	) {
		executable = "cmd.exe";
		args = [
			"/d",
			"/s",
			"/c",
			[command, ...commandArgs].map(quoteWindowsArg).join(" "),
		];
	}
	const result = spawnSync(executable, args, {
		cwd,
		env,
		stdio: "inherit",
	});
	if (result.error) throw result.error;
	if (result.status !== 0) {
		throw new Error(`${command} exited with ${result.status}`);
	}
}

function output(command, commandArgs, options = {}) {
	return spawnSync(command, commandArgs, {
		cwd: root,
		encoding: "utf8",
		...options,
	});
}

function requireSibling(name) {
	const dir = path.join(workspace, name);
	if (!existsSync(dir)) throw new Error(`missing sibling repo ../${name}; run node scripts/bootstrap.mjs --clone`);
	return dir;
}

function envFile() {
	const local = path.join(root, ".env.local");
	if (existsSync(local)) return local;
	const example = path.join(root, ".env.local.example");
	if (!existsSync(example)) throw new Error("missing .env.local.example");
	return example;
}

function compose(argsList, env) {
	run(
		"docker",
		["compose", "-f", path.join(root, "compose.local.yaml"), "--env-file", envFile(), ...argsList],
		{ cwd: root, env },
	);
}

function platformMaven(env, mavenArgs) {
	const platform = requireSibling("platform");
	const wrapper = path.join(platform, process.platform === "win32" ? "mvnw.cmd" : "mvnw");
	run(wrapper, mavenArgs, { cwd: platform, env });
}

function webChecks() {
	const web = path.join(workspace, "web");
	if (!existsSync(web)) return;
	const schemaPath = path.join(web, "packages", "platform-client", "src", "schema.d.ts");
	const before = readFileSync(schemaPath);
	run("pnpm", ["generate"], { cwd: web });
	const after = readFileSync(schemaPath);
	if (!before.equals(after)) {
		throw new Error(
			"generated web schema.d.ts changed during pnpm generate; commit the regenerated client",
		);
	}
	run("pnpm", ["check"], { cwd: web });
	run("pnpm", ["test"], { cwd: web });
}

function openapiChecks() {
	run(process.execPath, [path.join(root, "scripts", "openapi-compat.mjs")]);
	run(process.execPath, [
		"--test",
		path.join(root, "scripts", "openapi-compat.test.mjs"),
		path.join(root, "scripts", "release.test.mjs"),
	]);
}

function tokenChecks() {
	const webScript = path.join(workspace, "web", "scripts", "check-design-tokens.mjs");
	if (existsSync(webScript)) run(process.execPath, [webScript], { cwd: workspace });
	for (const [name, script] of [
		["study", path.join(workspace, "study", "scripts", "check-tokens.mjs")],
		["cv", path.join(workspace, "cv", "scripts", "check-tokens.mjs")],
	]) {
		if (existsSync(script)) run(process.execPath, [script], { cwd: path.join(workspace, name) });
	}
}

async function waitForPostgres(containerId) {
	for (let attempt = 0; attempt < 120; attempt += 1) {
		const ready = output("docker", ["exec", containerId, "pg_isready", "-U", "postgres", "-d", "platform_test"]);
		if (ready.status === 0) return;
		await new Promise((resolve) => setTimeout(resolve, 500));
	}
	throw new Error("disposable PostgreSQL did not become ready");
}

let pgContainer = null;
let stackStarted = false;
const composeEnv = { ...process.env };

try {
	if (fast) {
		console.log("Workspace verify (fast: no Docker/Postgres/browser)");
		run(process.execPath, [path.join(root, "scripts", "workspace-check.mjs"), "--skip-docker"]);
		const cleanEnv = { ...process.env };
		delete cleanEnv.PLATFORM_TEST_JDBC_URL;
		delete cleanEnv.PLATFORM_TEST_DATABASE_USER;
		delete cleanEnv.PLATFORM_TEST_DATABASE_PASSWORD;
		platformMaven(cleanEnv, ["-B", "-ntp", "test"]);
		openapiChecks();
		webChecks();
		tokenChecks();
		console.log("\nWorkspace verify (fast) passed; integration/browser checks require full mode.");
	} else {
		if (!existsSync(path.join(root, ".env.local"))) {
			copyFileSync(path.join(root, ".env.local.example"), path.join(root, ".env.local"));
			console.log("created .env.local from .env.local.example");
		}
		run(process.execPath, [path.join(root, "scripts", "workspace-check.mjs")]);

		stackStarted = true;
		compose(noBuild ? ["up", "-d"] : ["up", "-d", "--build"], composeEnv);
		run(process.execPath, [path.join(root, "scripts", "smoke.mjs"), "--timeout-ms=120000"]);
		run(process.execPath, [path.join(root, "scripts", "seed-smoke.mjs")]);
		run(process.execPath, [path.join(root, "scripts", "browser-smoke.mjs")]);
		compose(["stop", "platform"], composeEnv);
		run(process.execPath, [path.join(root, "scripts", "degraded-smoke.mjs")]);
		if (keepStack) {
			compose(["start", "platform"], composeEnv);
			run(process.execPath, [path.join(root, "scripts", "smoke.mjs"), "--timeout-ms=60000"]);
		}
		webChecks();
		tokenChecks();

		const name = `oliumbi-verify-pg-${Date.now()}`;
		const started = output(
			"docker",
			[
				"run",
				"--rm",
				"-d",
				"--name",
				name,
				"-e",
				"POSTGRES_USER=postgres",
				"-e",
				"POSTGRES_PASSWORD=postgres",
				"-e",
				"POSTGRES_DB=platform_test",
				"-p",
				"127.0.0.1::5432",
				"postgres:18-alpine",
			],
			{ stdio: ["ignore", "pipe", "inherit"] },
		);
		if (started.status !== 0) throw new Error("failed to start disposable PostgreSQL");
		pgContainer = started.stdout.trim();
		await waitForPostgres(pgContainer);
		const portLine = output("docker", ["port", pgContainer, "5432/tcp"], { stdio: ["ignore", "pipe", "inherit"] });
		const hostPort = portLine.stdout.trim().split(":").pop();
		if (portLine.status !== 0 || !hostPort) throw new Error("could not determine disposable PostgreSQL port");
		platformMaven(
			{
				...process.env,
				PLATFORM_TEST_JDBC_URL: `jdbc:postgresql://127.0.0.1:${hostPort}/platform_test`,
				PLATFORM_TEST_DATABASE_USER: "postgres",
				PLATFORM_TEST_DATABASE_PASSWORD: "postgres",
			},
			["-B", "-ntp", "test"],
		);
		output("docker", ["rm", "-f", pgContainer], { stdio: "ignore" });
		pgContainer = null;
		console.log("\nWorkspace verify passed (full).");
	}
} finally {
	if (pgContainer) output("docker", ["rm", "-f", pgContainer], { stdio: "ignore" });
	if (stackStarted && !keepStack) {
		const down = output("docker", [
			"compose",
			"-f",
			path.join(root, "compose.local.yaml"),
			"--env-file",
			envFile(),
			"down",
			"-v",
		]);
		if (down.status !== 0) console.error("warning: docker compose down -v failed");
	}
}
