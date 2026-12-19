import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export function generateOpaqueToken(byteLength = 32): string {
  return randomBytes(byteLength).toString('base64url');
}

export function hashOpaqueToken(rawToken: string): string {
  return createHash('sha256').update(rawToken, 'utf8').digest('hex');
}

export function hashPrivacySafeIp(ipAddress: string | undefined, secret: string): string | null {
  if (!ipAddress) {
    return null;
  }
  const normalized = ipAddress.trim();
  if (!normalized) {
    return null;
  }
  return createHmac('sha256', secret).update(normalized, 'utf8').digest('hex');
}

export function summarizeUserAgent(rawUserAgent: string | undefined): string | null {
  if (!rawUserAgent) {
    return null;
  }
  // Strip control characters and limit stored length to avoid bloated session rows or log injection.
  const cleaned = rawUserAgent
    .split('')
    .filter((ch) => {
      const code = ch.charCodeAt(0);
      return code >= 0x20 && code !== 0x7f;
    })
    .join('')
    .trim();
  if (!cleaned) {
    return null;
  }
  return cleaned.length > 256 ? cleaned.slice(0, 256) : cleaned;
}

export function constantTimeEqual(left: string, right: string): boolean {
  const leftBuf = Buffer.from(left, 'utf8');
  const rightBuf = Buffer.from(right, 'utf8');
  if (leftBuf.length !== rightBuf.length) {
    return false;
  }
  return timingSafeEqual(leftBuf, rightBuf);
}
