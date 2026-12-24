'use client';

import { useAction, useApi, useInvalidate, useMenu } from '@tastora/api-client/react';
import { formatPaise, menuCategorySchema } from '@tastora/schemas';
import type { MenuCategory, MenuItem } from '@tastora/types';
import {
  Button,
  ButtonLink,
  Dialog,
  FoodMark,
  Photo,
  ProblemNotice,
  QueryView,
  Switch,
  TextField,
  useForm,
} from '@tastora/ui';
import { useState } from 'react';
import { ActionError, PageTitle } from './parts';

export function MenuEditor() {
  const query = useMenu();
  const [adding, setAdding] = useState(false);
  return (
    <>
      <PageTitle action={<Button onClick={() => setAdding(true)}>Add a category</Button>}>
        Menu
      </PageTitle>
      <QueryView query={query} loadingLabel="Loading menu">
        {(menu) =>
          menu.length === 0 ? (
            <p className="max-w-xl text-lg">
              Start with a category, such as Starters or Biryani. Then add food items to it. All
              your branches share this menu.
            </p>
          ) : (
            <div className="space-y-14">
              {menu.map((category) => (
                <Category key={category.id} category={category} />
              ))}
            </div>
          )
        }
      </QueryView>
      {adding && <CategoryDialog onClose={() => setAdding(false)} />}
    </>
  );
}

function Category({ category }: { category: MenuCategory }) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const [renaming, setRenaming] = useState(false);
  const { run, pending, error } = useAction();
  return (
    <section aria-label={category.name}>
      <div className="flex flex-wrap items-center justify-between gap-x-8 border-b-2 border-foreground">
        <h2 className="py-1 text-2xl font-bold">{category.name}</h2>
        <div className="flex flex-wrap gap-x-6">
          <ButtonLink
            variant="link"
            href={`/menu/new?category=${category.id}`}
            aria-label={`Add an item to ${category.name}`}
          >
            Add an item
          </ButtonLink>
          <Button
            variant="link"
            aria-label={`Rename ${category.name}`}
            onClick={() => setRenaming(true)}
          >
            Rename
          </Button>
          {category.items.length === 0 && (
            <Button
              variant="link"
              aria-label={`Remove ${category.name}`}
              disabled={pending}
              onClick={() =>
                run(async () => {
                  await client.removeCategory(category.id);
                  await invalidate('menu');
                })
              }
            >
              Remove
            </Button>
          )}
        </div>
      </div>
      <ActionError message={error} />
      {category.items.length === 0 ? (
        <p className="py-4 text-muted-foreground">
          Nothing here yet. Customers won’t see this category until it has an item.
        </p>
      ) : (
        <ul className="divide-y divide-border">
          {category.items.map((item) => (
            <ItemRow key={item.id} item={item} />
          ))}
        </ul>
      )}
      {renaming && <CategoryDialog category={category} onClose={() => setRenaming(false)} />}
    </section>
  );
}

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`;

function ItemRow({ item }: { item: MenuItem }) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const { run, pending, error } = useAction();
  const options = [
    item.variants.length && count(item.variants.length, 'variant'),
    item.addons.length && count(item.addons.length, 'add-on'),
  ].filter(Boolean);

  return (
    <li className="py-3">
      <div className="flex items-start gap-4">
        {item.imageId && <Photo id={item.imageId} alt="" className="size-14 shrink-0 sm:size-16" />}
        <div className="flex min-w-0 flex-1 items-start justify-between gap-x-4">
          <div className="min-w-0">
            <p className="flex items-center gap-2.5">
              <FoodMark type={item.foodType} />
              <ButtonLink variant="link" href={`/menu/${item.id}`} className="min-h-0">
                {item.name}
              </ButtonLink>
            </p>
            <p>
              {formatPaise(item.pricePaise)}
              {options.length > 0 && (
                <span className="text-muted-foreground">, {options.join(', ')}</span>
              )}
            </p>
          </div>
          <Switch
            checked={item.isAvailable}
            label={`${item.name} available`}
            text={item.isAvailable ? 'Available' : 'Sold out'}
            disabled={pending}
            onChange={(isAvailable) =>
              run(async () => {
                await client.updateMenuItem(item.id, { isAvailable });
                await invalidate('menu');
              })
            }
          />
        </div>
      </div>
      <ActionError message={error} />
    </li>
  );
}

function CategoryDialog({ category, onClose }: { category?: MenuCategory; onClose: () => void }) {
  return (
    <Dialog title={category ? `Rename ${category.name}` : 'Add a category'} onClose={onClose}>
      {(close) => <CategoryForm category={category} onDone={close} />}
    </Dialog>
  );
}

function CategoryForm({ category, onDone }: { category?: MenuCategory; onDone: () => void }) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const form = useForm({
    schema: menuCategorySchema,
    initial: { name: category?.name ?? '' },
    onSubmit: async (input) => {
      if (category) await client.renameCategory(category.id, input);
      else await client.createCategory(input);
      await invalidate('menu');
      onDone();
    },
  });
  return (
    <form {...form.formProps} className="mt-5 space-y-5">
      {form.formError && <ProblemNotice message={form.formError} />}
      <TextField label="Category name" {...form.field('name')} />
      <div className="flex items-center gap-6">
        <Button type="submit" disabled={form.pending}>
          {form.pending ? 'Saving' : 'Save category'}
        </Button>
        <Button variant="link" onClick={onDone} disabled={form.pending}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
