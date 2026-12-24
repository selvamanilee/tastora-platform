import {
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseEnumPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  type AttachDocumentInput,
  attachDocumentSchema,
  type AttachImageInput,
  attachImageSchema,
  type BranchInput,
  branchListSchema,
  branchResponseSchema,
  branchSchema,
  type CreateRestaurantInput,
  createRestaurantSchema,
  type ItemAvailabilityInput,
  itemAvailabilitySchema,
  type MenuCategoryInput,
  menuCategoryResponseSchema,
  menuCategorySchema,
  type MenuItemInput,
  menuItemResponseSchema,
  menuItemSchema,
  menuResponseSchema,
  ownRestaurantSchema,
  type SetHolidaysInput,
  setHolidaysSchema,
  type SetHoursInput,
  setHoursSchema,
  type UpdateBranchInput,
  updateBranchSchema,
  type UpdateMenuItemInput,
  updateMenuItemSchema,
  type UpdateRestaurantInput,
  updateRestaurantSchema,
} from '@tastora/schemas';
import { DOCUMENT_TYPES, type DocumentType } from '@tastora/types';
import { Auth, type Principal, RequirePermission } from '../auth/access.decorators';
import { ApiContract, ValidBody } from '../common/zod';
import { BranchesService } from './branches.service';
import { MenuService } from './menu.service';
import { ProfileService } from './profile.service';

const Id = () => Param('id', ParseUUIDPipe);
const documentTypes = Object.fromEntries(DOCUMENT_TYPES.map((type) => [type, type]));

/** Everything here works on the signed-in owner's own restaurant. */
@ApiTags('Restaurant portal')
@ApiBearerAuth()
@RequirePermission('restaurant:manage')
@Controller('restaurant')
export class OwnerController {
  constructor(
    private readonly profile: ProfileService,
    private readonly branches: BranchesService,
    private readonly menu: MenuService,
  ) {}

  @Get('profile')
  @ApiOperation({ summary: 'Your restaurant, and what is missing before approval' })
  @ApiContract({ response: ownRestaurantSchema })
  getProfile(@Auth() { user }: Principal) {
    return this.profile.get(user.id);
  }

  @Patch('profile')
  @ApiOperation({ summary: 'Change details. Reviewed details are locked after submission' })
  @ApiContract({ body: updateRestaurantSchema, response: ownRestaurantSchema })
  updateProfile(
    @Auth() { user }: Principal,
    @ValidBody(updateRestaurantSchema) input: UpdateRestaurantInput,
  ) {
    return this.profile.update(user.id, input);
  }

  @Put('profile/cover')
  @ApiOperation({ summary: 'Use an uploaded picture as the cover' })
  @ApiContract({ body: attachImageSchema, response: ownRestaurantSchema })
  setCover(
    @Auth() { user }: Principal,
    @ValidBody(attachImageSchema) { uploadId }: AttachImageInput,
  ) {
    return this.profile.setCover(user.id, uploadId);
  }

  @Delete('profile/cover')
  @ApiOperation({ summary: 'Remove the cover picture' })
  @ApiContract({ response: ownRestaurantSchema })
  removeCover(@Auth() { user }: Principal) {
    return this.profile.setCover(user.id, null);
  }

  @Put('documents/:type')
  @ApiOperation({ summary: 'Supply or replace a document, before submission' })
  @ApiContract({ body: attachDocumentSchema, response: ownRestaurantSchema })
  setDocument(
    @Auth() { user }: Principal,
    @Param('type', new ParseEnumPipe(documentTypes)) type: DocumentType,
    @ValidBody(attachDocumentSchema) input: AttachDocumentInput,
  ) {
    return this.profile.setDocument(user.id, type, input);
  }

  @Post('submit')
  @HttpCode(200)
  @ApiOperation({ summary: 'Send the restaurant for approval' })
  @ApiContract({ response: ownRestaurantSchema })
  submit(@Auth() { user }: Principal) {
    return this.profile.submit(user.id);
  }

  @Get('branches')
  @ApiOperation({ summary: 'Your branches' })
  @ApiContract({ response: branchListSchema })
  listBranches(@Auth() { user }: Principal) {
    return this.branches.list(user.id);
  }

  @Post('branches')
  @ApiOperation({ summary: 'Add a branch' })
  @ApiContract({ body: branchSchema, response: branchResponseSchema })
  createBranch(@Auth() { user }: Principal, @ValidBody(branchSchema) input: BranchInput) {
    return this.branches.create(user.id, input);
  }

  @Patch('branches/:id')
  @ApiOperation({ summary: 'Change a branch, or pause its orders' })
  @ApiContract({ body: updateBranchSchema, response: branchResponseSchema })
  updateBranch(
    @Auth() { user }: Principal,
    @Id() id: string,
    @ValidBody(updateBranchSchema) input: UpdateBranchInput,
  ) {
    return this.branches.update(user.id, id, input);
  }

