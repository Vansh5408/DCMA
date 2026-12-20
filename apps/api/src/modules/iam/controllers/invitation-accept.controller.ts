import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type AcceptOrganizationInvitationPayload,
  type AcceptOrganizationInvitationRequest,
  AcceptOrganizationInvitationRequestSchema,
  type OrganizationInvitationSummary,
} from '@dcam/contracts';
import type { RequestWithId } from '../../../common/middleware/request-id.middleware.js';
import { ZodValidationPipe } from '../../../common/pipes/zod-validation.pipe.js';
import type { AuthenticatedPrincipal } from '../../../security/auth-principal.contract.js';
import { AuthenticatedOnly } from '../../../security/decorators/authenticated-only.decorator.js';
import { CurrentUser } from '../../../security/decorators/current-user.decorator.js';
import {
  AuthRateLimitScale,
  AuthThrottlerGuard,
} from '../../../security/http/auth-throttler.guard.js';
import { IamService } from '../iam.service.js';

@ApiTags('Invitation Acceptance')
@AuthenticatedOnly()
@Controller('invitations')
export class InvitationAcceptController {
  constructor(private readonly iamService: IamService) {}

  @Get('mine')
  @ApiOperation({
    summary: 'List active invitations addressed to the authenticated user verified email',
  })
  async listPendingMine(
    @CurrentUser() principal: AuthenticatedPrincipal,
  ): Promise<OrganizationInvitationSummary[]> {
    return this.iamService.listPendingInvitationsForPrincipal(principal);
  }

  @Post('accept')
  @HttpCode(HttpStatus.OK)
  @UseGuards(AuthThrottlerGuard)
  @AuthRateLimitScale(0.75)
  @ApiOperation({ summary: 'Atomically accept an organization invitation with a single-use token' })
  async acceptInvitation(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Body(new ZodValidationPipe(AcceptOrganizationInvitationRequestSchema))
    body: AcceptOrganizationInvitationRequest,
    @Req() req: RequestWithId,
  ): Promise<AcceptOrganizationInvitationPayload> {
    return this.iamService.acceptInvitation(principal, body.token, req.requestId ?? 'unknown');
  }
}
