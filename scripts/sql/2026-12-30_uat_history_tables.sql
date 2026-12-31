-- UAT migration: history tables (subscription, KYC, KYC submission, profile change).
-- Generated from the files in migrations/. Runs as one transaction: all or nothing.
-- Also records the three names in "SequelizeMeta" so migrate:run skips them.

BEGIN;

-- 20261229100000_add_subscription_and_kyc_history.js
CREATE TABLE kyc_history (
    id          SERIAL PRIMARY KEY,
    company_id  UUID NOT NULL,
    status      TEXT NOT NULL,
    reason      TEXT,
    changed_by  UUID,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX kyc_history_company_idx ON kyc_history (company_id, id);
CREATE TABLE subscription_history (
    id                    SERIAL PRIMARY KEY,
    user_subscription_id  INTEGER NOT NULL,
    status                TEXT NOT NULL,
    plan_id               INTEGER NOT NULL,
    changed_by            UUID,
    reason                TEXT,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX subscription_history_subscription_idx ON subscription_history (user_subscription_id, id);
INSERT INTO kyc_history (company_id, status, reason)
SELECT id, kyc_status::text, 'Status when history started'
  FROM company
 WHERE is_kyc_uploaded IS TRUE AND is_deleted IS NOT TRUE;
INSERT INTO subscription_history (user_subscription_id, status, plan_id, reason)
SELECT id, status::text, plan_id, 'Status when history started'
  FROM user_subscription
 WHERE is_deleted IS NOT TRUE;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261229100000_add_subscription_and_kyc_history.js');

-- 20261229110000_add_kyc_submission_history.js
CREATE TABLE kyc_submission_history (
    id               SERIAL PRIMARY KEY,
    submission_id    UUID NOT NULL,
    company_id       UUID,
    user_id          UUID NOT NULL,
    role_id          INTEGER,
    document_type    TEXT NOT NULL,
    front_s3_key     TEXT,
    front_file_name  TEXT,
    back_s3_key      TEXT,
    back_file_name   TEXT,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX kyc_submission_history_company_idx ON kyc_submission_history (company_id, id);
WITH documents AS (
    SELECT k.*
      FROM kyc_info k
      JOIN company c ON c.id = k.company_id
     WHERE k.is_deleted IS NOT TRUE AND k.front_s3_key IS NOT NULL
       AND c.is_kyc_uploaded IS TRUE AND c.is_deleted IS NOT TRUE
), submissions AS (
    SELECT user_id, company_id, role_id, gen_random_uuid() AS submission_id
      FROM documents
     GROUP BY user_id, company_id, role_id
)
INSERT INTO kyc_submission_history
    (submission_id, company_id, user_id, role_id, document_type,
     front_s3_key, front_file_name, back_s3_key, back_file_name, created_at)
SELECT s.submission_id, d.company_id, d.user_id, d.role_id, d.document_type,
       d.front_s3_key, d.front_file_name, d.back_s3_key, d.back_file_name,
       coalesce(d.updated_at, d.created_at)
  FROM documents d
  JOIN submissions s
    ON s.user_id = d.user_id AND s.company_id = d.company_id
   AND s.role_id IS NOT DISTINCT FROM d.role_id;
INSERT INTO "SequelizeMeta" (name) VALUES ('20261229110000_add_kyc_submission_history.js');

-- 20261229120000_add_profile_change_history.js
CREATE TABLE profile_change_history (
    id          SERIAL PRIMARY KEY,
    user_id     UUID NOT NULL,
    company_id  UUID,
    role_id     INTEGER,
    changes     JSONB NOT NULL,
    created_by  UUID NOT NULL,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX profile_change_history_user_idx ON profile_change_history (user_id, company_id, role_id, id);
INSERT INTO "SequelizeMeta" (name) VALUES ('20261229120000_add_profile_change_history.js');

COMMIT;
