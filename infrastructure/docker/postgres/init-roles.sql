-- DCAM Local Development Database & Role Initialization Script
-- Creates an isolated test database (`dcam_test`) and non-superuser runtime role (`dcam_app`).
-- Local template passwords are for isolated local Docker containers ONLY.

CREATE DATABASE dcam_test;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'dcam_app') THEN
    CREATE ROLE dcam_app LOGIN PASSWORD 'local_app_only_change_me' NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END
$$;

GRANT CONNECT ON DATABASE dcam_dev TO dcam_app;
GRANT CONNECT ON DATABASE dcam_test TO dcam_app;
