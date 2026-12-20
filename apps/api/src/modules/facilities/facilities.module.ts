import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { BuildingsController } from './controllers/buildings.controller.js';
import { FloorsController } from './controllers/floors.controller.js';
import { RoomsController } from './controllers/rooms.controller.js';
import { RowsController } from './controllers/rows.controller.js';
import { SitesController } from './controllers/sites.controller.js';
import { FacilitiesAccessService } from './facilities-access.service.js';
import { FacilitiesRepository } from './facilities.repository.js';
import { FacilitiesService } from './facilities.service.js';

@Module({
  imports: [AuthModule],
  controllers: [
    SitesController,
    BuildingsController,
    FloorsController,
    RoomsController,
    RowsController,
  ],
  providers: [FacilitiesAccessService, FacilitiesRepository, FacilitiesService],
  exports: [FacilitiesService, FacilitiesAccessService, FacilitiesRepository],
})
export class FacilitiesModule {}
