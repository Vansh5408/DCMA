import { argon2, randomBytes, timingSafeEqual } from 'node:crypto';
import { BadRequestException, Injectable } from '@nestjs/common';
import { ERROR_CODES } from '@dcam/contracts';

const ARGON2ID_MEMORY_KIB = 65_536;
const ARGON2ID_PASSES = 3;
const ARGON2ID_PARALLELISM = 1;
const ARGON2ID_TAG_LENGTH = 32;
const ARGON2ID_SALT_LENGTH = 16;

const PHC_PATTERN =
  /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/=]+)\$([A-Za-z0-9+/=]+)$/;

const COMMON_WEAK_PASSWORDS = new Set([
  'password123!',
  'password1234!',
  'admin123456!',
  'qwerty123456!',
  'welcome1234!',
  'dcam12345678!',
]);

function deriveArgon2id(params: {
  password: string;
  salt: Buffer;
  memory: number;
  passes: number;
  parallelism: number;
  tagLength: number;
}): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    argon2(
      'argon2id',
      {
        message: params.password,
        nonce: params.salt,
        memory: params.memory,
        passes: params.passes,
        parallelism: params.parallelism,
        tagLength: params.tagLength,
      },
      (err, derivedKey) => {
        if (err) {
          reject(err);
          return;
        }
        resolve(derivedKey);
      },
    );
  });
}

function toUnpaddedBase64(buf: Buffer): string {
  return buf.toString('base64').replace(/=+$/, '');
}

/**
 * Argon2id password hashing and verification powered by Node 24's built-in OpenSSL Argon2 implementation.
 */
@Injectable()
export class PasswordHasherService {
  private dummyHashPromise: Promise<string> | null = null;

  async hashPassword(plainPassword: string): Promise<string> {
    const salt = randomBytes(ARGON2ID_SALT_LENGTH);
    const derived = await deriveArgon2id({
      password: plainPassword,
      salt,
      memory: ARGON2ID_MEMORY_KIB,
      passes: ARGON2ID_PASSES,
      parallelism: ARGON2ID_PARALLELISM,
      tagLength: ARGON2ID_TAG_LENGTH,
    });

    return `$argon2id$v=19$m=${ARGON2ID_MEMORY_KIB},t=${ARGON2ID_PASSES},p=${ARGON2ID_PARALLELISM}$${toUnpaddedBase64(salt)}$${toUnpaddedBase64(derived)}`;
  }

  async verifyPassword(plainPassword: string, encodedHash: string): Promise<boolean> {
    const match = PHC_PATTERN.exec(encodedHash);
    if (!match) {
      return false;
    }

    const memory = Number(match[1]);
    const passes = Number(match[2]);
    const parallelism = Number(match[3]);
    const saltB64 = match[4];
    const digestB64 = match[5];

    if (!saltB64 || !digestB64) {
      return false;
    }

    if (
      !Number.isInteger(memory) ||
      memory < 4096 ||
      memory > 262_144 ||
      !Number.isInteger(passes) ||
      passes < 1 ||
      passes > 10 ||
      !Number.isInteger(parallelism) ||
      parallelism < 1 ||
      parallelism > 4
    ) {
      return false;
    }

    const salt = Buffer.from(saltB64, 'base64');
    const expectedDigest = Buffer.from(digestB64, 'base64');

    if (salt.length < 8 || expectedDigest.length < 16 || expectedDigest.length > 64) {
      return false;
    }

    try {
      const candidateDigest = await deriveArgon2id({
        password: plainPassword,
        salt,
        memory,
        passes,
        parallelism,
        tagLength: expectedDigest.length,
      });

      if (candidateDigest.length !== expectedDigest.length) {
        return false;
      }

      return timingSafeEqual(candidateDigest, expectedDigest);
    } catch {
      return false;
    }
  }

  /**
   * Executes a constant-work Argon2id verification on unknown-email login attempts
   * to reduce timing-based account enumeration.
   */
  async verifyDummyPassword(plainPassword: string): Promise<void> {
    if (!this.dummyHashPromise) {
      this.dummyHashPromise = this.hashPassword(randomBytes(24).toString('hex'));
    }
    const dummyHash = await this.dummyHashPromise;
    await this.verifyPassword(plainPassword, dummyHash);
  }

  assertPasswordNotContextualOrCommon(
    password: string,
    context: { email?: string; displayName?: string },
  ): void {
    const lower = password.toLowerCase();

    if (COMMON_WEAK_PASSWORDS.has(lower)) {
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Choose a stronger password that is not commonly guessed.',
        details: [{ field: 'password', reason: 'Password is too common.' }],
      });
    }

    if (context.email) {
      const normalizedEmail = context.email.trim().toLowerCase();
      const localPart = normalizedEmail.split('@')[0] ?? '';
      const compactLocal = localPart.replace(/[._+-]+/g, '');
      if (
        lower.includes(normalizedEmail) ||
        (localPart.length >= 4 && lower.includes(localPart)) ||
        (compactLocal.length >= 4 && lower.includes(compactLocal))
      ) {
        throw new BadRequestException({
          code: ERROR_CODES.VALIDATION_ERROR,
          message: 'Password must not contain your email address.',
          details: [{ field: 'password', reason: 'Password cannot include email identifiers.' }],
        });
      }
    }

    if (context.displayName) {
      const normalizedName = context.displayName.trim().toLowerCase();
      const compactName = normalizedName.replace(/[\s._-]+/g, '');
      if (
        (normalizedName.length >= 4 && lower.includes(normalizedName)) ||
        (compactName.length >= 4 && lower.includes(compactName))
      ) {
        throw new BadRequestException({
          code: ERROR_CODES.VALIDATION_ERROR,
          message: 'Password must not contain your display name.',
          details: [{ field: 'password', reason: 'Password cannot include your display name.' }],
        });
      }
    }
  }
}
