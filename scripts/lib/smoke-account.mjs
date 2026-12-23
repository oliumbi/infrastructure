/**
 * Local-compose-only Studio smoke account. `seed-smoke.mjs` upserts this
 * account into the disposable local stack database before browser smoke; the
 * password/hash are deliberately public test fixtures and must never be used
 * in a deployed environment.
 */
export const SMOKE_ACCOUNT = {
	name: "smoke-admin",
	email: "smoke-admin@example.invalid",
	password: "studio-smoke-local-2026",
	// BCrypt(12) hash of password, compatible with platform's BCryptPasswordEncoder.
	passwordHash: "$2a$12$YqmfAXvZGZPOxOV3fkt96OLrLaUrmRJmc8.SMdiWODHiRFFWYlMyS",
	permission: "studio.admin",
};
