import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { FacilitiesModule } from '../facilities/facilities.module.js';
import { FloorPlanVersionsController } from './controllers/floor-plan-versions.controller.js';
import { FloorPlansController } from './controllers/floor-plans.controller.js';
import { FloorPlansRepository } from './floor-plans.repository.js';
import { FloorPlansService } from './floor-plans.service.js';

@Module({
  imports: [AuthModule, FacilitiesModule],
  controllers: [FloorPlansController, FloorPlanVersionsController],
  providers: [FloorPlansRepository, FloorPlansService],
  exports: [FloorPlansService, FloorPlansRepository],
})
export class FloorPlansModule {}
