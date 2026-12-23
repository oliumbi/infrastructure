#!/usr/bin/env node
/**
 * Upsert the disposable Studio smoke admin in the running local compose stack.
 * Used by verify.mjs before browser-smoke.mjs and runnable directly while the
 * local stack is up. Never points at a deployed environment.
 *
 * Usage: node scripts/seed-smoke.mjs
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SMOKE_ACCOUNT } from "./lib/smoke-account.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const composeFile = path.join(root, "compose.local.yaml");
const localEnv = path.join(root, ".env.local");
const envFile = existsSync(localEnv)
	? localEnv
	: path.join(root, ".env.local.example");

const sqlString = (value) => `'${value.replaceAll("'", "''")}'`;
const sql = `
INSERT INTO identity.account (name, email, password_hash, enabled, created_at, updated_at)
VALUES (${sqlString(SMOKE_ACCOUNT.name)}, ${sqlString(SMOKE_ACCOUNT.email)}, ${sqlString(SMOKE_ACCOUNT.passwordHash)}, true, now(), now())
ON CONFLICT (name) DO UPDATE
SET email = EXCLUDED.email,
    password_hash = EXCLUDED.password_hash,
    enabled = true,
    updated_at = now();

INSERT INTO identity.account_permission (account_id, permission, created_at, updated_at)
SELECT id, ${sqlString(SMOKE_ACCOUNT.permission)}, now(), now()
FROM identity.account
WHERE name = ${sqlString(SMOKE_ACCOUNT.name)}
ON CONFLICT (account_id, permission) DO NOTHING;
`;

const result = spawnSync(
	"docker",
	[
		"compose",
		"-f",
		composeFile,
		"--env-file",
		envFile,
		"exec",
		"-T",
		"postgres",
		"sh",
		"-c",
		'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -q',
	],
	{ cwd: root, encoding: "utf8", input: sql },
);
if (result.error) {
	console.error(`seed-smoke: ${result.error.message}`);
	process.exit(1);
}
if (result.status !== 0) {
	console.error(`seed-smoke failed (exit ${result.status}): ${(result.stderr || result.stdout || "").trim()}`);
	process.exit(1);
}
console.log(`smoke account seeded in local stack: ${SMOKE_ACCOUNT.name}`);
