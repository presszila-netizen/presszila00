// All tables use a case-sensitive collation for identities, request keys and file keys.
const options=' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_bin';
const books=(name:string)=>`CREATE TABLE IF NOT EXISTS ${name} (
  scope VARCHAR(350) NOT NULL, revision INT NOT NULL, request_id VARCHAR(80) NOT NULL,
  fingerprint CHAR(64) NOT NULL, payload LONGTEXT NOT NULL, recorded_at VARCHAR(32) NOT NULL,
  PRIMARY KEY (scope,revision), UNIQUE KEY (scope,request_id)
)`;
export const schema=[
  books('company_book_operations'), books('test_book_operations'),
  `CREATE TABLE IF NOT EXISTS team_members (
    tenant VARCHAR(100) NOT NULL, email VARCHAR(254) NOT NULL, identity VARCHAR(256), name VARCHAR(254) NOT NULL,
    role VARCHAR(16) NOT NULL, state VARCHAR(16) NOT NULL, invited_at BIGINT NOT NULL, invite_until BIGINT,
    updated_at BIGINT NOT NULL, owner_slot INT, username VARCHAR(40), password_hash VARCHAR(160),
    credential_version VARCHAR(64), invite_digest CHAR(64), role_label VARCHAR(50), company_access TINYINT NOT NULL DEFAULT 0,
    PRIMARY KEY (tenant,email), UNIQUE KEY (tenant,identity), UNIQUE KEY (tenant,owner_slot),
    UNIQUE KEY (tenant,username), UNIQUE KEY (tenant,invite_digest)
  )`,
  `CREATE TABLE IF NOT EXISTS team_visits (
    visit_key CHAR(64) PRIMARY KEY, tenant VARCHAR(100) NOT NULL, identity VARCHAR(256) NOT NULL,
    name VARCHAR(254) NOT NULL, email VARCHAR(254) NOT NULL, started BIGINT NOT NULL,
    last_seen BIGINT NOT NULL, expires BIGINT NOT NULL, ended BIGINT, end_reason VARCHAR(32),
    active_seconds BIGINT NOT NULL, auth_version VARCHAR(64), INDEX (tenant,started,visit_key), INDEX (tenant,identity,started)
  )`,
  `CREATE TABLE IF NOT EXISTS login_limits (bucket CHAR(64) PRIMARY KEY, count INT NOT NULL, expires BIGINT NOT NULL, INDEX(expires))`,
  `CREATE TABLE IF NOT EXISTS team_password_rules (tenant VARCHAR(100) NOT NULL, revision INT NOT NULL,
    enabled TINYINT NOT NULL, changed_by VARCHAR(256) NOT NULL, changed_at BIGINT NOT NULL, PRIMARY KEY(tenant,revision))`,
  `CREATE TABLE IF NOT EXISTS private_files (object_key VARCHAR(400) PRIMARY KEY, contents MEDIUMBLOB NOT NULL)`
].map(statement=>statement+options);
