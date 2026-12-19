import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const FORBIDDEN_FRONTEND_VARS = [
  'DATABASE_URL',
  'REDIS_URL',
  'JWT_SECRET',
  'OPENAI_API_KEY',
  'AWS_SECRET_ACCESS_KEY',
  'AWS_ACCESS_KEY_ID',
];

const rootDir = process.cwd();
const requiredTemplates = ['.env.example', 'apps/api/.env.example', 'apps/web/.env.example'];

let hasError = false;

for (const relPath of requiredTemplates) {
  const fullPath = resolve(rootDir, relPath);
  if (!existsSync(fullPath)) {
    console.error(`[env-hygiene] Missing required template: ${relPath}`);
    hasError = true;
  }
}

const webTemplatePath = resolve(rootDir, 'apps/web/.env.example');
if (existsSync(webTemplatePath)) {
  const content = readFileSync(webTemplatePath, 'utf8');
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const key = trimmed.split('=')[0]?.trim() ?? '';
    if (
      FORBIDDEN_FRONTEND_VARS.includes(key) ||
      key.startsWith('NEXT_PUBLIC_JWT') ||
      key.startsWith('NEXT_PUBLIC_OPENAI') ||
      key.startsWith('NEXT_PUBLIC_DATABASE')
    ) {
      console.error(`[env-hygiene] Forbidden secret variable in frontend template: ${key}`);
      hasError = true;
    }
  }
}

if (hasError) {
  process.exit(1);
}

console.info('[env-hygiene] Environment template hygiene check passed.');
