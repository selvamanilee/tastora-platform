'use client';

import { useAction, useApi, useInvalidate, useMenu } from '@tastora/api-client/react';
import { menuItemSchema, parseRupees, toRupeeText } from '@tastora/schemas';
import { FOOD_TYPES, type FoodType, type MenuCategory, type MenuItem } from '@tastora/types';
import {
  Button,
  ButtonLink,
  Dialog,
  FoodMark,
  ProblemNotice,
  QueryView,
  SelectField,
  TextArea,
  TextField,
  useForm,
} from '@tastora/ui';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { type OptionRow, OptionRows } from './option-rows';
import { ActionError, BackLink, PageTitle, Section } from './parts';
import { PictureSetting } from './picture-setting';

const FOOD_LABEL: Record<FoodType, string> = { veg: 'Veg', egg: 'Egg', non_veg: 'Non-veg' };

export function NewItem({ categoryId }: { categoryId?: string }) {
  const query = useMenu();
  return (
    <>
      <BackLink href="/menu">Back to menu</BackLink>
      <PageTitle>Add a food item</PageTitle>
      <QueryView query={query} loadingLabel="Loading categories">
        {(menu) =>
          menu.length === 0 ? (
            <>
              <p>Add a category first. Every food item belongs to one.</p>
              <ButtonLink href="/menu" className="mt-4">
                Open menu
              </ButtonLink>
            </>
          ) : (
            <ItemForm menu={menu} categoryId={categoryId} />
          )
        }
      </QueryView>
    </>
  );
}

export function EditItem({ id }: { id: string }) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const query = useMenu();
  return (
    <>
      <BackLink href="/menu">Back to menu</BackLink>
      <QueryView query={query} loadingLabel="Loading food item">
        {(menu) => {
          const item = menu.flatMap((c) => c.items).find((i) => i.id === id);
          if (!item) {
            return <ProblemNotice message="This food item doesn’t exist, or it was removed." />;
          }
          return (
            <>
              <PageTitle>{item.name}</PageTitle>
              <div className="mb-10">
                <PictureSetting
                  imageId={item.imageId}
                  alt={item.name}
                  onFile={async (file) => {
                    await client.setMenuItemImage(item.id, file);
                    await invalidate('menu');
                  }}
                  onRemove={async () => {
                    await client.removeMenuItemImage(item.id);
                    await invalidate('menu');
                  }}
                />
              </div>
              <ItemForm key={item.id} menu={menu} item={item} />
              <Section title="Remove item">
                <RemoveItem item={item} />
              </Section>
            </>
          );
        }}
      </QueryView>
    </>
  );
}

