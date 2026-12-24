import type { Bill, Charges } from '@tastora/types';

const BASIS_POINTS = 10_000;

/** Every amount is whole paise, so nothing is lost to rounding except in tax. */
export function priceOrder({
  subtotalPaise,
  discountPaise,
  packagingFeePaise,
  distanceMeters,
  charges,
}: {
  subtotalPaise: number;
  discountPaise: number;
  packagingFeePaise: number;
  distanceMeters: number;
  charges: Charges;
}): Bill {
  // A discount pays for food only, and never gives money back.
  const discount = Math.min(discountPaise, subtotalPaise);
  const deliveryFeePaise = deliveryFee(distanceMeters, charges);
  const { platformFeePaise } = charges;
  const foodTaxPaise = shareOf(
    subtotalPaise - discount + packagingFeePaise,
    charges.foodTaxBasisPoints,
  );
  const serviceTaxPaise = shareOf(
    deliveryFeePaise + platformFeePaise,
    charges.serviceTaxBasisPoints,
  );
  return {
    subtotalPaise,
    discountPaise: discount,
    packagingFeePaise,
    deliveryFeePaise,
    platformFeePaise,
    foodTaxPaise,
    serviceTaxPaise,
    totalPaise:
      subtotalPaise -
      discount +
      packagingFeePaise +
      deliveryFeePaise +
      platformFeePaise +
      foodTaxPaise +
      serviceTaxPaise,
  };
}

function deliveryFee(distanceMeters: number, charges: Charges): number {
  return byDistance(distanceMeters, {
    basePaise: charges.deliveryBasePaise,
    includedMeters: charges.deliveryIncludedMeters,
    perKmPaise: charges.deliveryPerKmPaise,
  });
}

/** A base amount, and more for each kilometre started after what it covers. */
export function byDistance(
  meters: number,
  rate: { basePaise: number; includedMeters: number; perKmPaise: number },
): number {
  const extraMeters = Math.max(0, meters - rate.includedMeters);
  return rate.basePaise + Math.ceil(extraMeters / 1000) * rate.perKmPaise;
}

/** To the nearest paisa, halves up. */
export const shareOf = (amountPaise: number, basisPoints: number): number =>
  Math.round((amountPaise * basisPoints) / BASIS_POINTS);
