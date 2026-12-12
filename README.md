## v0.3.0 — realtime source patch

See [docs/REALTIME-V030.md](docs/REALTIME-V030.md) for installation, acceptance and limitations.

# Network Monitoring System Backend — v0.3.0-alpha.2

Milestone 2/3 — Site Management, scope-based access, audit log. Local acceptance candidate, not the final v0.3.0. Applies on top of tested alpha.1. No new packages or Compose changes; retain your actual updated yarn.lock. Collector v0.3.0 contract and credentials remain unchanged. Frontend alpha.1 continues to work through scoped REST APIs; new administration screens and WebSocket are milestone 3.

## Upgrade from alpha.1 (do not reset database)

Stop the managed Collector (optional for a consistent test), then in Backend repo:

```bash
yarn install --frozen-lockfile
yarn build
yarn test --runInBand
yarn test:pure
docker compose stop backend
docker compose up -d --wait postgres redis
docker compose build backend
docker compose run --rm --no-deps backend yarn migration:show:prod
docker compose run --rm --no-deps backend yarn migration:run:prod
docker compose run --rm --no-deps backend yarn migration:show:prod
docker compose up -d --wait backend
curl -fsS http://localhost:9000/api/v1/health
curl -fsS http://localhost:9000/api/v1/ready
```

Use the same volume `nms_db_v030`. Do NOT delete volumes, re-run InitialSchema manually or rotate the existing collector key. The new migration backfills `default-site` for existing collectors and devices. No grants are automatically assigned to Viewer/Operator; admin has global access. New empty DB only: `docker compose run --rm --no-deps backend yarn db:setup:prod` before starting. For backup use `docker compose exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB"' > ../nms-before-alpha2.sql` before migration. Verify the file is non-empty and command succeeds. Do not proceed on failed migration.

## Acceptance (local test database only)

```bash
yarn test:auth:e2e
yarn test:smoke
yarn test:scope:e2e
```

These scripts create synthetic test users, sites, collectors, devices and samples. They leave blocked/archived data and audit logs; run only locally, not production. Avoid repeated runs within the login rate-limit window. Restore Collector with the existing managed Compose command and confirm the same three lab devices upload. See `docs/SITES-AUDIT-V030.md` for API, policy, limitations and acceptance. The alpha.1 README is archived at `docs/README-alpha.1.md`; old reset instructions do not apply to alpha.2. Keep `docs/AUTH-V030.md` for Auth contracts and `docs/API.md` for legacy monitoring contract. New scope requirements supersede those old docs.

## Migration workflow

The original `1796954400000-InitialSchema.ts` remains unchanged. `1796954500000-SitesAndAudit.ts` adds three tables, site columns and constraints. Continue with versioned migrations; never edit already applied migrations. `synchronize:false`, `migrationsRun:false`. To verify schema/entity parity on real PostgreSQL (not run in authoring environment):

```bash
LOCAL_UID=$(id -u) LOCAL_GID=$(id -g) docker compose -f compose.yaml -f compose.migration.yaml run --rm --no-deps --build backend yarn migration:generate src/database/migrations/SchemaCheck --check
```

If TypeORM reports schema differences, inspect the SQL/metadata and reconcile before creating future migrations. Do not apply generated destructive SQL blindly. Cloud auto-updater is not ready for this alpha; do not run deploy.sh.
