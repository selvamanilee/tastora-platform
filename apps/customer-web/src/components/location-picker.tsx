'use client';

import { ApiError } from '@tastora/api-client';
import { useApi, usePlaces } from '@tastora/api-client/react';
import { MIN_SEARCH_LENGTH } from '@tastora/schemas';
import type { GeoPoint, Place } from '@tastora/types';
import { Button, Dialog, TextField } from '@tastora/ui';
import { type SubmitEvent, useState } from 'react';
import { describePlace } from '@/lib/format';
import { useSettled } from '@/lib/hooks';
import { chooseLocation, roughly } from '@/lib/location';

const FIND_TIMEOUT_MS = 15_000;
const REUSE_POSITION_MS = 5 * 60_000;

const findPosition = () =>
  new Promise<GeoPoint>((resolve, reject) => {
    if (!('geolocation' in navigator)) {
      reject(new Error('This browser can’t share your location. Type your area instead.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve(coords),
      ({ code, PERMISSION_DENIED }) =>
        reject(
          new Error(
            code === PERMISSION_DENIED
              ? 'Your browser isn’t sharing your location. Allow it, or type your area instead.'
              : 'Your device couldn’t find your location. Type your area instead.',
          ),
        ),
      { timeout: FIND_TIMEOUT_MS, maximumAge: REUSE_POSITION_MS },
    );
  });

/** Chooses where to deliver: from the device, or by area name or PIN code. */
export function LocationPicker({ onChosen }: { onChosen?: () => void }) {
  const { client } = useApi();
  const [text, setText] = useState('');
  const [finding, setFinding] = useState(false);
  const [error, setError] = useState<string>();
  const search = useSettled(text.trim());
  const places = usePlaces(search);
  const isSearching = text.trim().length >= MIN_SEARCH_LENGTH;
  const found = isSearching ? places.data : undefined;

  const choose = (point: GeoPoint, label: string) => {
    chooseLocation({ ...point, label });
    onChosen?.();
  };
  const choosePlace = (place: Place) => choose(place, place.name);

  async function useDevice() {
    setFinding(true);
    setError(undefined);
    try {
      const point = roughly(await findPosition());
      const nearest = await client.nearestPlace(point).catch((cause: unknown) => {
        if (cause instanceof ApiError && cause.status === 400) {
          throw new Error('Tastora delivers only in India. Type an area to look around.');
        }
        // The position is enough to find restaurants. Only its name is missing.
        return undefined;
      });
      choose(point, nearest?.name ?? 'Your location');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Something went wrong. Try again.');
    } finally {
      setFinding(false);
    }
  }

  function chooseFirst(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    if (search === text.trim() && found?.[0]) choosePlace(found[0]);
  }

  return (
    <div>
      <Button className="w-full sm:w-auto" onClick={useDevice} disabled={finding}>
        {finding ? 'Finding your location' : 'Use my current location'}
      </Button>
      {error && (
        <p role="alert" className="mt-3 font-semibold text-destructive">
          {error}
        </p>
      )}
      <form onSubmit={chooseFirst} className="mt-5">
        <TextField
          label="Or type your area or PIN code"
          autoComplete="off"
          enterKeyHint="search"
          maxLength={60}
          value={text}
          onChange={(event) => setText(event.target.value)}
          error={isSearching ? places.error?.message : undefined}
        />
      </form>
      {found && found.length > 0 && (
        <ul aria-label="Areas" className="mt-2 divide-y divide-border rounded-md bg-white">
          {found.map((place) => (
            <li key={`${place.pincode}/${place.name}`}>
              <button
                type="button"
                onClick={() => choosePlace(place)}
                className="flex min-h-12 w-full items-baseline justify-between gap-4 rounded-md px-3.5 py-2.5 text-left -outline-offset-3 hover:bg-muted"
              >
                <span>
                  <span className="font-semibold">{place.name}</span>
                  <span className="block text-muted-foreground">{describePlace(place)}</span>
                </span>
                <span className="tabular-nums">{place.pincode}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p role="status" className="mt-2">
        {found?.length === 0 && 'We don’t know that area. Try its PIN code, or a place nearby.'}
      </p>
    </div>
  );
}

export function LocationDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title="Where should we deliver?" onClose={onClose}>
      {(close) => (
        <div className="mt-5">
          <LocationPicker onChosen={close} />
          <Button variant="link" className="mt-2" onClick={close}>
            Cancel
          </Button>
        </div>
      )}
    </Dialog>
  );
}
