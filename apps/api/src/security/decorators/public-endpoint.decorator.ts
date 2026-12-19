import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_ENDPOINT_KEY = 'dcam:is_public_endpoint';

/**
 * Explicitly marks infrastructure probes or future pre-auth routes as bypassing
 * mandatory tenant context enforcement. All other endpoints fail closed by default.
 */
export const PublicEndpoint = (): MethodDecorator & ClassDecorator =>
  SetMetadata(IS_PUBLIC_ENDPOINT_KEY, true);
