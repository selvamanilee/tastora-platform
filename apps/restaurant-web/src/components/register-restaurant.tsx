'use client';

import { useApi, useAuth } from '@tastora/api-client/react';
import { createRestaurantSchema } from '@tastora/schemas';
import { Button, ProblemNotice, TextArea, TextField, useForm } from '@tastora/ui';
import { CuisinePicker } from './cuisine-picker';
import { PageTitle } from './parts';

export function RegisterRestaurant() {
  const { client } = useApi();
  const { setUser } = useAuth();
  const form = useForm({
    schema: createRestaurantSchema,
    initial: { name: '', description: '', cuisineIds: [] as string[], fssaiNumber: '', gstin: '' },
    onSubmit: async (input) => {
      await client.registerRestaurant(input);
      // Owning a restaurant opens the rest of the portal.
      setUser(await client.getCurrentUser());
    },
  });

  return (
    <div className="max-w-2xl">
      <PageTitle>Register your restaurant</PageTitle>
      <p className="-mt-4 mb-8 text-lg">
        Start with the basics. You’ll add branches, opening hours, documents and your menu next.
      </p>
      <form {...form.formProps} className="space-y-6">
        {form.formError && <ProblemNotice message={form.formError} />}
        <TextField label="Restaurant name" autoComplete="organization" {...form.field('name')} />
        <TextArea
          label="Description (optional)"
          hint="What you cook, in a sentence or two. Customers see this."
          {...form.field('description')}
        />
        <CuisinePicker
          selected={form.values.cuisineIds}
          error={form.errorFor('cuisineIds')}
          onChange={(ids) => form.setValue('cuisineIds', ids)}
        />
        <TextField
          label="FSSAI licence number"
          hint="The 14 digits on your food safety licence. Customers see this."
          inputMode="numeric"
          maxLength={14}
          {...form.field('fssaiNumber')}
        />
        <TextField
          label="GSTIN (optional)"
          hint="Leave this empty if you aren’t registered for GST."
          maxLength={15}
          autoCapitalize="characters"
          {...form.field('gstin')}
        />
        <Button type="submit" disabled={form.pending}>
          {form.pending ? 'Registering' : 'Register restaurant'}
        </Button>
      </form>
    </div>
  );
}
