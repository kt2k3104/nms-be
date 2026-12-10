# API contract v0.2.0

Base path `/api/v1`. Swagger `/api/docs`. User requests `Authorization: Bearer <JWT>`. Writes below require admin role; authenticated read APIs retain old response shapes. Collector requests use `x-collector-key`, plus `x-collector-id` in managed mode. Keys are not interchangeable with JWT. Do not expose them in frontend.

| Method | Path | Response / description |
|---|---|---|
| POST | /auth/login | Unchanged `{success,message,data:{access_token,user}}` |
| GET | /auth/me | Unchanged |
| GET | /health | `{status:'ok',version:'0.2.0'}` |
| GET | /devices | Array, includes `status`, `latest`, `active_alerts`; `?include_archived=true` optional |
| GET | /devices/:id | Device including latest status |
| POST | /devices | Create managed device (201) |
| PATCH | /devices/:id | Partial update / adopt legacy device |
| DELETE | /devices/:id | Archive (200), preserve metrics |
| POST | /devices/:id/restore | Restore archived device paused (200) |
| GET | /devices/:id/metrics | Array sorted ASC, last `limit` samples (1–500, default 60); optional `from`, `to` |
| GET | /devices/:id/analytics | Aggregated summary & series, see below |
| GET | /collectors | Array of collectors, no key/hash |
| POST | /collectors | Create `{id,name,poll_seconds?}`, returns collector plus one-time `key` (201) |
| GET | /collectors/:id | Collector and online status |
| PATCH | /collectors/:id | `name`, `poll_seconds`, `enabled` |
| POST | /collectors/:id/rotate-key | Returns `{id,key}` (200), immediately revokes old key |
| GET | /collectors/config | Managed Collector only; configuration response |
| POST | /collectors/heartbeat | Managed only; `{version?}` → `{success:true}` |
| POST | /metrics/ingest | Legacy/managed Collector, HTTP 200 `{success:true}` |
| GET | /alerts | `{items,total,limit,offset}`, `device_id`, `status=open\|acknowledged\|resolved\|all` |
| POST | /alerts/:id/acknowledge | Acknowledge active incident (200); admin only |
| GET | /alert-rules | Global thresholds with code, metric, threshold, unit, enabled, max |
| PATCH | /alert-rules/:code | `{threshold?,enabled?}`; admin only |

## Device model and migration

Existing `id,name,host,source,last_seen_at` remain. New `collector_id` nullable for legacy, `profile` (auto/generic-snmp/cisco-ios/linux), `snmp_port` default 161, `credential_ref` default lab-public, `enabled`, `config_version` (0 legacy; >=1 managed), `archived_at`. Device ID immutable (max 80, letters/digits/_/-), names max 100, host IPv4/DNS format, source one of simulator/virtual/real. Device IP not globally unique. Create requires id/name/host/source/profile/collector_id; new device no sample yet, last_seen_at null. PATCH changes monitoring fields increment revision, clear latest and close prior live incidents as `configuration_changed` or `device_disabled` (not evidence of recovery). Archive prevents re-ingest/recreation for same ID; restore does not immediately enable.

## Managed Collector contract

GET `/collectors/config`, headers `x-collector-id: collector-01`, `x-collector-key: <one-time-key>`:

```json
{
  "collector_id": "collector-01",
  "poll_seconds": 15,
  "devices": [
    {"id":"router-01","name":"Cisco Router 01","host":"172.30.250.11","source":"simulator","profile":"cisco-ios","port":161,"credential_ref":"lab-public","config_version":1}
  ]
}
```

Empty devices array valid. `credential_ref` resolves locally; actual community never sent from Backend. Backend records last_seen_at on config, heartbeat or accepted new managed sample. Collector status ONLINE if contact within max(75s, 3*poll_seconds), otherwise OFFLINE; disabled overrides status. Lost contact may be network issue, not necessarily collector crashed. Config GET/heartbeat authenticate via ID+key; wrong/revoked/disabled key → 401. Ingest for wrong device/archived/disabled → 403. Stale config_version or host/source mismatch → 409. Original DTO fields unchanged, except optional `config_version` required for managed writes. The old common key only authorizes unassigned device ingest if legacy enabled. It still permits auto-registration, so switch it off after migrating all collectors.

## Metrics and status

`metric_samples` schema and data preserved; managed samples include `config_version` in existing JSONB. The latest sample for managed devices is selected only from current revision; history/analytics include all revisions. Historical samples are stored in full. Unique `(device_id,sample_id)` deduplicates retries. Delayed samples do not update live incidents or latest metadata when older than current sample. Observed clock must not exceed server time by >60s. Per-device write serialization prevents duplicate active incidents. The device `last_seen_at` is the server receipt time for latest accepted observation, not proof of reachability.

Status `DISABLED` for paused/archive, `UNKNOWN` if no data / stale data / disabled collector, `ONLINE` if SNMP succeeds and ICMP not explicitly failed, `DEGRADED` if one protocol succeeds and other fails, `UNREACHABLE` if both fail. Stale timeout = max(STALE_SECONDS (75 default), 3*collector poll_seconds). `active_alerts` in the existing device API is **conditions in latest sample**, or STALE_DATA; not a list of all persistent open incidents. Query `/alerts` for incident lifecycle. No stale incident job. No retroactive generation of incidents for old metrics.

## Analytics

`GET /devices/:id/analytics?from=2026-12-10T04:00:00Z&to=2026-12-10T05:00:00Z&bucket=5m`. UTC ISO timestamps, from inclusive, to exclusive. Default last 1h, bucket 5m; allowed 1m/5m/15m/1h/1d, range ≤31 days and ≤1500 buckets. Returns device_id/from/to/bucket, availability_method, throughput_method, `summary` and `series`. Each summary/series contains `sample_count`, `online`, `degraded`, `unreachable`, `unknown`, `sample_availability_pct`, `metrics`. Metrics keys cpu_pct, memory_pct, latency_ms, packet_loss, sum_interface_in_bps, sum_interface_out_bps; each `{count,avg,min,max}`. No observations → null avg/min/max; no known observations → null availability. Series contains only nonempty buckets, `bucket_start` UTC aligned to epoch. UI can insert missing buckets as null, not zero.

Availability = (online + degraded) / (online + degraded + unreachable) × 100; missing observations excluded, not real uptime/SLA. Throughput sums available interface rates per sample, may double-count traffic across logical/physical layers, not exact enterprise network aggregate. Stats weight samples equally, not time-weighted. History endpoint can also filter from/to; still limited to newest 500 samples per call.

## Alert lifecycle

Codes HIGH_CPU (>80%), HIGH_MEMORY (>85%), HIGH_LATENCY (>100ms), PACKET_LOSS (>10%) configurable globally; DEVICE_UNREACHABLE, SNMP_UNAVAILABLE, ICMP_UNAVAILABLE, INTERFACE_DOWN:index fixed. `severity` critical for unreachable, warning otherwise. Trigger on a fresh observed sample, increment occurrences for consecutive qualifying samples without duplicate incidents, record opened_at/last_observed_at. `ACKNOWLEDGED` means operator has seen incident, not recovery. Resolve only when relevant metric/protocol/interface actually recovers, or rule disabled / device paused / configuration changed / archived. Missing metric doesn't resolve. Threshold changes evaluated on next fresh sample; no historical recalculation. Recovery uses observed_at; administrative closures use server timestamp. No email notification or hysteresis/debounce yet.
