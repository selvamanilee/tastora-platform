import { Module } from '@nestjs/common';
import { StorageModule } from '../storage/storage.module';
import { AdminBranchesController } from './admin-branches.controller';
import { AdminBranchesService } from './admin-branches.service';
import { AdminRestaurantsController } from './admin.controller';
import { AdminRestaurantsService } from './admin.service';
import { BranchesService } from './branches.service';
import { MenuService } from './menu.service';
import { OnboardingController, OwnerController } from './owner.controller';
import { ProfileService } from './profile.service';
import { RestaurantAccessService } from './restaurant-access.service';

@Module({
  imports: [StorageModule],
  controllers: [
    OnboardingController,
    OwnerController,
    AdminRestaurantsController,
    AdminBranchesController,
  ],
  providers: [
    RestaurantAccessService,
    ProfileService,
    BranchesService,
    MenuService,
    AdminRestaurantsService,
    AdminBranchesService,
  ],
  exports: [RestaurantAccessService],
})
export class RestaurantsModule {}
