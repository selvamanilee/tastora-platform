'use client';

import { useApi, useAuth, useInvalidate } from '@tastora/api-client/react';
import { type DeliveryPartnerInput, deliveryPartnerSchema } from '@tastora/schemas';
import { VEHICLES, type Vehicle } from '@tastora/types';
import { Button, PageTitle, ProblemNotice, SelectField, TextField, useForm } from '@tastora/ui';
import { useState } from 'react';

export const VEHICLE: Record<Vehicle, string> = {
  motorbike: 'Motorbike',
  scooter: 'Scooter',
  bicycle: 'Bicycle',
};

export function StartApplication() {
  const { client } = useApi();
  const { setUser } = useAuth();
  return (
    <>
      <PageTitle>Deliver with Tastora</PageTitle>
      <p className="-mt-4 mb-8 max-w-xl text-lg">
        Start with what you ride. Next you’ll upload your documents, and we’ll check them.
      </p>
      <VehicleForm
        submitLabel="Start application"
        onSave={async (input) => {
          await client.startDelivering(input);
          // Applying opens the rest of the portal.
          setUser(await client.getCurrentUser());
        }}
      />
    </>
  );
}

export function ChangeVehicle({
  vehicle,
  vehicleNumber,
}: {
  vehicle: Vehicle;
  vehicleNumber: string | null;
}) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const [saved, setSaved] = useState(false);
  return (
    <>
      <VehicleForm
        initial={{ vehicle, vehicleNumber: vehicleNumber ?? '' }}
        submitLabel="Save vehicle"
        onSave={async (input) => {
          setSaved(false);
          await client.updateDeliveryProfile(input);
          await invalidate('delivery-profile');
          setSaved(true);
        }}
      />
      <p role="status" className="mt-2">
        {saved && 'Vehicle saved'}
      </p>
    </>
  );
}

function VehicleForm({
  initial = { vehicle: 'motorbike', vehicleNumber: '' },
  submitLabel,
  onSave,
}: {
  initial?: { vehicle: Vehicle; vehicleNumber: string };
  submitLabel: string;
  onSave: (input: DeliveryPartnerInput) => Promise<void>;
}) {
  const form = useForm({ schema: deliveryPartnerSchema, initial, onSubmit: onSave });
  return (
    <form {...form.formProps} className="max-w-md space-y-6">
      {form.formError && <ProblemNotice message={form.formError} />}
      <SelectField label="What do you ride?" {...form.field('vehicle')}>
        {VEHICLES.map((vehicle) => (
          <option key={vehicle} value={vehicle}>
            {VEHICLE[vehicle]}
          </option>
        ))}
      </SelectField>
      {form.values.vehicle !== 'bicycle' && (
        <TextField
          label="Number plate"
          hint="Such as KA01AB1234. Restaurants and customers see this."
          autoCapitalize="characters"
          autoComplete="off"
          maxLength={15}
          {...form.field('vehicleNumber')}
        />
      )}
      <Button type="submit" disabled={form.pending}>
        {form.pending ? 'Saving' : submitLabel}
      </Button>
    </form>
  );
}
