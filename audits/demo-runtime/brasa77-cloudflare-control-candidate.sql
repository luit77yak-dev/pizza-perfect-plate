-- CANDIDATE ONLY. Dedicated D1 control DB; no commercial table changes.
CREATE TABLE brasa77_demo_release_v1 (
 version_id TEXT PRIMARY KEY, release_id TEXT NOT NULL UNIQUE,
 release_json TEXT NOT NULL CHECK(length(release_json)<=4096),
 enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
 revoked_at TEXT
);
CREATE TABLE brasa77_demo_ingress_v1 (
 bucket INTEGER NOT NULL CHECK(bucket>0),
 identity TEXT NOT NULL CHECK(identity='global' OR (length(identity)=64 AND identity NOT GLOB '*[^0-9a-f]*')),
 hits INTEGER NOT NULL CHECK(hits BETWEEN 1 AND 120),
 PRIMARY KEY(bucket,identity)
);
-- Cleanup/retention and edge WAF require separate review before activation.
