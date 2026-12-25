-- Public local/test fixture only: the disposable Studio smoke admin.
-- Never run this against a deployed production database. The bcrypt hash and
-- password are deliberately public test fixtures (scripts/lib/smoke-account.mjs).
INSERT INTO identity.account (name, email, password_hash, enabled, created_at, updated_at)
VALUES ('smoke-admin', 'smoke-admin@example.invalid', '$2a$12$YqmfAXvZGZPOxOV3fkt96OLrLaUrmRJmc8.SMdiWODHiRFFWYlMyS', true, now(), now())
ON CONFLICT (name) DO UPDATE
SET email = EXCLUDED.email,
    password_hash = EXCLUDED.password_hash,
    enabled = true,
    updated_at = now();

INSERT INTO identity.account_permission (account_id, permission, created_at, updated_at)
SELECT id, 'studio.admin', now(), now()
FROM identity.account
WHERE name = 'smoke-admin'
ON CONFLICT (account_id, permission) DO NOTHING;
