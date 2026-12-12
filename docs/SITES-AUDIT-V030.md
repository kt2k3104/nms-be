# Alpha.2: Sites, scope-based access, audit log

## Model and policy

Single organization, multiple sites. `sites` identifies a location or logical network group; `user_sites` is many-to-many (composite primary key). Both `devices` and `collectors` have non-null `site_id`; all existing rows migrate to `default-site`. A collector may serve multiple devices in one site. A composite foreign key `(collector_id,site_id)` references `(id,site_id)` in collectors; the nullable collector ID still permits legacy unassigned devices. Device IDs and collector IDs remain globally unique. Site membership of devices and collectors is immutable via API; moving historical data to a new site requires a separately designed operation. Within the same site an admin can reassign a device to another collector. For a new site, register a new collector and create devices there. Archive only empty non-default sites (no devices, collectors, user grants, including archived/disabled resources); no deletion of history. Legacy shared key is still optional and should remain disabled; auto-registered legacy devices default to `default-site`.

Admin has global access. Viewer/Operator start with zero grants (empty lists). Site scope is read from PostgreSQL for each request, not from a user-supplied header or JWT claim. RBAC determines actions; site scope determines resources. Lists filter before pagination/count, direct out-of-scope resource IDs return 404, role denial returns 403, invalid/revoked sessions 401. `site_id` filters intersect granted sites; an inaccessible site yields an empty list. Global alert rules remain visible to all authenticated roles; only admin changes them. User management and audit queries are admin-only. Scope assignments are replaced atomically, validate active site IDs and increment `auth_version` if changed, invalidating old access and refresh tokens. Grants are cleared when moving into/out of admin role. Already authorized in-flight requests may finish; this version does not promise cancellation of those requests. No Socket.IO yet; future room authorization must use the same policy and revoke sockets on membership changes.

## API additions and changes (all under /api/v1)

| Method | Endpoint | Permission | Body / filter |
|---|---|---|---|
| GET | /sites | authenticated, scoped | array |
| GET | /sites/:id | authenticated, scoped | site |
| POST | /sites | admin | `{id,name,location?,description?}` |
| PATCH | /sites/:id | admin | `{name?,location?,description?}` |
| DELETE | /sites/:id | admin | archive empty site only |
| GET | /users/:id/sites | admin | `{user_id,global_access,site_ids}` |
| PUT | /users/:id/sites | admin | `{site_ids:["default-site"]}`, empty revokes all |
| GET | /devices | authenticated, scoped | optional `site_id`, `include_archived=true` |
| GET | /collectors | authenticated, scoped | optional `site_id` |
| GET | /alerts | authenticated, scoped | optional `site_id`, existing filters/paging |
| POST | /collectors | admin | existing DTO + optional `site_id` (default `default-site`) |
| POST | /devices | admin | existing DTO + optional `site_id` (inherits collector site, explicit must match) |
| PATCH | /devices/:id/monitoring-status | operator/admin + scope | `{enabled}` |
| PATCH | /collectors/:id/polling-interval | operator/admin + scope | `{poll_seconds}` |
| POST | /alerts/:id/acknowledge | operator/admin + scope | no body |
| GET | /audit-logs | admin | `actor_id`, `action`, `resource_type`, `resource_id`, `outcome`, `from`, `to`, `limit`, `offset` |
| GET | /audit-logs/:id | admin | one audit entry |

Device/collector detail, metrics history and analytics enforce site scope. `/auth/me` response remains compatible; admin assignment endpoints are separate. Collector config/heartbeat/ingest retain exact wire format, key validation, device assignment and revision logic. Collector key is not a user JWT. Existing Frontend will show only the data returned by scoped APIs; no new Site/User/Audit pages in this patch. Use Swagger for those APIs until the final milestone.

## Audit semantics

Successful administrative mutations of site, user, scope, device, collector, alert rule and alert acknowledgement write audit rows in the SAME PostgreSQL transaction as business changes. Old/new snapshots are explicitly allowlisted; password changes and key rotations are logged as actions only (no hashes or secret values). Idempotent no-op archive/restore and repeated ack do not create new entries. Some update requests with unchanged values may be logged as successful requests. Login success/failure and current-session logout are best-effort audit writes because Redis and PostgreSQL do not share transactions. Logout-all and profile/password changes are transactional with SQL updates. Rate-limited requests, invalid refresh requests, validation/authorization denials, seed operations and routine telemetry are not stored as audit rows in this milestone. No retroactive audit for previous versions. Do not treat this as exhaustive compliance logging. Request ID generated server-side, direct peer IP (Express default), user agent, timestamp, actor ID/role; failed login actor is null. Do not trust arbitrary forwarded IP headers. Configure trusted proxies separately on cloud. Free-text fields must not contain secrets. Audit records include ordinary user profile metadata; admin access only, no edit/delete API, but database admins can still change rows. Retention and tamper-evident storage are future work.

## Acceptance and test scenarios

1. `migration:show:prod`: InitialSchema and SitesAndAudit checked. Verify nine application tables plus migration history; existing samples, collector ID, key and config versions preserved.
2. `/health` returns `0.3.0-alpha.2`, `/ready` 200. Existing collector gets config and uploads; UI admin sees original three devices.
3. `yarn test:auth:e2e` verifies original Auth/RBAC, updated to grant default-site before operator tests. `yarn test:smoke` verifies collector contract and old incident behavior. `yarn test:scope:e2e` creates two isolated logical sites and a third empty site, synthetic samples and scoped users. Checks deny-by-default, site lists/filters, direct resource reads/history/analytics, alerts list/count/filter, operator writes, wrong-role denial, collector isolation, cross-site assignment rejection, audit before/after, actor/request ID, no key/hash fields, and token revocation after scope changes.
4. Manual UI: create a Viewer via `/users`, log in before assignment (empty dashboard), assign `default-site` via PUT and sign in again. Check allowed devices, collector and alerts. Operator can acknowledge/pause within assigned site, not change device IP. Admin sees all sites. No need to alter existing live lab configuration for test.
5. Optional schema parity check in README. PostgreSQL constraints can also be inspected with `\d devices` and `\d collectors` inside psql. Test migrations on an isolated clean database (both migrations then seed) and on a copy of alpha.1 data before cloud deploy.

## Authoring verification limits

No new dependencies. Independent tests and TypeScript transpile syntax verification run with available global compiler. Registry DNS blocked; actual NestJS build, TypeORM metadata/schema parity, PostgreSQL migration and Redis-backed HTTP E2E must be verified on user WSL. Do not present unexecuted E2E as measured results. WebSocket and full UI for administration are not implemented in alpha.2. Do not deploy this alpha to cloud.
