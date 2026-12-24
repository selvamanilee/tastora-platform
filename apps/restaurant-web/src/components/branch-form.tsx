'use client';

import { useApi, useInvalidate } from '@tastora/api-client/react';
import { type BranchInput, branchSchema, parseRupees, toRupeeText } from '@tastora/schemas';
import type { Branch } from '@tastora/types';
import { Button, ProblemNotice, TextField, useForm } from '@tastora/ui';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { BackLink, PageTitle } from './parts';

const toNumber = (text: string) => (text.trim() ? Number(text) : undefined);

export function NewBranch() {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const router = useRouter();
  return (
    <>
      <BackLink href="/branches">All branches</BackLink>
      <PageTitle>Add a branch</PageTitle>
      <BranchForm
        submitLabel="Add branch"
        onSave={async (input) => {
          const branch = await client.createBranch(input);
          await invalidate('branches', 'restaurant');
          // Opening hours come next.
          router.replace(`/branches/${branch.id}`);
        }}
      />
    </>
  );
}

export function BranchForm({
  branch,
  submitLabel,
  onSave,
}: {
  branch?: Branch;
  submitLabel: string;
  onSave: (input: BranchInput) => Promise<void>;
}) {
  const [saved, setSaved] = useState(false);
  const form = useForm({
    schema: branchSchema,
    initial: {
      name: branch?.name ?? '',
      phone: branch?.phone.replace(/^\+91/, '') ?? '',
      addressLine: branch?.addressLine ?? '',
      city: branch?.city ?? '',
      state: branch?.state ?? '',
      pincode: branch?.pincode ?? '',
      latitude: branch ? String(branch.latitude) : '',
      longitude: branch ? String(branch.longitude) : '',
      // Typed in kilometres, stored in metres.
      deliveryRadiusMeters: branch ? String(branch.deliveryRadiusMeters / 1000) : '5',
      // Typed in rupees, stored in paise.
      packagingFeePaise: toRupeeText(branch?.packagingFeePaise ?? 0),
    },
    prepare: (values) => {
      const km = toNumber(values.deliveryRadiusMeters);
      return {
        ...values,
        latitude: toNumber(values.latitude),
        longitude: toNumber(values.longitude),
        deliveryRadiusMeters: km === undefined ? undefined : Math.round(km * 1000),
        packagingFeePaise: parseRupees(values.packagingFeePaise) ?? null,
      };
    },
    onSubmit: async (input) => {
      setSaved(false);
      await onSave(input);
      setSaved(true);
    },
  });

  return (
    <form {...form.formProps} className="max-w-2xl space-y-6">
      {form.formError && <ProblemNotice message={form.formError} />}
      <TextField
        label="Branch name"
        hint="Usually the neighbourhood, such as Indiranagar."
        {...form.field('name')}
      />
      <TextField
        label="Phone"
        hint="Customers and delivery partners can call this number."
        prefix="+91"
        type="tel"
        autoComplete="tel-national"
        {...form.field('phone')}
      />
      <TextField
        label="Street address"
        autoComplete="street-address"
        {...form.field('addressLine')}
      />
      <div className="grid gap-6 sm:grid-cols-3">
        <TextField label="City" autoComplete="address-level2" {...form.field('city')} />
        <TextField label="State" autoComplete="address-level1" {...form.field('state')} />
        <TextField
          label="PIN code"
          inputMode="numeric"
          maxLength={6}
          autoComplete="postal-code"
          {...form.field('pincode')}
        />
      </div>
      <fieldset>
        <legend className="font-semibold">Location on the map</legend>
        <p className="text-muted-foreground">
          Decides who can order from here. Use the button while you’re at the branch, or copy the
          two numbers from a maps app.
        </p>
        <LocateButton
          onLocated={(latitude, longitude) => {
            form.setValue('latitude', latitude);
            form.setValue('longitude', longitude);
          }}
        />
        <div className="mt-4 grid gap-6 sm:grid-cols-2">
          <TextField label="Latitude" inputMode="decimal" {...form.field('latitude')} />
          <TextField label="Longitude" inputMode="decimal" {...form.field('longitude')} />
        </div>
      </fieldset>
      <TextField
        label="Delivery distance"
        className="max-w-60"
        inputMode="decimal"
        action={<span className="pr-3.5 text-muted-foreground">km</span>}
        {...form.field('deliveryRadiusMeters')}
      />
      <TextField
        label="Packaging charge"
        hint="Added once to every order. Enter 0 to charge nothing."
        className="max-w-60"
        inputMode="decimal"
        prefix="₹"
        {...form.field('packagingFeePaise')}
      />
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
        <Button type="submit" disabled={form.pending}>
          {form.pending ? 'Saving' : submitLabel}
        </Button>
        <span role="status">{saved && branch && 'Branch saved'}</span>
      </div>
    </form>
  );
}

function LocateButton({ onLocated }: { onLocated: (latitude: string, longitude: string) => void }) {
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle');
  const locate = () => {
    if (!('geolocation' in navigator)) {
      setState('failed');
      return;
    }
    setState('busy');
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        // Six decimals is about ten centimetres.
        onLocated(coords.latitude.toFixed(6), coords.longitude.toFixed(6));
        setState('idle');
      },
      () => setState('failed'),
      { enableHighAccuracy: true, timeout: 15_000 },
    );
  };
  return (
    <>
      <Button variant="outline" className="mt-3" onClick={locate} disabled={state === 'busy'}>
        {state === 'busy' ? 'Finding you' : 'Use my current location'}
      </Button>
      {state === 'failed' && (
        <p role="alert" className="mt-2">
          We couldn’t get your location. Allow it in your browser, or type the numbers.
        </p>
      )}
    </>
  );
}
