import { HttpStatus, Injectable } from '@nestjs/common';
import type { MenuCategoryInput, MenuItemInput, UpdateMenuItemInput } from '@tastora/schemas';
import type { MenuCategory, MenuItem } from '@tastora/types';
import { ApiException } from '../common/api-exception';
import { PrismaService } from '../database/prisma.service';
import type { Prisma } from '../generated/prisma/client';
import { StorageService } from '../storage/storage.service';
import { imageKey, UploadsService } from '../storage/uploads.service';
import { lockStatus, notFound, RestaurantAccessService } from './restaurant-access.service';
import { currentMenu, itemParts, toMenuCategory, toMenuItem } from './views';

type Tx = Prisma.TransactionClient;

@Injectable()
export class MenuService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: RestaurantAccessService,
    private readonly uploads: UploadsService,
    private readonly storage: StorageService,
  ) {}

  async get(ownerId: string): Promise<MenuCategory[]> {
    const restaurantId = await this.access.idFor(ownerId);
    const rows = await this.prisma.menuCategory.findMany({
      ...currentMenu,
      where: { restaurantId, deletedAt: null },
    });
    return rows.map(toMenuCategory);
  }

  async createCategory(ownerId: string, { name }: MenuCategoryInput): Promise<MenuCategory> {
    const restaurantId = await this.access.idFor(ownerId);
    const row = await this.prisma.menuCategory.create({
      data: { restaurantId, name },
      include: currentMenu.include,
    });
    return toMenuCategory(row);
  }

  async renameCategory(
    ownerId: string,
    id: string,
    { name }: MenuCategoryInput,
  ): Promise<MenuCategory> {
    const row = await this.change(ownerId, async (tx, restaurantId) => {
      await checkCategory(tx, restaurantId, id);
      return tx.menuCategory.update({
        where: { id },
        data: { name },
        include: currentMenu.include,
      });
    });
    return toMenuCategory(row);
  }

  async removeCategory(ownerId: string, id: string): Promise<void> {
    await this.change(ownerId, async (tx, restaurantId) => {
      await checkCategory(tx, restaurantId, id);
      if (await tx.foodItem.count({ where: { categoryId: id, deletedAt: null } })) {
        throw new ApiException(
          HttpStatus.CONFLICT,
          'CATEGORY_NOT_EMPTY',
          'Move or remove the items in this category first.',
        );
      }
      await tx.menuCategory.update({ where: { id }, data: { deletedAt: new Date() } });
    });
  }

  async createItem(ownerId: string, input: MenuItemInput): Promise<MenuItem> {
    const { variants, addons, ...fields } = input;
    const row = await this.change(ownerId, async (tx, restaurantId) => {
      await checkCategory(tx, restaurantId, input.categoryId);
      const { id } = await tx.foodItem.create({ data: { ...fields, restaurantId } });
      await saveOptions(tx, id, { variants, addons });
      return tx.foodItem.findUniqueOrThrow({ where: { id }, include: itemParts });
    });
    return toMenuItem(row);
  }

  async updateItem(ownerId: string, id: string, input: UpdateMenuItemInput): Promise<MenuItem> {
    const { variants, addons, ...fields } = input;
    const row = await this.change(ownerId, async (tx, restaurantId) => {
      await checkItem(tx, restaurantId, id);
      if (input.categoryId) await checkCategory(tx, restaurantId, input.categoryId);
      await saveOptions(tx, id, { variants, addons });
      return tx.foodItem.update({ where: { id }, data: fields, include: itemParts });
    });
    return toMenuItem(row);
  }

  /** Hidden rather than deleted, because past orders will refer to it. */
  async removeItem(ownerId: string, id: string): Promise<void> {
    await this.change(ownerId, async (tx, restaurantId) => {
      await checkItem(tx, restaurantId, id);
      await tx.foodItem.update({ where: { id }, data: { deletedAt: new Date() } });
    });
  }

  async setItemImage(ownerId: string, id: string, uploadId: string | null): Promise<MenuItem> {
    await checkItem(this.prisma, await this.access.idFor(ownerId), id);
    const imageId = uploadId && (await this.uploads.acceptImage(ownerId, uploadId));
    const { row, previous } = await this.change(ownerId, async (tx, restaurantId) => {
      const before = await checkItem(tx, restaurantId, id);
      return {
        previous: before.imageId,
        row: await tx.foodItem.update({ where: { id }, data: { imageId }, include: itemParts }),
      };
    });
    if (previous) await this.storage.discard(imageKey(previous));
    return toMenuItem(row);
  }

  /**
   * Menu changes of one restaurant happen one at a time. Otherwise an item could be added to a
   * category while that category is being removed.
   */
  private async change<T>(
    ownerId: string,
    work: (tx: Tx, restaurantId: string) => Promise<T>,
  ): Promise<T> {
    const restaurantId = await this.access.idFor(ownerId);
    return this.prisma.$transaction(async (tx) => {
      await lockStatus(tx, restaurantId);
      return work(tx, restaurantId);
    });
  }
}

async function checkCategory(tx: Tx, restaurantId: string, id: string): Promise<void> {
  const found = await tx.menuCategory.count({ where: { id, restaurantId, deletedAt: null } });
  if (!found) throw notFound('Category');
}

async function checkItem(tx: Tx, restaurantId: string, id: string) {
  const item = await tx.foodItem.findFirst({ where: { id, restaurantId, deletedAt: null } });
  if (!item) throw notFound('Menu item');
  return item;
}

/** Makes the stored options match the lists. Options that stay keep their ids, for open carts. */
async function saveOptions(
  tx: Tx,
  foodItemId: string,
  { variants, addons }: Pick<UpdateMenuItemInput, 'variants' | 'addons'>,
): Promise<void> {
  const unknownOption = () =>
    new ApiException(
      HttpStatus.CONFLICT,
      'CONFLICT',
      'This item changed somewhere else. Reload and try again.',
    );

  if (variants) {
    const kept = variants.flatMap((v) => v.id ?? []);
    await tx.foodVariant.deleteMany({ where: { foodItemId, id: { notIn: kept } } });
    for (const [sortOrder, { id, ...fields }] of variants.entries()) {
      const data = { ...fields, sortOrder };
      if (!id) await tx.foodVariant.create({ data: { ...data, foodItemId } });
      // The item id in the filter stops an id from another restaurant being changed.
      else if (!(await tx.foodVariant.updateMany({ where: { id, foodItemId }, data })).count) {
        throw unknownOption();
      }
    }
  }
  if (addons) {
    const kept = addons.flatMap((a) => a.id ?? []);
    await tx.foodAddon.deleteMany({ where: { foodItemId, id: { notIn: kept } } });
    for (const [sortOrder, { id, ...fields }] of addons.entries()) {
      const data = { ...fields, sortOrder };
      if (!id) await tx.foodAddon.create({ data: { ...data, foodItemId } });
      else if (!(await tx.foodAddon.updateMany({ where: { id, foodItemId }, data })).count) {
        throw unknownOption();
      }
    }
  }
}
