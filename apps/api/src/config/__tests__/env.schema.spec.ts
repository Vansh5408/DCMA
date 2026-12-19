import { validateApiEnv } from '../env.schema.js';

describe('API Environment Validation', () => {
  it('accepts safe development defaults without database or redis credentials', () => {
    const env = validateApiEnv({
      NODE_ENV: 'development',
    });

    expect(env.API_PORT).toBe(4000);
    expect(env.CORS_ORIGINS).toBe('http://localhost:3000');
    expect(env.DATABASE_URL).toBeUndefined();
    expect(env.DATABASE_POOL_MAX).toBe(10);
  });

  it('accepts valid PostgreSQL connection strings and pool settings', () => {
    const env = validateApiEnv({
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://dcam_test:test_pw@127.0.0.1:5432/dcam_test?schema=public',
      DATABASE_POOL_MAX: '15',
      DATABASE_SSL_MODE: 'disable',
    });

    expect(env.DATABASE_URL).toContain('dcam_test');
    expect(env.DATABASE_POOL_MAX).toBe(15);
  });

  it('rejects non-PostgreSQL DATABASE_URL schemes', () => {
    expect(() =>
      validateApiEnv({
        NODE_ENV: 'development',
        DATABASE_URL: 'mysql://user:pw@localhost:3306/dcam',
      }),
    ).toThrow(/postgresql:\/\/ or postgres:\/\//);
  });

  it('forbids DATABASE_SSL_MODE=disable in production', () => {
    expect(() =>
      validateApiEnv({
        NODE_ENV: 'production',
        CORS_ORIGINS: 'https://dcam.example.com',
        JWT_SECRET: 'prod_very_secure_signing_key_with_32_plus_chars',
        DATABASE_SSL_MODE: 'disable',
      }),
    ).toThrow(/DATABASE_SSL_MODE=disable is forbidden in production/);
  });

  it('rejects wildcard CORS_ORIGINS in production', () => {
    expect(() =>
      validateApiEnv({
        NODE_ENV: 'production',
        CORS_ORIGINS: '*',
        JWT_SECRET: 'prod_very_secure_signing_key_with_32_plus_chars',
      }),
    ).toThrow(/Wildcard \(\*\) CORS_ORIGINS is forbidden in production/);
  });

  it('requires JWT_SECRET in production and staging and rejects short or insecure values', () => {
    expect(() =>
      validateApiEnv({
        NODE_ENV: 'production',
        CORS_ORIGINS: 'https://dcam.example.com',
      }),
    ).toThrow(/JWT_SECRET is required in production/);

    expect(() =>
      validateApiEnv({
        NODE_ENV: 'development',
        JWT_SECRET: 'short',
      }),
    ).toThrow(/at least 32 characters/);

    expect(() =>
      validateApiEnv({
        NODE_ENV: 'production',
        CORS_ORIGINS: 'https://dcam.example.com',
        JWT_SECRET: 'changeme-insecure-placeholder-secret-123456',
      }),
    ).toThrow(/Insecure placeholder JWT_SECRET is forbidden in production/);

    expect(() =>
      validateApiEnv({
        NODE_ENV: 'development',
        COOKIE_SAME_SITE: 'none',
        COOKIE_SECURE: 'false',
      }),
    ).toThrow(/COOKIE_SECURE=false is invalid when COOKIE_SAME_SITE=none/);
  });
});
