-- DCAM Database Role Provisioning Template (Staging / Production / CI Reference)
-- Execute as a cluster/database administrator during initial environment provisioning.
-- Replace placeholder passwords via AWS Secrets Manager / secure CI secrets before running.

-- 1. Create dedicated non-superuser migration/owner role (used ONLY by prisma migrate deploy).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dcam_migrator') THEN
    CREATE ROLE dcam_migrator
      LOGIN
      PASSWORD 'REPLACE_MIGRATOR_PASSWORD'
      NOSUPERUSER
      NOCREATEDB
      NOCREATEROLE
      NOBYPASSRLS
      NOREPLICATION;
  END IF;

  -- 2. Create dedicated non-superuser runtime role (used by apps/api and background workers).
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dcam_app') THEN
    CREATE ROLE dcam_app
      LOGIN
      PASSWORD 'REPLACE_RUNTIME_APP_PASSWORD'
      NOSUPERUSER
      NOCREATEDB
      NOCREATEROLE
      NOBYPASSRLS
      NOREPLICATION;
  END IF;
END
$$;

-- 3. Restrict schema creation and establish schema ownership on the target database.
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
ALTER SCHEMA public OWNER TO dcam_migrator;
GRANT USAGE ON SCHEMA public TO dcam_app;
REVOKE CREATE ON SCHEMA public FROM dcam_app;

-- 4. Automatically grant least-privilege DML on objects created by dcam_migrator.
ALTER DEFAULT PRIVILEGES FOR ROLE dcam_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO dcam_app;
ALTER DEFAULT PRIVILEGES FOR ROLE dcam_migrator IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO dcam_app;
ALTER DEFAULT PRIVILEGES FOR ROLE dcam_migrator IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO dcam_app;

-- 5. Verification query (must report rolsuper=false, rolbypassrls=false for dcam_app).
SELECT rolname, rolsuper, rolbypassrls, rolcreaterole, rolcreatedb, rolcanlogin
FROM pg_roles
WHERE rolname IN ('dcam_migrator', 'dcam_app')
ORDER BY rolname;
