import { Module } from '@nestjs/common';
import { StorageModule } from '../storage/storage.module';
import { AdminRestaurantsController } from './admin.controller';
import { AdminRestaurantsService } from './admin.service';
import { BranchesService } from './branches.service';
import { MenuService } from './menu.service';
import { OnboardingController, OwnerController } from './owner.controller';
import { ProfileService } from './profile.service';
import { PublicRestaurantsController } from './public.controller';
import { PublicRestaurantsService } from './public.service';
import { RestaurantAccessService } from './restaurant-access.service';

@Module({
  imports: [StorageModule],
  controllers: [
    OnboardingController,
    OwnerController,
    PublicRestaurantsController,
    AdminRestaurantsController,
  ],
  providers: [
    RestaurantAccessService,
    ProfileService,
    BranchesService,
    MenuService,
    PublicRestaurantsService,
    AdminRestaurantsService,
  ],
})
export class RestaurantsModule {}
