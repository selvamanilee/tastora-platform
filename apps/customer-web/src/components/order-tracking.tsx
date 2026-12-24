'use client';

import { useTracking } from '@tastora/api-client/react';
import { formatMeters, metersBetween } from '@tastora/schemas';
import type { Order, RiderLocation, Tracking } from '@tastora/types';
import { ButtonLink } from '@tastora/ui';
import { formatTime } from '@/lib/format';

/** Who brings the food, where they are, and the code that proves it arrived. */
export function OrderTracking({ order }: { order: Order }) {
  const isOnTheWay = order.status === 'picked_up';
  const { data } = useTracking(order.id, isOnTheWay);
  // The order above already says how it is going, so nothing is lost without this.
  if (!data) return null;
  const { rider, code, location } = data;
  if (!rider) {
    return order.status === 'ready' ? (
      <p className="mt-6">We’re finding someone to bring it to you.</p>
    ) : null;
  }
  const vehicle = rider.vehicleNumber
    ? `${VEHICLE[rider.vehicle]} ${rider.vehicleNumber}`
    : VEHICLE[rider.vehicle];
  return (
    <section
      aria-labelledby="rider"
      className="mt-6 max-w-3xl rounded-md border-2 border-turmeric p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-x-10 gap-y-4">
        <div>
          <h2 id="rider" className="text-2xl font-bold">
            {rider.name ?? 'Our delivery partner'}{' '}
            {isOnTheWay ? 'is bringing your food' : 'will collect your food'}
          </h2>
          <p>{vehicle}</p>
          {rider.phone && (
            <ButtonLink href={`tel:${rider.phone}`} variant="outline" className="mt-3">
              Call {rider.name ?? 'them'}
            </ButtonLink>
          )}
        </div>
        {code && (
          <p>
            Your delivery code
            <span className="display-type mt-1 block text-5xl tracking-[0.08em] tabular-nums">
              {code}
            </span>
            <span className="block max-w-56 text-muted-foreground">
              Say it only when you have the food.
            </span>
          </p>
        )}
      </div>
      {isOnTheWay && <Route tracking={data} location={location} />}
    </section>
  );
}

const VEHICLE = { bicycle: 'Bicycle', motorbike: 'Motorbike', scooter: 'Scooter' };

/** How much of the way is left, in a straight line. */
function Route({
  tracking: { restaurant, destination },
  location,
}: {
  tracking: Tracking;
  location: RiderLocation | null;
}) {
  if (!location) return <p className="mt-5">You’ll see where they are here in a moment.</p>;
  const left = metersBetween(location, destination);
  const whole = Math.max(left, metersBetween(restaurant, destination), 1);
  const done = Math.round((1 - left / whole) * 100);
  const { latitude, longitude } = location;
  return (
    <div className="mt-6">
      <div aria-hidden className="relative mx-2 h-6">
        <span className="absolute inset-x-0 top-2.5 h-1 rounded-full bg-steel" />
        <span
          className="absolute top-2.5 left-0 h-1 rounded-full bg-leaf transition-[width] duration-700 motion-reduce:transition-none"
          style={{ width: `${done}%` }}
        />
        <span
          className="absolute top-0 size-6 -translate-x-1/2 rounded-full border-4 border-leaf bg-turmeric transition-[left] duration-700 motion-reduce:transition-none"
          style={{ left: `${done}%` }}
        />
      </div>
      <div aria-hidden className="mt-1 flex justify-between text-muted-foreground">
        <span>Restaurant</span>
        <span>You</span>
      </div>
      <p className="mt-3">
        <span className="font-semibold">{formatMeters(left)} away</span> in a straight line at{' '}
        {formatTime(location.at)}.{' '}
        <a
          href={`https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=16/${latitude}/${longitude}`}
          target="_blank"
          rel="noreferrer"
          className="font-semibold underline underline-offset-4"
        >
          See it on a map
        </a>
      </p>
    </div>
  );
}
