# Network Monitoring System Backend — v0.3.0-alpha.1

**Milestone 1/3 — database infrastructure, identity, sessions, RBAC. Local acceptance candidate; not the final v0.3.0.** Based on the previously tested v0.2.0 archive. Existing managed Collector v0.3.0 REST contract stays unchanged. This milestone does NOT implement Sites, scope-based authorization, audit logs, Socket.IO or stale-state background jobs yet. All three user roles can read all resources in this milestone. Do not represent those pending features as implemented in the report.

## First run on WSL (local only)

1. Commit/retain the working v0.2.0 branch. Create a new branch, e.g. `feat/backend-v030`. Copy the archive contents into the repository, preserving `.git` and `.env`; remove the obsolete `sql/upgrade-v0.2.0.sql` (historical copy under docs). Do not run `deploy.sh` or push this alpha to production. The old `yarn.lock` is deliberately retained as the starting point. **Run `yarn install` once (not frozen)** to resolve the new pinned `ioredis@5.4.2` dependency, then commit the updated lockfile. Registry DNS unavailable in authoring environment; no invented lock entries. Subsequent builds use `--frozen-lockfile`.
2. Add to existing `.env` (keep existing PostgreSQL/admin values; generate distinct random secrets with `openssl rand -hex 32`, never share them):
   ```dotenv
   REFRESH_JWT_SECRET_KEY=<new random secret>
   REDIS_PASSWORD=<new random secret>
   COLLECTOR_LEGACY_ENABLED=false
   ```
   Keep `TOKEN_JWT_SECRET_KEY` at least 32 characters and different from refresh secret; preferably rotate at cutover. Redis password >=24 chars. Remove `DB_SYNC` (unused). `COLLECTOR_KEY` shared legacy key is optional and ignored unless explicitly enabled. CORS remains exact-origin allowlist.
3. Stop existing Collector (using its managed compose files) and old Backend. **Do not `down -v`.** Local Compose now uses `nms_db_v030` and `nms_redis_v030` volumes, preserving the old `nms_db` volume. If the new volumes already exist, they are not automatically reset.
   ```bash
   yarn install
   yarn build
   yarn test --runInBand
   yarn test:pure
   docker network inspect nms-cloud >/dev/null 2>&1 || docker network create nms-cloud
   docker compose stop backend
   docker compose up -d --wait postgres redis
   docker compose build backend
   docker compose run --rm --no-deps backend yarn db:setup:prod
   docker compose run --rm --no-deps backend yarn migration:show:prod
   docker compose up -d --wait backend
   curl -fsS http://localhost:9000/api/v1/health
   curl -fsS http://localhost:9000/api/v1/ready
   ```
   `db:setup:prod` runs migration then seed. Migration CLI runs in compiled JavaScript with production dependencies. Startup rejects pending migration or missing active administrator. If any step fails, stop and inspect logs before continuing. Expected health version `0.3.0-alpha.1`. `/ready` checks database and Redis, unlike liveness `/health`.
4. Run actual API acceptance tests against disposable local database (not Cloud). They create test users/devices/collectors and leave blocked/archived history. No secret response values printed. Run **once**; repeated attempts within five minutes may hit the login rate limit.
   ```bash
   yarn test:auth:e2e
   yarn test:smoke
   ```
5. Re-register `collector-01` through Swagger at `http://localhost:9000/api/docs`; create your three devices anew (same IDs: router-01, router-02, linux-01). Use `collector_id: collector-01`, `credential_ref: lab-public`, `source: simulator` for routers and the source you actually use for Linux (see original devices config), `profile: cisco-ios` for routers and `linux` for Linux. Hosts 172.30.250.11/.12/.13. Copy new collector key into `.env.managed.local` only. Restart Collector with its existing managed Compose commands. Test config, heartbeat, metrics, and alert lifecycle. The old Collector key no longer works because this is a fresh DB.
6. Apply matching Frontend alpha patch; run its local tests and `yarn dev`. Keep Frontend and Backend production versions unchanged until all milestones are accepted.

## Database workflow

`src/database/database.config.ts` is shared by Nest and CLI. `entities` list explicitly includes six entities; add new entities to it when adding features. `synchronize:false` and `migrationsRun:false`. `src/database/migrations/1796954400000-InitialSchema.ts` is the one initial schema migration for this new history. `up` creates all six tables, indexes, FKs and enums. `down` is destructive by nature; do not use it on a populated DB casually. `seeds/seed.ts` creates one active admin if none exists, and inserts default rules without overwriting changed thresholds. No automatic data reset script; this was an intentional safety decision. For a clean first run, the new volume is enough. If intentionally rebuilding the local DB again, stop services and explicitly identify/remove only the new local PostgreSQL and Redis volumes; rotate JWT secrets. Never delete old volumes or cloud DB volumes blindly. `docs/legacy-upgrade-v0.2.0.sql` is archival, not part of the new workflow.

Development CLI without exposing database ports:

```bash
# Edit entity and register it in database.config.ts before generate.
LOCAL_UID=$(id -u) LOCAL_GID=$(id -g) docker compose -f compose.yaml -f compose.migration.yaml run --rm --no-deps --build backend yarn migration:generate src/database/migrations/AddFeature
# Review SQL before run. Build regular runtime image with the new migration included.
docker compose stop backend
docker compose build backend
docker compose run --rm --no-deps backend yarn migration:run:prod
docker compose up -d --wait backend
```

The migration override uses the Dockerfile builder stage (with ts-node), same DB environment/network, binds only the migrations directory, and has a separate image tag. `migration:create`, `migration:generate`, `migration:run`, `migration:revert`, `migration:show`, `seed`, `db:setup` also work directly with TypeScript on a host that has database connectivity and correctly configured `POSTGRES_HOST`/`POSTGRES_PORT`. To check migration/entity parity before continuing, run the generate command above with `src/database/migrations/SchemaCheck --check` instead of `AddFeature`. If it reports a diff, inspect and reconcile before generating future migrations. Actual PostgreSQL schema parity has not been verified in authoring environment.

## Security and API notes

See `docs/AUTH-V030.md` for contracts, RBAC, test checklist, and limitations. `docs/API.md` is the v0.2 reference for monitoring/collector endpoints; Auth/RBAC changes are superseded by new doc. `docs/UPGRADE.md` is historical v0.2 instructions and must not be used for v0.3. Source uses Node 22/Nest 10 and keeps previously locked dependencies except new Redis client. Do not run cloud auto-updater for this candidate; Cloud needs Redis service and explicit migration+seed workflow in later release. Collector authentication is independent from JWT.

## Verification performed

Pure tests (12/12) and companion FE tests (14/14) passed using available global TypeScript. Syntax/transpile and Compose YAML parsing passed. The TypeORM migration test uses a mock QueryRunner; Redis rotation test checks script structure, not a live Redis. Full Nest build/typecheck, Docker, PostgreSQL, Redis, migration parity and REST E2E remain required locally. No production-readiness claims. Source does not include actual secrets or node_modules.