function ItemForm({
  menu,
  item,
  categoryId,
}: {
  menu: MenuCategory[];
  item?: MenuItem;
  categoryId?: string;
}) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const router = useRouter();
  const known = menu.some((c) => c.id === categoryId) ? categoryId : undefined;

  const form = useForm({
    schema: menuItemSchema.omit({ isAvailable: true }),
    initial: {
      categoryId: item?.categoryId ?? known ?? menu[0]?.id ?? '',
      name: item?.name ?? '',
      description: item?.description ?? '',
      foodType: (item?.foodType ?? '') as string,
      pricePaise: item ? toRupeeText(item.pricePaise) : '',
      variants: (item?.variants ?? []).map((v, key): OptionRow => ({
        key,
        id: v.id,
        name: v.name,
        price: toRupeeText(v.priceDeltaPaise),
      })),
      addons: (item?.addons ?? []).map((a, key): OptionRow => ({
        key,
        id: a.id,
        name: a.name,
        price: toRupeeText(a.pricePaise),
        isAvailable: a.isAvailable,
      })),
    },
    prepare: (values) => ({
      ...values,
      pricePaise: parseRupees(values.pricePaise),
      variants: values.variants.map(({ id, name, price }) => ({
        id,
        name,
        priceDeltaPaise: parseRupees(price),
      })),
      addons: values.addons.map(({ id, name, price, isAvailable }) => ({
        id,
        name,
        pricePaise: parseRupees(price),
        isAvailable,
      })),
    }),
    onSubmit: async (input) => {
      if (item) {
        await client.updateMenuItem(item.id, input);
        await invalidate('menu');
        router.push('/menu');
      } else {
        const created = await client.createMenuItem({ ...input, isAvailable: true });
        await invalidate('menu', 'restaurant');
        // The item's own page is where a picture can be added.
        router.replace(`/menu/${created.id}`);
      }
    },
  });
  const foodTypeError = form.errorFor('foodType');

  return (
    <form {...form.formProps} className="max-w-2xl space-y-6">
      {form.formError && <ProblemNotice message={form.formError} />}
      <SelectField label="Category" {...form.field('categoryId')}>
        {menu.map((category) => (
          <option key={category.id} value={category.id}>
            {category.name}
          </option>
        ))}
      </SelectField>
      <TextField label="Item name" {...form.field('name')} />
      <TextArea
        label="Description (optional)"
        hint="Ingredients, portion size and anything people may be allergic to."
        {...form.field('description')}
      />
      <fieldset>
        <legend className="font-semibold">Food type</legend>
        <div className="mt-1 flex flex-wrap gap-x-8">
          {FOOD_TYPES.map((type) => (
            <label key={type} className="flex min-h-11 cursor-pointer items-center gap-2.5">
              <input
                type="radio"
                name="foodType"
                className="size-5 accent-leaf"
                checked={form.values.foodType === type}
                onChange={() => form.setValue('foodType', type)}
              />
              <span aria-hidden>
                <FoodMark type={type} />
              </span>
              {FOOD_LABEL[type]}
            </label>
          ))}
        </div>
        <ActionError message={foodTypeError} />
      </fieldset>
      <TextField
        label="Price"
        prefix="₹"
        className="max-w-60"
        inputMode="decimal"
        {...form.field('pricePaise')}
      />
      <OptionRows
        title="Variants"
        singular="variant"
        hint="Sizes or versions, of which a customer picks one. Enter what each adds to the price, or 0."
        priceLabel="Adds to price"
        name="variants"
        priceField="priceDeltaPaise"
        rows={form.values.variants}
        errorFor={form.errorFor}
        onChange={(rows) => form.setValue('variants', rows)}
      />
      <OptionRows
        title="Add-ons"
        singular="add-on"
        hint="Extras a customer can add, such as ghee or a papad."
        priceLabel="Price"
        name="addons"
        priceField="pricePaise"
        hasAvailability
        rows={form.values.addons}
        errorFor={form.errorFor}
        onChange={(rows) => form.setValue('addons', rows)}
      />
      <Button type="submit" disabled={form.pending}>
        {form.pending ? 'Saving' : item ? 'Save item' : 'Add item'}
      </Button>
    </form>
  );
}

function RemoveItem({ item }: { item: MenuItem }) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const router = useRouter();
  const [confirming, setConfirming] = useState(false);
  const { run, pending, error } = useAction();
  const remove = () =>
    run(async () => {
      await client.removeMenuItem(item.id);
      router.replace('/menu');
      await invalidate('menu', 'restaurant');
    });
  return (
    <>
      <Button variant="outline" onClick={() => setConfirming(true)}>
        Remove {item.name}
      </Button>
      {confirming && (
        <Dialog title={`Remove ${item.name}?`} onClose={() => setConfirming(false)}>
          {(close) => (
            <>
              <p className="mt-3">
                It goes from the menu at every branch, and you can’t bring it back. If you’ve only
                run out, mark it as sold out instead.
              </p>
              <ActionError message={error} />
              <div className="mt-6 flex items-center gap-6">
                <Button onClick={remove} disabled={pending}>
                  {pending ? 'Removing' : 'Remove item'}
                </Button>
                <Button variant="link" onClick={close} disabled={pending}>
                  Keep it
                </Button>
              </div>
            </>
          )}
        </Dialog>
      )}
    </>
  );
}
