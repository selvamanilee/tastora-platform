import { Module } from '@nestjs/common';
import { OrderingModule } from '../ordering/ordering.module';
import { AdminUsersController } from './admin-users.controller';
import { AdminUsersService } from './admin-users.service';
import { PermissionsController } from './permissions.controller';
import { PermissionsService } from './permissions.service';

@Module({
  imports: [OrderingModule],
  controllers: [AdminUsersController, PermissionsController],
  providers: [AdminUsersService, PermissionsService],
})
export class AdminUsersModule {}
