/**
 * Canonical PostgreSQL transaction-local GUC variable names used by DCAM Row-Level Security policies.
 * Always set via parameterized `set_config(name, value, true)` inside an active transaction.
 */
export const PG_SESSION_SETTINGS = {
  CURRENT_USER_ID: 'app.current_user_id',
  CURRENT_TENANT_ID: 'app.current_tenant_id',
} as const;

/**
 * PostgreSQL SQLSTATE codes relevant to RLS enforcement, constraints, and concurrency safety.
 */
export const PG_SQLSTATE = {
  INSUFFICIENT_PRIVILEGE: '42501',
  UNIQUE_VIOLATION: '23505',
  FOREIGN_KEY_VIOLATION: '23503',
  RESTRICT_VIOLATION: '23001',
  CHECK_VIOLATION: '23514',
  STRING_DATA_RIGHT_TRUNCATION: '22001',
  INVALID_TEXT_REPRESENTATION: '22P02',
  SERIALIZATION_FAILURE: '40001',
  DEADLOCK_DETECTED: '40P01',
} as const;
