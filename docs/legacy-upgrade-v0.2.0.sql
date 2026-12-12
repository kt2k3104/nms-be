-- Run against an existing v0.1 database, BEFORE starting v0.2.
-- Non-destructive additive migration. Existing device IDs and metric samples preserved.
-- Back up first. Stop backend/auto-updater while applying. ON_ERROR_STOP recommended.
BEGIN;
CREATE TABLE IF NOT EXISTS collectors (
  id varchar(80) PRIMARY KEY,
  name varchar(100) NOT NULL,
  key_hash varchar(64) NOT NULL,
  enabled boolean NOT NULL DEFAULT true,
  poll_seconds integer NOT NULL DEFAULT 15,
  version varchar(40),
  last_seen_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE devices ALTER COLUMN last_seen_at DROP NOT NULL;
ALTER TABLE devices ADD COLUMN IF NOT EXISTS collector_id varchar(80);
ALTER TABLE devices ADD COLUMN IF NOT EXISTS profile varchar(32) NOT NULL DEFAULT 'auto';
ALTER TABLE devices ADD COLUMN IF NOT EXISTS snmp_port integer NOT NULL DEFAULT 161;
ALTER TABLE devices ADD COLUMN IF NOT EXISTS credential_ref varchar(80) NOT NULL DEFAULT 'lab-public';
ALTER TABLE devices ADD COLUMN IF NOT EXISTS enabled boolean NOT NULL DEFAULT true;
ALTER TABLE devices ADD COLUMN IF NOT EXISTS config_version integer NOT NULL DEFAULT 0;
ALTER TABLE devices ADD COLUMN IF NOT EXISTS archived_at timestamptz;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_devices_collector' AND conrelid='devices'::regclass) THEN
    ALTER TABLE devices ADD CONSTRAINT fk_devices_collector FOREIGN KEY (collector_id) REFERENCES collectors(id) ON DELETE RESTRICT;
  END IF;
END; $$;
CREATE INDEX IF NOT EXISTS idx_devices_collector ON devices(collector_id);
CREATE TABLE IF NOT EXISTS alerts (
  id serial PRIMARY KEY,
  device_id varchar(80) NOT NULL CONSTRAINT fk_alerts_device REFERENCES devices(id) ON DELETE RESTRICT,
  code varchar(110) NOT NULL,
  severity varchar(12) NOT NULL,
  opened_at timestamptz NOT NULL,
  last_observed_at timestamptz NOT NULL,
  occurrences integer NOT NULL DEFAULT 1,
  acknowledged_at timestamptz,
  acknowledged_by integer,
  resolved_at timestamptz,
  resolution_reason varchar(40)
);
CREATE INDEX IF NOT EXISTS idx_alerts_device_opened ON alerts(device_id, opened_at);
CREATE UNIQUE INDEX IF NOT EXISTS uq_alerts_open ON alerts(device_id, code) WHERE resolved_at IS NULL;
CREATE TABLE IF NOT EXISTS alert_rules (
  code varchar(32) PRIMARY KEY,
  threshold double precision NOT NULL,
  enabled boolean NOT NULL DEFAULT true
);
COMMIT;
