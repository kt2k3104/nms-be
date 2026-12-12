import { MigrationInterface, QueryRunner } from 'typeorm';
export class InitialSchema1796954400000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(
      `CREATE TYPE users_role_enum AS ENUM ('admin','operator','viewer')`,
    );
    await q.query(
      `CREATE TYPE users_status_enum AS ENUM ('active','inactive','blocked')`,
    );
    await q.query(
      `CREATE TABLE users (id serial CONSTRAINT pk_users PRIMARY KEY, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz DEFAULT now(), full_name varchar(100) NOT NULL, username varchar(50) NOT NULL CONSTRAINT uq_users_username UNIQUE, email varchar(100) NOT NULL CONSTRAINT uq_users_email UNIQUE, hash_password varchar(255) NOT NULL, auth_version integer NOT NULL DEFAULT 0, role users_role_enum NOT NULL, status users_status_enum NOT NULL)`,
    );
    await q.query(
      `CREATE TABLE collectors (id varchar(80) CONSTRAINT pk_collectors PRIMARY KEY, name varchar(100) NOT NULL, key_hash varchar(64) NOT NULL, enabled boolean NOT NULL DEFAULT true, poll_seconds integer NOT NULL DEFAULT 15, version varchar(40), last_seen_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now())`,
    );
    await q.query(
      `CREATE TABLE devices (id varchar(80) CONSTRAINT pk_devices PRIMARY KEY, name varchar(100) NOT NULL, host varchar(253) NOT NULL, source varchar(30) NOT NULL DEFAULT 'simulator', last_seen_at timestamptz, collector_id varchar(80) CONSTRAINT fk_devices_collector REFERENCES collectors(id) ON DELETE RESTRICT, profile varchar(32) NOT NULL DEFAULT 'auto', snmp_port integer NOT NULL DEFAULT 161, credential_ref varchar(80) NOT NULL DEFAULT 'lab-public', enabled boolean NOT NULL DEFAULT true, config_version integer NOT NULL DEFAULT 0, archived_at timestamptz)`,
    );
    await q.query(
      `CREATE INDEX idx_devices_collector ON devices(collector_id)`,
    );
    await q.query(
      `CREATE TABLE metric_samples (id serial CONSTRAINT pk_metric_samples PRIMARY KEY, device_id varchar(80) NOT NULL, sample_id uuid NOT NULL, observed_at timestamptz NOT NULL, received_at timestamptz NOT NULL DEFAULT now(), data jsonb NOT NULL, alerts jsonb NOT NULL)`,
    );
    await q.query(
      `CREATE INDEX idx_metrics_device_observed ON metric_samples(device_id, observed_at)`,
    );
    await q.query(
      `CREATE UNIQUE INDEX uq_metrics_device_sample ON metric_samples(device_id, sample_id)`,
    );
    await q.query(
      `CREATE TABLE alerts (id serial CONSTRAINT pk_alerts PRIMARY KEY, device_id varchar(80) NOT NULL CONSTRAINT fk_alerts_device REFERENCES devices(id) ON DELETE RESTRICT, code varchar(110) NOT NULL, severity varchar(12) NOT NULL, opened_at timestamptz NOT NULL, last_observed_at timestamptz NOT NULL, occurrences integer NOT NULL DEFAULT 1, acknowledged_at timestamptz, acknowledged_by integer, resolved_at timestamptz, resolution_reason varchar(40))`,
    );
    await q.query(
      `CREATE INDEX idx_alerts_device_opened ON alerts(device_id, opened_at)`,
    );
    await q.query(
      `CREATE UNIQUE INDEX uq_alerts_open ON alerts(device_id, code) WHERE "resolved_at" IS NULL`,
    );
    await q.query(
      `CREATE TABLE alert_rules (code varchar(32) CONSTRAINT pk_alert_rules PRIMARY KEY, threshold double precision NOT NULL, enabled boolean NOT NULL DEFAULT true)`,
    );
  }
  async down(q: QueryRunner): Promise<void> {
    for (const table of [
      'alert_rules',
      'alerts',
      'metric_samples',
      'devices',
      'collectors',
      'users',
    ])
      await q.query(`DROP TABLE ${table}`);
    await q.query('DROP TYPE users_status_enum');
    await q.query('DROP TYPE users_role_enum');
  }
}
