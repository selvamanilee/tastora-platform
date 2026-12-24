import { randomInt } from 'node:crypto';
import { expect, type Page } from '@playwright/test';
import { addRestaurant, CUSTOMER, register, sql, uniqueEmail, uniquePhone } from './support';

/** An island in the Arabian Sea with a PIN code of its own, 682551. */
const ANDROTH = { latitude: 10.8153, longitude: 73.6815 };

export const addKitchen = async (name = `Lagoon Kitchen ${randomInt(1e6)}`) => ({
  name,
  slug: await addRestaurant({
    name,
    ...ANDROTH,
    dishes: [
      {
        name: 'Tuna biryani',
        foodType: 'non_veg',
        pricePaise: 24000,
        variants: [
          ['Regular', 0],
          ['Large', 6000],
        ],
        addons: [['Extra raita', 3000]],
      },
      { name: 'Coconut rice', foodType: 'veg', pricePaise: 10000 },
    ],
  }),
});

export const menu = (slug: string) => `${CUSTOMER}/restaurants/${slug}`;
export async function fillAddress(page: Page, pincode = '682551') {
  await page.getByLabel('PIN code').fill(pincode);
  await page.getByLabel('Nearest area').selectOption({ index: 1 });
  await expect(page.getByLabel('State')).toHaveValue('Lakshadweep');
  await page.getByLabel('Flat, house or building').fill('Beach House 2');
  await page.getByLabel('Street and area').fill('Jetty Road');
  await page.getByRole('button', { name: 'Save address' }).click();
}

/** A new customer with a saved order that waits for payment. Leaves the order open. */
export async function startOrder(page: Page): Promise<{ email: string; kitchen: string }> {
  const { slug, name } = await addKitchen();
  const email = uniqueEmail('asha');
  await register(page, CUSTOMER, 'Asha', email);
  await sql('UPDATE users SET phone = $1 WHERE email = $2', [`+91${uniquePhone()}`, email]);
  await page.goto(menu(slug));
  await page.getByRole('button', { name: 'Add to cart: Coconut rice' }).click();
  await expect(page.getByText('1 in your cart')).toBeVisible();
  await page.goto(`${CUSTOMER}/checkout`);
  await fillAddress(page);
  await page.getByRole('button', { name: /^Continue to pay/ }).click();
  await expect(page.getByRole('heading', { name: `Your order from ${name}` })).toBeVisible();
  return { email, kitchen: name };
}
