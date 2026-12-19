import { BadRequestException } from '@nestjs/common';
import { PasswordHasherService } from '../crypto/password-hasher.service.js';

describe('PasswordHasherService (Argon2id)', () => {
  const service = new PasswordHasherService();

  it('hashes passwords using Argon2id with unique salts and verifies matching passwords', async () => {
    const password = 'Enterprise#Password99';
    const hash1 = await service.hashPassword(password);
    const hash2 = await service.hashPassword(password);

    expect(hash1).toMatch(/^\$argon2id\$v=19\$m=65536,t=3,p=1\$/);
    expect(hash1).not.toBe(hash2);
    expect(hash1).not.toContain(password);

    await expect(service.verifyPassword(password, hash1)).resolves.toBe(true);
    await expect(service.verifyPassword(password, hash2)).resolves.toBe(true);
    await expect(service.verifyPassword('WrongPassword#99', hash1)).resolves.toBe(false);
  });

  it('returns false cleanly on malformed or out-of-bounds PHC hashes', async () => {
    await expect(service.verifyPassword('Password123!', 'not-a-phc-hash')).resolves.toBe(false);
    await expect(
      service.verifyPassword(
        'Password123!',
        '$argon2id$v=19$m=99999999,t=3,p=1$c2FsdHNhbHQ$aGFzaGhhc2hoYXNoaGFzaA',
      ),
    ).resolves.toBe(false);
  });

  it('rejects common and contextual passwords containing email or display name', () => {
    expect(() =>
      service.assertPasswordNotContextualOrCommon('Password1234!', { email: 'a@b.io' }),
    ).toThrow(BadRequestException);

    expect(() =>
      service.assertPasswordNotContextualOrCommon('MyAlexRiveraSecret!99', {
        email: 'alex.rivera@dcam.io',
        displayName: 'Alex Rivera',
      }),
    ).toThrow(BadRequestException);

    expect(() =>
      service.assertPasswordNotContextualOrCommon('Valid#DCAM!Ops2026', {
        email: 'alex@dcam.io',
        displayName: 'Alex',
      }),
    ).not.toThrow();
  });

  it('executes dummy Argon2id verification without throwing', async () => {
    await expect(service.verifyDummyPassword('any-attempt')).resolves.toBeUndefined();
  });
});
