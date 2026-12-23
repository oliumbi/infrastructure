-- Provision the platform runtime role after migrations create schemas/tables.
-- The migrator (POSTGRES_MIGRATOR_USER, superuser locally) owns schemas/tables;
-- the runtime role gets DML + studio membership (view/RLS compatibility) but
-- never DDL or ownership. Legacy site roles/RLS are retired in schema cleanup.
\set ON_ERROR_STOP on

SELECT format('CREATE ROLE %I LOGIN PASSWORD %L', :'runtime_user', :'runtime_password')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = :'runtime_user')
\gexec

ALTER ROLE :"runtime_user" LOGIN PASSWORD :'runtime_password';

GRANT USAGE ON SCHEMA
    queue, identity, messaging, assets, studio, analytics, jublawoma, unclet, zelglihof, oliumbi
TO :"runtime_user";

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA
    queue, identity, messaging, assets, studio, analytics, jublawoma, unclet, zelglihof, oliumbi
TO :"runtime_user";

GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA
    queue, identity, messaging, assets, studio, analytics, jublawoma, unclet, zelglihof, oliumbi
TO :"runtime_user";

-- studio.notification_recipient and the legacy RLS policies evaluate studio
-- membership; runtime authorization stays application-enforced.
GRANT studio TO :"runtime_user";
