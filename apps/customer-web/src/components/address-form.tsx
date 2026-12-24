'use client';

import { ApiError } from '@tastora/api-client';
import { useApi, useInvalidate, useNearestPlace, usePlaces } from '@tastora/api-client/react';
import { addressSchema } from '@tastora/schemas';
import type { Address, GeoPoint, Place } from '@tastora/types';
import { Button, ProblemNotice, SelectField, Skeleton, TextField, useForm } from '@tastora/ui';
import { useState } from 'react';
import { roughly, useChosenLocation } from '@/lib/location';
import { findPosition } from '@/lib/position';

interface AddressFormProps {
  /** Missing for a new one. */
  address?: Address;
  onSaved: (address: Address) => void;
  onCancel?: () => void;
}

/** A new address starts from the location that was chosen for browsing. */
export function AddressForm({ address, ...props }: AddressFormProps) {
  const { location, point } = useChosenLocation();
  const isNew = !address;
  const nearest = useNearestPlace(isNew && location ? (point as GeoPoint) : undefined);
  if (isNew && (location === undefined || nearest.isLoading)) {
    return <Skeleton className="h-96 w-full" />;
  }
  return <Fields address={address} near={nearest.data} point={location ?? undefined} {...props} />;
}

const toCity = ({ district, name }: Place) => district || name;

function Fields({
  address,
  near,
  point,
  onSaved,
  onCancel,
}: AddressFormProps & { near?: Place; point?: GeoPoint }) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState<string>();
  const start = address ?? (near && point);
  /** Null until there is a PIN code or a position from the device. */
  const [position, setPosition] = useState<GeoPoint | null>(
    start ? { latitude: start.latitude, longitude: start.longitude } : null,
  );
  const [isExact, setExact] = useState(false);
  const form = useForm({
    schema: addressSchema,
    initial: {
      label: address?.label ?? 'Home',
      unit: address?.unit ?? '',
      street: address?.street ?? '',
      landmark: address?.landmark ?? '',
      pincode: address?.pincode ?? near?.pincode ?? '',
      area: near?.name ?? '',
      city: address?.city ?? (near ? toCity(near) : ''),
      state: address?.state ?? near?.state ?? '',
    },
    prepare: ({ area: _, ...values }) => ({ ...values, ...position }),
    onSubmit: async (input) => {
      const saved = address
        ? await client.updateAddress(address.id, input)
        : await client.createAddress(input);
      await invalidate('addresses', 'quote');
      onSaved(saved);
    },
    errorFields: { POSITION_MISMATCH: 'pincode' },
  });
  const { pincode, area } = form.values;
  const isPin = /^[1-9]\d{5}$/.test(pincode.trim());
  const places = usePlaces(isPin ? pincode.trim() : '');
  const areas = (places.data ?? []).filter((place) => place.pincode === pincode.trim());

  const moveTo = (place: Place) => {
    form.setValue('area', place.name);
    form.setValue('city', toCity(place));
    form.setValue('state', place.state);
    setPosition({ latitude: place.latitude, longitude: place.longitude });
    setExact(false);
  };

  async function locate() {
    setLocating(true);
    setLocateError(undefined);
    try {
      const { latitude, longitude } = await findPosition('type your PIN code', true);
      const place = await client.nearestPlace(roughly({ latitude, longitude }));
      form.setValue('pincode', place.pincode);
      moveTo(place);
      setPosition({
        latitude: Number(latitude.toFixed(6)),
        longitude: Number(longitude.toFixed(6)),
      });
      setExact(true);
    } catch (cause) {
      const isElsewhere = cause instanceof ApiError && cause.status === 400;
      setLocateError(
        isElsewhere
          ? 'Tastora delivers only in India. Type the PIN code of the address.'
          : cause instanceof Error
            ? cause.message
            : 'Something went wrong. Try again.',
      );
    } finally {
      setLocating(false);
    }
  }

  const pinField = form.field('pincode');
  return (
    <form {...form.formProps} className="space-y-5">
      {form.formError && <ProblemNotice message={form.formError} />}
      <div>
        <Button variant="outline" onClick={locate} disabled={locating}>
          {locating ? 'Finding you' : 'Use my current location'}
        </Button>
        <p role="status" className="mt-2 text-muted-foreground">
          {isExact && 'We have your exact position. Check the address below.'}
        </p>
        {locateError && (
          <p role="alert" className="font-semibold text-destructive">
            {locateError}
          </p>
        )}
      </div>
      <div className="grid items-start gap-5 sm:grid-cols-2">
        <TextField
          label="PIN code"
          inputMode="numeric"
          maxLength={6}
          autoComplete="postal-code"
          {...pinField}
          error={
            pinField.error ??
            (isPin ? places.error?.message : undefined) ??
            (isPin && places.data && areas.length === 0 && !isExact
              ? 'We don’t know this PIN code. Check it, or use your current location.'
              : undefined)
          }
          onChange={(event) => {
            pinField.onChange(event);
            // The old position belongs to the old PIN code.
            form.setValue('area', '');
            setPosition(null);
            setExact(false);
          }}
        />
        {areas.length > 0 && (
          <SelectField
            label="Nearest area"
            name="latitude"
            value={area}
            // The schema reports the missing position.
            error={
              !position && form.errorFor('latitude') ? 'Choose the area nearest to you.' : undefined
            }
            onChange={(event) => {
              const place = areas.find(({ name }) => name === event.target.value);
              if (place) moveTo(place);
            }}
          >
            {!area && <option value="">{position ? 'As saved' : 'Choose one'}</option>}
            {areas.map(({ name }) => (
              <option key={name}>{name}</option>
            ))}
          </SelectField>
        )}
      </div>
      <TextField
        label="Flat, house or building"
        autoComplete="address-line1"
        maxLength={100}
        {...form.field('unit')}
      />
      <TextField
        label="Street and area"
        autoComplete="address-line2"
        maxLength={200}
        {...form.field('street')}
      />
      <TextField
        label="Landmark, if it helps"
        autoComplete="off"
        maxLength={100}
        {...form.field('landmark')}
      />
      <div className="grid items-start gap-5 sm:grid-cols-2">
        <TextField label="City" autoComplete="address-level2" {...form.field('city')} />
        <TextField label="State" autoComplete="address-level1" {...form.field('state')} />
      </div>
      <TextField
        label="Name for this address"
        hint="Such as Home or Work"
        autoComplete="off"
        maxLength={30}
        {...form.field('label')}
      />
      <div className="flex items-center gap-6">
        <Button type="submit" disabled={form.pending}>
          {form.pending ? 'Saving' : 'Save address'}
        </Button>
        {onCancel && (
          <Button variant="link" onClick={onCancel} disabled={form.pending}>
            Cancel
          </Button>
        )}
      </div>
    </form>
  );
}
