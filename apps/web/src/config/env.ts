import { z } from 'zod';

const optionalEnvValue = (fallback: string) =>
  z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.string().min(1).default(fallback),
  );

const optionalUrlValue = (fallback: string) =>
  z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.string().url().default(fallback),
  );

export const webEnvSchema = z.object({
  NEXT_PUBLIC_APP_NAME: optionalEnvValue('DCAM'),
  NEXT_PUBLIC_API_URL: optionalUrlValue('http://localhost:4000'),
  NEXT_PUBLIC_WEB_URL: optionalUrlValue('http://localhost:3000'),
});

export type WebEnv = z.infer<typeof webEnvSchema>;

function parseWebEnv(): WebEnv {
  // Static property reads are required so Next.js inlines NEXT_PUBLIC_* variables in client bundles.
  const raw = {
    NEXT_PUBLIC_APP_NAME: process.env.NEXT_PUBLIC_APP_NAME,
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL,
    NEXT_PUBLIC_WEB_URL: process.env.NEXT_PUBLIC_WEB_URL,
  };

  const parsed = webEnvSchema.safeParse(raw);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid frontend environment configuration: ${details}`);
  }

  return parsed.data;
}

export const webEnv = parseWebEnv();
