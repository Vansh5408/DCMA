import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  type AuthMessagePayload,
  type AuthSessionSummary,
  type AuthStatePayload,
  type ChangePasswordRequest,
  ChangePasswordRequestSchema,
  type ConfirmEmailVerificationInput,
  ConfirmEmailVerificationSchema,
  type ForgotPasswordRequest,
  ForgotPasswordRequestSchema,
  type LoginRequest,
  LoginRequestSchema,
  type RegisterRequest,
  RegisterRequestSchema,
  type RegisterResponsePayload,
  type RequestEmailVerificationInput,
  RequestEmailVerificationSchema,
  type ResetPasswordRequest,
  ResetPasswordRequestSchema,
  type SwitchTenantRequest,
  SwitchTenantRequestSchema,
} from '@dcam/contracts';
import type { Request, Response } from 'express';
import type { RequestWithId } from '../../common/middleware/request-id.middleware.js';
import { ZodValidationPipe } from '../../common/pipes/zod-validation.pipe.js';
import {
  AUTH_PRINCIPAL_RESOLVER,
  type AuthPrincipalResolver,
  type AuthenticatedPrincipal,
} from '../../security/auth-principal.contract.js';
import { AuthenticatedOnly } from '../../security/decorators/authenticated-only.decorator.js';
import { CurrentUser } from '../../security/decorators/current-user.decorator.js';
import { PublicEndpoint } from '../../security/decorators/public-endpoint.decorator.js';
import {
  AuthRateLimitScale,
  AuthThrottlerGuard,
} from '../../security/http/auth-throttler.guard.js';
import { AuthService } from './auth.service.js';

@ApiTags('Authentication')
@Controller('auth')
@UseGuards(AuthThrottlerGuard)
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    @Inject(AUTH_PRINCIPAL_RESOLVER)
    private readonly principalResolver: AuthPrincipalResolver,
  ) {}

  @PublicEndpoint()
  @AuthRateLimitScale(0.5)
  @Post('register')
  @ApiOperation({ summary: 'Register a new user identity and initiate email verification' })
  @ApiResponse({ status: 201, description: 'User account created (pending verification).' })
  async register(
    @Body(new ZodValidationPipe(RegisterRequestSchema)) body: RegisterRequest,
    @Req() req: RequestWithId,
  ): Promise<RegisterResponsePayload> {
    return this.authService.register(body, req.requestId ?? 'unknown');
  }

  @PublicEndpoint()
  @AuthRateLimitScale(0.5)
  @Post('verify-email/request')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Request or resend an email verification token' })
  async requestEmailVerification(
    @Body(new ZodValidationPipe(RequestEmailVerificationSchema))
    body: RequestEmailVerificationInput,
    @Req() req: RequestWithId,
  ): Promise<AuthMessagePayload> {
    const principal = await this.principalResolver.resolvePrincipal(req).catch(() => null);
    return this.authService.requestEmailVerification(
      { email: body.email, principal },
      req.requestId ?? 'unknown',
    );
  }

  @PublicEndpoint()
  @AuthRateLimitScale(0.5)
  @Post('verify-email/confirm')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Confirm a single-use email verification token' })
  async confirmEmailVerification(
    @Body(new ZodValidationPipe(ConfirmEmailVerificationSchema))
    body: ConfirmEmailVerificationInput,
    @Req() req: RequestWithId,
  ): Promise<AuthMessagePayload> {
    return this.authService.confirmEmailVerification(body, req.requestId ?? 'unknown');
  }

  @PublicEndpoint()
  @AuthRateLimitScale(0.75)
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Authenticate with email/password and establish HTTP-only session cookies',
  })
  async login(
    @Body(new ZodValidationPipe(LoginRequestSchema)) body: LoginRequest,
    @Req() req: RequestWithId,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthStatePayload> {
    return this.authService.login(body, req, res, req.requestId ?? 'unknown');
  }

  @PublicEndpoint()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotate refresh token and issue a new short-lived access cookie' })
  async refresh(
    @Req() req: RequestWithId & Request,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthStatePayload> {
    return this.authService.refresh(req, res, req.requestId ?? 'unknown');
  }

  @AuthenticatedOnly()
  @Get('me')
  @ApiOperation({
    summary: 'Get authenticated user profile, memberships, and active tenant permissions',
  })
  async getMe(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Req() req: RequestWithId,
  ): Promise<AuthStatePayload> {
    return this.authService.getMe(principal, req.requestId ?? 'unknown');
  }

  @AuthenticatedOnly()
  @Post('tenant/switch')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Switch active organization after verifying active TenantMembership' })
  async switchTenant(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(SwitchTenantRequestSchema)) body: SwitchTenantRequest,
    @Req() req: RequestWithId,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthStatePayload> {
    return this.authService.switchTenant(principal, body.tenantId, res, req.requestId ?? 'unknown');
  }

  @AuthenticatedOnly()
  @Post('password/change')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Change password for authenticated user and revoke active sessions' })
  async changePassword(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(ChangePasswordRequestSchema)) body: ChangePasswordRequest,
    @Req() req: RequestWithId,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthMessagePayload> {
    return this.authService.changePassword(principal, body, res, req.requestId ?? 'unknown');
  }

  @PublicEndpoint()
  @AuthRateLimitScale(0.5)
  @Post('password/forgot')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Initiate password reset with generic non-enumerating response' })
  async forgotPassword(
    @Body(new ZodValidationPipe(ForgotPasswordRequestSchema)) body: ForgotPasswordRequest,
    @Req() req: RequestWithId,
  ): Promise<AuthMessagePayload> {
    return this.authService.forgotPassword(body, req.requestId ?? 'unknown');
  }

  @PublicEndpoint()
  @AuthRateLimitScale(0.5)
  @Post('password/reset')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Consume single-use password reset token and revoke all sessions' })
  async resetPassword(
    @Body(new ZodValidationPipe(ResetPasswordRequestSchema)) body: ResetPasswordRequest,
    @Req() req: RequestWithId,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthMessagePayload> {
    return this.authService.resetPassword(body, res, req.requestId ?? 'unknown');
  }

  @AuthenticatedOnly()
  @Get('sessions')
  @ApiOperation({ summary: 'List active sessions belonging to the authenticated user' })
  async listSessions(
    @CurrentUser() principal: AuthenticatedPrincipal,
  ): Promise<AuthSessionSummary[]> {
    return this.authService.listSessions(principal);
  }

  @AuthenticatedOnly()
  @Delete('sessions/:sessionId')
  @ApiOperation({ summary: 'Revoke a specific session belonging to the authenticated user' })
  async revokeSession(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('sessionId') sessionId: string,
    @Req() req: RequestWithId,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthMessagePayload> {
    return this.authService.revokeSession(principal, sessionId, res, req.requestId ?? 'unknown');
  }

  @AuthenticatedOnly()
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Revoke current authenticated session and clear session cookies' })
  async logout(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Req() req: RequestWithId,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthMessagePayload> {
    return this.authService.logout(principal, res, req.requestId ?? 'unknown');
  }

  @AuthenticatedOnly()
  @Post('logout-all')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Revoke all active sessions across all devices for current user' })
  async logoutAll(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Req() req: RequestWithId,
    @Res({ passthrough: true }) res: Response,
  ): Promise<AuthMessagePayload> {
    return this.authService.logoutAll(principal, res, req.requestId ?? 'unknown');
  }
}
