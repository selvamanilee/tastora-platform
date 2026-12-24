import { MAX_LINE_QUANTITY } from '@tastora/schemas';

/** What someone picked for one dish. */
export interface DishChoice {
  foodItemId: string;
  variantId: string | null;
  addonIds: string[];
  quantity: number;
}

/** Puts a choice in the address, so it survives signing in. `readChoice` reads it back. */
export function toSearch({ foodItemId, variantId, addonIds, quantity }: DishChoice): string {
  const params = new URLSearchParams({ dish: foodItemId, quantity: String(quantity) });
  if (variantId) params.set('variant', variantId);
  if (addonIds.length) params.set('addons', addonIds.join(','));
  return `?${params}`;
}

/** Search results link with only `dish`. */
export function readChoice(params: URLSearchParams): DishChoice | null {
  const foodItemId = params.get('dish');
  if (!foodItemId) return null;
  const quantity = Number(params.get('quantity') ?? 1);
  return {
    foodItemId,
    variantId: params.get('variant'),
    addonIds: params.get('addons')?.split(',') ?? [],
    quantity:
      Number.isInteger(quantity) && quantity >= 1 && quantity <= MAX_LINE_QUANTITY ? quantity : 1,
  };
}
