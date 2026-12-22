# Infrastructure operations

## Local stack

```sh
cp .env.local.example .env.local
docker compose -f compose.local.yaml --env-file .env.local up -d --build
```

Endpoints:

- Platform API/health/docs: <http://localhost:8080>, `/actuator/health`,
  `/docs`
- Studio: <http://localhost:8000>
- Jublawoma: <http://localhost:8001>
- Uncle-T: <http://localhost:8002>
- Zelglihof: <http://localhost:8003>
- Oliumbi: <http://localhost:8004>
- Mailpit UI: <http://localhost:8025>

## Checks

```powershell
docker compose -f compose.local.yaml --env-file .env.local config
```

## Production (pending extraction)

Production remains deployed from `apps` (`2026.12.21.3`) until the split
checkpoint. Future extraction will pin `vMAJOR.MINOR.PATCH` images, separate
migration/backup/monitoring roles and keep rollback manifests.
