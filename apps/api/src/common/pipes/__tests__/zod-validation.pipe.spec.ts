import { BadRequestException } from '@nestjs/common';
import { z } from 'zod';
import { ZodValidationPipe } from '../zod-validation.pipe.js';

describe('ZodValidationPipe', () => {
  const schema = z.object({
    name: z.string().min(2),
    uHeight: z.number().int().min(1),
  });

  it('returns parsed data when payload satisfies schema', () => {
    const pipe = new ZodValidationPipe(schema);
    const parsed = pipe.transform({ name: 'Rack-A01', uHeight: 42 });
    expect(parsed).toEqual({ name: 'Rack-A01', uHeight: 42 });
  });

  it('throws structured BadRequestException when payload is invalid', () => {
    const pipe = new ZodValidationPipe(schema);
    expect(() => pipe.transform({ name: 'A', uHeight: 0 })).toThrow(BadRequestException);
  });
});
