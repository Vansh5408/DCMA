import { Controller, Get } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { HealthStatusPayload } from '@dcam/contracts';
import { PublicEndpoint } from '../../security/decorators/public-endpoint.decorator.js';
import { HealthService } from './health.service.js';

@ApiTags('Health')
@PublicEndpoint()
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  @ApiOperation({
    summary: 'Verify API process liveness and inspect dependency readiness states',
  })
  @ApiOkResponse({
    description: 'API process is running; unconfigured dependencies report "unconfigured".',
  })
  async getHealth(): Promise<HealthStatusPayload> {
    return this.healthService.getHealthStatus();
  }

  @Get('ready')
  @ApiOperation({
    summary: 'Verify strict database readiness for container/load-balancer readiness probes',
  })
  @ApiOkResponse({
    description: 'PostgreSQL dependency responded successfully to SELECT 1.',
  })
  @ApiServiceUnavailableResponse({
    description: 'PostgreSQL is unconfigured or unavailable.',
  })
  async getReadiness(): Promise<{ ready: true; databaseLatencyMs?: number }> {
    return this.healthService.getReadiness();
  }
}
