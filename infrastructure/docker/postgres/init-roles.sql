-- DCAM Local Development Database & Role Initialization Script
-- Creates an isolated test database (`dcam_test`) and separates migration/owner privileges
-- from the least-privilege runtime role (`dcam_app`, NOSUPERUSER, NOBYPASSRLS).
-- Local template passwords are for isolated local Docker containers ONLY.

CREATE DATABASE dcam_test;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dcam_migrator') THEN
    CREATE ROLE dcam_migrator LOGIN PASSWORD 'local_migrator_only_change_me' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dcam_app') THEN
    CREATE ROLE dcam_app LOGIN PASSWORD 'local_app_only_change_me' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END
$$;

GRANT CONNECT ON DATABASE dcam_dev TO dcam_migrator, dcam_app;
GRANT CONNECT ON DATABASE dcam_test TO dcam_migrator, dcam_app;

\connect dcam_dev
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
ALTER SCHEMA public OWNER TO dcam_migrator;
GRANT USAGE ON SCHEMA public TO dcam_app;
REVOKE CREATE ON SCHEMA public FROM dcam_app;

ALTER DEFAULT PRIVILEGES FOR ROLE dcam_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO dcam_app;
ALTER DEFAULT PRIVILEGES FOR ROLE dcam_migrator IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO dcam_app;
ALTER DEFAULT PRIVILEGES FOR ROLE dcam_migrator IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO dcam_app;

ALTER DEFAULT PRIVILEGES FOR ROLE dcam_local_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO dcam_app;
ALTER DEFAULT PRIVILEGES FOR ROLE dcam_local_migrator IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO dcam_app;
ALTER DEFAULT PRIVILEGES FOR ROLE dcam_local_migrator IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO dcam_app;

\connect dcam_test
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
ALTER SCHEMA public OWNER TO dcam_migrator;
GRANT USAGE ON SCHEMA public TO dcam_app;
REVOKE CREATE ON SCHEMA public FROM dcam_app;

ALTER DEFAULT PRIVILEGES FOR ROLE dcam_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO dcam_app;
ALTER DEFAULT PRIVILEGES FOR ROLE dcam_migrator IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO dcam_app;
ALTER DEFAULT PRIVILEGES FOR ROLE dcam_migrator IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO dcam_app;

ALTER DEFAULT PRIVILEGES FOR ROLE dcam_local_migrator IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO dcam_app;
ALTER DEFAULT PRIVILEGES FOR ROLE dcam_local_migrator IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO dcam_app;
ALTER DEFAULT PRIVILEGES FOR ROLE dcam_local_migrator IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO dcam_app;
