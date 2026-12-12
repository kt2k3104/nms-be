# v0.3.0-alpha.1: Authentication, user management, role authorization

Base URL `/api/v1`. JSON. Login and refresh preserve the old `success/message/data` response wrapper, adding `refresh_token` and `expires_in`. User ID is numeric; all user-facing responses exclude `hash_password` and internal `auth_version`. Existing monitoring contract is unchanged. Only explicit legacy flag enables shared collector key.

| Method | Path | Body / permission |
|---|---|---|
| POST | /auth/login | {email,password}; public, rate limited |
| POST | /auth/refresh | {refresh_token}; public endpoint with verified refresh token |
| POST | /auth/logout | {refresh_token}; revoke current session |
| POST | /auth/logout-all | Bearer access token; increments DB auth_version |
| GET | /auth/me | Bearer access token |
| PATCH | /auth/profile | {full_name}; Bearer access token |
| POST | /auth/change-password | {current_password,new_password}; invalidates all sessions |
| GET | /users?search=&limit=50&offset=0 | admin; paginated |
| GET | /users/:id | admin |
| POST | /users | {username,email,full_name,password,role}; admin |
| PATCH | /users/:id | {username?,email?,full_name?}; admin |
| PATCH | /users/:id/role | {role}; admin |
| PATCH | /users/:id/status | {status}; admin |
| POST | /users/:id/reset-password | {password}; admin |
| PATCH | /devices/:id/monitoring-status | {enabled}; admin or operator |
| PATCH | /collectors/:id/polling-interval | {poll_seconds}; admin or operator |

`role`: `admin`, `operator`, `viewer`; `status`: `active`, `inactive`, `blocked`. No delete user API (preserve identity for future audit). Last active admin protected by a transaction/table lock. Case-normalized email and username, bcrypt passwords 12+ characters / <=72 UTF-8 bytes for newly set passwords. No forgot-password email, no SSO. Auth role is fetched from PostgreSQL on every protected request, not trusted from client/JWT role claims. Scope/Sites are **not** implemented in this milestone; all roles can read all current monitoring data. Admin can mutate all resources; operator can only pause/resume, set polling interval, acknowledge alerts; viewer cannot mutate operational resources. Self-service profile and password allowed for all roles. User/collector passwords and keys never returned except newly issued collector key by existing endpoint.

## Session semantics

HS256 with separate access/refresh secrets, JWT claims `sub, sid, jti, ver, type, exp`, 15-minute access, 7-day absolute refresh lifetime. Redis key `nms:auth:session:<user_id>:<sid>` stores hashes of both JTI values, TTL. Access checks signature, type, expiration, current DB user status/version, Redis current access JTI. Rotation via one Lua script compares refresh hash, replaces both identifiers and preserves TTL; old access immediately invalid; replay of an old refresh deletes the entire session (including new pair). Frontend must single-flight concurrent refresh. Lost rotation response may require login again. Logout with a signed refresh token revokes its session, even if access expired. Logout-all and role/status/password changes increment DB `auth_version`; old session records may remain in Redis until TTL but cannot authorize. No raw JWT persisted in Redis. Redis errors fail closed (503 or startup failure); no silent fallback to JWT-only.

Rate limiting is fixed 5-minute windows (10 requests per email+peer IP, 60 per peer IP; counts successful and failed login requests). IP uses actual peer, not untrusted forwarded headers. Behind Caddy this may group users until trusted-proxy configuration is verified; do not enable indiscriminate trust proxy. Redis private Docker network with password, AOF and noeviction policy. No host Redis port. Environment variables are readable by authorized Docker host administrators. No Vault or encrypted env. Session storage in browser in companion patch is a pragmatic interim choice; XSS can read it. Use HttpOnly cookie/BFF with appropriate CSRF design in future, not a claim of enterprise security certification.

## Local acceptance gate

- `yarn build`, Jest, `yarn test:pure`; `yarn install` resolves ioredis lockfile; build Docker image frozen.
- New database: run `db:setup:prod` twice; migration shown applied once, seed must preserve existing admin/rules. Verify schema check (see README). Inspect all six tables, plus TypeORM migrations metadata table. Use a separate disposable database if testing rollback; don't revert on live DB.
- `yarn test:auth:e2e` creates and disables test identities, creates/archives dummy resources, checks negative permissions and refresh replay. `yarn test:smoke` checks collector key isolation, ingestion idempotence, incident lifecycle, analytics. Synthetic HTTP samples in smoke tests are test fixtures, not evidence of network experiment.
- Test frontend with separate viewer/operator/admin accounts. Do not send tokens/passwords in chat. Force access expiration or wait 15 minutes, verify concurrent 401 causes one refresh request (Browser Network tab), check logout, re-login, role change, blocked account. Test malformed request body, expired token, and Redis unavailable. For Redis failure: stop redis locally; already authenticated protected API must fail (never return protected data), restart redis and verify recovery. Do not deploy until accepted.
- Tests leave blocked users and archived test resources; run on local disposable database only. Real network experiment uses actual Collector and simulator/Net-SNMP data.

## Next milestones (not implemented)

2. Sites + user_sites + site_id on both Device and Collector, same-site assignment constraints; deny by default, filtered lists and detail/history/analytics/alerts, negative scope tests. Audit append-only API with transaction-coupled business writes, redacted before/after, trusted proxy/request context. Add migrations rather than altering applied initial migration.
3. Authenticated Socket.IO gateway, server-owned rooms, session expiry and revocation, committed-event notifications, stale/heartbeat scanner, REST reconciliation; compatible FE client and minimal Site/User/Audit screens. Final end-to-end and Cloud workflow. No multi-tenancy, SSO, Vault, SNMPv3, full UI refactor in this milestone.