  @Delete('branches/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Close a branch for good' })
  removeBranch(@Auth() { user }: Principal, @Id() id: string) {
    return this.branches.remove(user.id, id);
  }

  @Put('branches/:id/hours')
  @ApiOperation({ summary: 'Replace the weekly opening hours' })
  @ApiContract({ body: setHoursSchema, response: branchResponseSchema })
  setHours(
    @Auth() { user }: Principal,
    @Id() id: string,
    @ValidBody(setHoursSchema) input: SetHoursInput,
  ) {
    return this.branches.setHours(user.id, id, input);
  }

  @Put('branches/:id/holidays')
  @ApiOperation({ summary: 'Replace the dates when the branch stays closed' })
  @ApiContract({ body: setHolidaysSchema, response: branchResponseSchema })
  setHolidays(
    @Auth() { user }: Principal,
    @Id() id: string,
    @ValidBody(setHolidaysSchema) input: SetHolidaysInput,
  ) {
    return this.branches.setHolidays(user.id, id, input);
  }

  @Put('branches/:id/menu-items/:itemId/availability')
  @ApiOperation({ summary: 'Mark an item as available or sold out at one branch' })
  @ApiContract({ body: itemAvailabilitySchema, response: branchResponseSchema })
  setBranchAvailability(
    @Auth() { user }: Principal,
    @Id() id: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @ValidBody(itemAvailabilitySchema) { isAvailable }: ItemAvailabilityInput,
  ) {
    return this.branches.setItemAvailability(user.id, id, itemId, isAvailable);
  }

  @Get('menu')
  @ApiOperation({ summary: 'Your menu, by category' })
  @ApiContract({ response: menuResponseSchema })
  getMenu(@Auth() { user }: Principal) {
    return this.menu.get(user.id);
  }

  @Post('menu-categories')
  @ApiOperation({ summary: 'Add a category' })
  @ApiContract({ body: menuCategorySchema, response: menuCategoryResponseSchema })
  createCategory(
    @Auth() { user }: Principal,
    @ValidBody(menuCategorySchema) input: MenuCategoryInput,
  ) {
    return this.menu.createCategory(user.id, input);
  }

  @Patch('menu-categories/:id')
  @ApiOperation({ summary: 'Rename a category' })
  @ApiContract({ body: menuCategorySchema, response: menuCategoryResponseSchema })
  renameCategory(
    @Auth() { user }: Principal,
    @Id() id: string,
    @ValidBody(menuCategorySchema) input: MenuCategoryInput,
  ) {
    return this.menu.renameCategory(user.id, id, input);
  }

  @Delete('menu-categories/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Remove an empty category' })
  removeCategory(@Auth() { user }: Principal, @Id() id: string) {
    return this.menu.removeCategory(user.id, id);
  }

  @Post('menu-items')
  @ApiOperation({ summary: 'Add a food item with its variants and add-ons' })
  @ApiContract({ body: menuItemSchema, response: menuItemResponseSchema })
  createItem(@Auth() { user }: Principal, @ValidBody(menuItemSchema) input: MenuItemInput) {
    return this.menu.createItem(user.id, input);
  }

  @Patch('menu-items/:id')
  @ApiOperation({
    summary: 'Change a food item, including its availability everywhere',
    description: '`variants` and `addons` replace the whole list when they are sent.',
  })
  @ApiContract({ body: updateMenuItemSchema, response: menuItemResponseSchema })
  updateItem(
    @Auth() { user }: Principal,
    @Id() id: string,
    @ValidBody(updateMenuItemSchema) input: UpdateMenuItemInput,
  ) {
    return this.menu.updateItem(user.id, id, input);
  }

  @Delete('menu-items/:id')
  @HttpCode(204)
  @ApiOperation({ summary: 'Take a food item off the menu' })
  removeItem(@Auth() { user }: Principal, @Id() id: string) {
    return this.menu.removeItem(user.id, id);
  }

  @Put('menu-items/:id/image')
  @ApiOperation({ summary: 'Use an uploaded picture for a food item' })
  @ApiContract({ body: attachImageSchema, response: menuItemResponseSchema })
  setItemImage(
    @Auth() { user }: Principal,
    @Id() id: string,
    @ValidBody(attachImageSchema) { uploadId }: AttachImageInput,
  ) {
    return this.menu.setItemImage(user.id, id, uploadId);
  }

  @Delete('menu-items/:id/image')
  @ApiOperation({ summary: 'Remove a food item’s picture' })
  @ApiContract({ response: menuItemResponseSchema })
  removeItemImage(@Auth() { user }: Principal, @Id() id: string) {
    return this.menu.setItemImage(user.id, id, null);
  }
}

/** Apart from the rest because it needs only an account: it is how someone becomes an owner. */
@ApiTags('Restaurant portal')
@ApiBearerAuth()
@Controller('restaurant/onboarding')
export class OnboardingController {
  constructor(private readonly profile: ProfileService) {}

  @Post()
  @ApiOperation({ summary: 'Register a restaurant as a draft and become its owner' })
  @ApiContract({ body: createRestaurantSchema, response: ownRestaurantSchema })
  create(
    @Auth() { user }: Principal,
    @ValidBody(createRestaurantSchema) input: CreateRestaurantInput,
  ) {
    return this.profile.create(user.id, input);
  }
}
