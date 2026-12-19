export interface AccessTokenJwtPayload {
  readonly sub: string;
  readonly sid: string;
  readonly jti: string;
  readonly tid: string | null;
  readonly typ: 'access';
  readonly iat?: number;
  readonly exp?: number;
  readonly iss?: string;
  readonly aud?: string;
}
