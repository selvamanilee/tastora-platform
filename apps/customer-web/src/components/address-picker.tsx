'use client';

import { useAction, useAddresses, useApi, useInvalidate } from '@tastora/api-client/react';
import type { Address } from '@tastora/types';
import { Button, QueryView } from '@tastora/ui';
import { useState } from 'react';
import { AddressForm } from './address-form';

export const describeAddress = ({
  unit,
  street,
  city,
  state,
  pincode,
}: Pick<Address, 'unit' | 'street' | 'city' | 'state' | 'pincode'>): string =>
  `${unit}, ${street}, ${city}, ${state} ${pincode}`;

/** Chooses one of the saved addresses, and adds, edits and removes them. */
export function AddressPicker({
  selectedId,
  onSelect,
}: {
  selectedId: string | undefined;
  onSelect: (id: string | undefined) => void;
}) {
  const { client } = useApi();
  const invalidate = useInvalidate();
  const { run, pending, error } = useAction();
  // `null` adds a new one.
  const [editing, setEditing] = useState<Address | null>();

  const remove = (id: string) =>
    run(async () => {
      await client.removeAddress(id);
      if (id === selectedId) onSelect(undefined);
      await invalidate('addresses');
    });

  return (
    <QueryView query={useAddresses()} loadingLabel="Loading your addresses">
      {(addresses) =>
        editing !== undefined || addresses.length === 0 ? (
          <AddressForm
            key={editing?.id}
            address={editing ?? undefined}
            onSaved={({ id }) => {
              onSelect(id);
              setEditing(undefined);
            }}
            onCancel={addresses.length > 0 ? () => setEditing(undefined) : undefined}
          />
        ) : (
          <>
            <ul className="divide-y divide-border border-y border-border">
              {addresses.map((address) => (
                <li key={address.id} className="py-3">
                  <label className="flex cursor-pointer items-start gap-3">
                    <input
                      type="radio"
                      name="address"
                      checked={address.id === selectedId}
                      onChange={() => onSelect(address.id)}
                      className="mt-1 size-5 shrink-0 accent-leaf"
                    />
                    <span className="min-w-0 break-words">
                      <span className="font-semibold">{address.label}</span>
                      <span className="block">{describeAddress(address)}</span>
                      {address.landmark && (
                        <span className="block text-muted-foreground">{address.landmark}</span>
                      )}
                    </span>
                  </label>
                  <div className="ml-8 flex gap-6">
                    <Button
                      variant="link"
                      aria-label={`Edit ${address.label}`}
                      disabled={pending}
                      onClick={() => setEditing(address)}
                    >
                      Edit
                    </Button>
                    <Button
                      variant="link"
                      aria-label={`Remove ${address.label}`}
                      disabled={pending}
                      onClick={() => remove(address.id)}
                    >
                      Remove
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
            {error && (
              <p role="alert" className="mt-3 font-semibold text-destructive">
                {error}
              </p>
            )}
            <Button variant="outline" className="mt-4" onClick={() => setEditing(null)}>
              Add an address
            </Button>
          </>
        )
      }
    </QueryView>
  );
}
