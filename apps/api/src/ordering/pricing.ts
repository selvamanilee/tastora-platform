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
  const foodTaxPaise = tax(
    subtotalPaise - discount + packagingFeePaise,
    charges.foodTaxBasisPoints,
  );
  const serviceTaxPaise = tax(deliveryFeePaise + platformFeePaise, charges.serviceTaxBasisPoints);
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
  const extraMeters = Math.max(0, distanceMeters - charges.deliveryIncludedMeters);
  return charges.deliveryBasePaise + Math.ceil(extraMeters / 1000) * charges.deliveryPerKmPaise;
}

/** To the nearest paisa, halves up. */
const tax = (amountPaise: number, basisPoints: number): number =>
  Math.round((amountPaise * basisPoints) / BASIS_POINTS);
