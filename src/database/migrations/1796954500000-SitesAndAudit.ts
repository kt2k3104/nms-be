import { MigrationInterface, QueryRunner } from 'typeorm';
// The initial migration is unchanged. Existing IDs, keys, samples and alerts survive.
export class SitesAndAudit1796954500000 implements MigrationInterface {
  async up(q: QueryRunner): Promise<void> {
    await q.query(
      `CREATE TABLE sites (id varchar(80) CONSTRAINT pk_sites PRIMARY KEY, name varchar(100) NOT NULL, location varchar(200) NOT NULL DEFAULT '', description text NOT NULL DEFAULT '', archived_at timestamptz, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now())`,
    );
    await q.query(
      `INSERT INTO sites(id,name) VALUES ('default-site','Default Site')`,
    );
    await q.query(
      `ALTER TABLE collectors ADD COLUMN site_id varchar(80) NOT NULL DEFAULT 'default-site', ADD CONSTRAINT fk_collectors_site FOREIGN KEY(site_id) REFERENCES sites(id) ON DELETE RESTRICT, ADD CONSTRAINT uq_collectors_id_site UNIQUE(id,site_id)`,
    );
    await q.query(
      `ALTER TABLE devices ADD COLUMN site_id varchar(80) NOT NULL DEFAULT 'default-site', ADD CONSTRAINT fk_devices_site FOREIGN KEY(site_id) REFERENCES sites(id) ON DELETE RESTRICT`,
    );
    await q.query(
      `ALTER TABLE devices DROP CONSTRAINT fk_devices_collector, ADD CONSTRAINT fk_devices_collector_site FOREIGN KEY(collector_id,site_id) REFERENCES collectors(id,site_id) ON DELETE RESTRICT`,
    );
    await q.query(`CREATE INDEX idx_collectors_site ON collectors(site_id)`);
    await q.query(`CREATE INDEX idx_devices_site ON devices(site_id)`);
    await q.query(
      `CREATE TABLE user_sites (user_id integer NOT NULL CONSTRAINT fk_user_sites_user REFERENCES users(id) ON DELETE RESTRICT, site_id varchar(80) NOT NULL CONSTRAINT fk_user_sites_site REFERENCES sites(id) ON DELETE RESTRICT, CONSTRAINT pk_user_sites PRIMARY KEY(user_id,site_id))`,
    );
    await q.query(`CREATE INDEX idx_user_sites_site ON user_sites(site_id)`);
    // No automatic grants to existing non-admin accounts. Admin has global access.
    await q.query(
      `CREATE TABLE audit_logs (id serial CONSTRAINT pk_audit_logs PRIMARY KEY, actor_id integer, actor_role varchar(20), action varchar(60) NOT NULL, resource_type varchar(40) NOT NULL, resource_id varchar(110), old_values jsonb, new_values jsonb, ip_address varchar(80), user_agent varchar(512), request_id uuid, outcome varchar(12) NOT NULL DEFAULT 'SUCCESS', created_at timestamptz NOT NULL DEFAULT now())`,
    );
    await q.query(
      `CREATE INDEX idx_audit_created ON audit_logs(created_at,id)`,
    );
    await q.query(
      `CREATE INDEX idx_audit_actor ON audit_logs(actor_id,created_at)`,
    );
    await q.query(
      `CREATE INDEX idx_audit_resource ON audit_logs(resource_type,resource_id,created_at)`,
    );
  }
  async down(q: QueryRunner): Promise<void> {
    // Reverting discards site assignments and audit history; use only on disposable DB.
    await q.query('DROP TABLE audit_logs');
    await q.query('DROP TABLE user_sites');
    await q.query(
      'ALTER TABLE devices DROP CONSTRAINT fk_devices_collector_site, DROP COLUMN site_id, ADD CONSTRAINT fk_devices_collector FOREIGN KEY(collector_id) REFERENCES collectors(id) ON DELETE RESTRICT',
    );
    await q.query(
      'ALTER TABLE collectors DROP CONSTRAINT uq_collectors_id_site, DROP COLUMN site_id',
    );
    await q.query('DROP TABLE sites');
  }
}
