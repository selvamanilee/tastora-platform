import {
  type AdminDeliveryPartner,
  type AdminDeliveryPartnerSummary,
  type CurrentJob,
  DELIVERY_DOCUMENT_TYPES,
  type DeliveryPay,
  type DeliveryRecord,
  DOCUMENT_STATUSES,
  type Earnings,
  ORDER_STATUSES,
  type OwnDeliveryPartner,
  type PartnerAccount,
  TRANSFER_KINDS,
  type Page,
  RESTAURANT_STATUSES,
  type RiderLocation,
  type Tracking,
  UNDELIVERED_REASONS,
  VEHICLES,
} from '@tastora/types';
import { z } from 'zod';
import { nullableText, pageFields, pageOf } from './fields';

// --- Requests ---

const vehicleNumber = z
  .string()
  .trim()
  .toUpperCase()
  .transform((value) => value.replace(/[\s-]/g, ''));

/** KA01AB1234, or 22BH1234AA for the Bharat series. */
const NUMBER_PLATE = /^([A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}|\d{2}BH\d{4}[A-Z]{1,2})$/;

export const deliveryPartnerSchema = z
  .strictObject({
    vehicle: z.enum(VEHICLES, 'Choose what you ride.'),
    vehicleNumber: vehicleNumber.default(''),
  })
  .superRefine(({ vehicle, vehicleNumber: value }, ctx) => {
    if (vehicle !== 'bicycle' && !NUMBER_PLATE.test(value)) {
      ctx.addIssue({
        code: 'custom',
        path: ['vehicleNumber'],
        message: 'Enter the number on your plate, such as KA01AB1234.',
      });
    }
  })
  .transform(({ vehicle, vehicleNumber: value }) => ({
    vehicle,
    vehicleNumber: vehicle === 'bicycle' ? null : value,
  }));

export const availabilitySchema = z.strictObject({ isOnline: z.boolean() });
export const riderLocationInputSchema = z.strictObject({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});
export const completeDeliverySchema = z.strictObject({
  code: z
    .string()
    .trim()
    .regex(/^\d{4}$/, 'Enter the 4 digits the customer sees.'),
});
export const failDeliverySchema = z.strictObject({
  reason: z.enum(UNDELIVERED_REASONS, 'Choose what happened.'),
});
export const deliveryHistoryQuerySchema = z.strictObject(pageFields);

const amount = z
  .number('Enter an amount, or 0.')
  .int()
  .min(0, 'Enter an amount, or 0.')
  .max(100_000, 'Enter up to ₹1,000.');
export const deliveryPaySchema = z.strictObject({
  payBasePaise: amount,
  payIncludedMeters: z
    .number('Enter a distance, or 0.')
    .int()
    .min(0, 'Enter a distance, or 0.')
    .max(50_000, 'Enter up to 50 km.'),
  payPerKmPaise: amount,
}) satisfies z.ZodType<DeliveryPay>;

export const adminDeliveryPartnerListQuerySchema = z.strictObject({
  status: z.enum(RESTAURANT_STATUSES).optional(),
  search: z.string().trim().max(100).default(''),
  ...pageFields,
});

/** What a browser sends over Socket.IO to follow an order. */
export const startLiveSchema = z.strictObject({ accessToken: z.string().max(2000) });
export const trackOrderSchema = z.strictObject({
  orderId: z.uuid(),
  accessToken: z.string().max(2000),
});

export type DeliveryPartnerInput = z.output<typeof deliveryPartnerSchema>;
export type AvailabilityInput = z.output<typeof availabilitySchema>;
export type RiderLocationInput = z.output<typeof riderLocationInputSchema>;
export type CompleteDeliveryInput = z.output<typeof completeDeliverySchema>;
export type FailDeliveryInput = z.output<typeof failDeliverySchema>;
export type DeliveryHistoryQuery = z.output<typeof deliveryHistoryQuerySchema>;
export type AdminDeliveryPartnerListQuery = z.output<typeof adminDeliveryPartnerListQuerySchema>;

// --- Responses ---

export const ownDeliveryPartnerSchema = z.object({
  id: z.uuid(),
  status: z.enum(RESTAURANT_STATUSES),
  statusReason: nullableText,
  vehicle: z.enum(VEHICLES),
  vehicleNumber: nullableText,
  documents: z.array(
    z.object({
      id: z.uuid(),
      type: z.enum(DELIVERY_DOCUMENT_TYPES),
      fileName: z.string(),
      status: z.enum(DOCUMENT_STATUSES),
      note: nullableText,
      uploadedAt: z.string(),
    }),
  ),
  missing: z.array(z.enum(DELIVERY_DOCUMENT_TYPES)),
  isOnline: z.boolean(),
}) satisfies z.ZodType<OwnDeliveryPartner>;

const pointFields = { latitude: z.number(), longitude: z.number() };
const stopFields = { ...pointFields, address: z.string() };

export const currentJobSchema = z.object({
  job: z
    .object({
      id: z.uuid(),
      status: z.enum(['offered', 'accepted', 'picked_up']),
      expiresAt: nullableText,
      orderNumber: z.number(),
      orderStatus: z.enum(ORDER_STATUSES),
      readyBy: nullableText,
      payPaise: z.number(),
      distanceMeters: z.number(),
      collectPaise: z.number(),
      dishes: z.array(z.object({ name: z.string(), quantity: z.number() })),
      restaurant: z.object({
        ...stopFields,
        name: z.string(),
        branchName: z.string(),
        phone: z.string(),
      }),
      area: z.string(),
      customer: z
        .object({
          ...stopFields,
          name: nullableText,
          instructions: z.string(),
          phone: nullableText,
        })
        .nullable(),
    })
    .nullable(),
}) satisfies z.ZodType<CurrentJob>;

export const deliveryHistorySchema = pageOf(
  z.object({
    id: z.uuid(),
    orderNumber: z.number(),
    restaurantName: z.string(),
    branchName: z.string(),
    status: z.enum(['delivered', 'undelivered']),
    endedAt: z.string(),
    distanceMeters: z.number(),
    payPaise: z.number(),
    collectedPaise: z.number(),
  }),
) satisfies z.ZodType<Page<DeliveryRecord>>;

const earnedSchema = z.object({
  payPaise: z.number(),
  deliveries: z.number(),
  collectedPaise: z.number(),
});
export const partnerAccountSchema = z.object({
  balancePaise: z.number(),
  transfers: z.array(
    z.object({
      id: z.uuid(),
      kind: z.enum(TRANSFER_KINDS),
      amountPaise: z.number(),
      reference: z.string(),
      createdAt: z.string(),
    }),
  ),
}) satisfies z.ZodType<PartnerAccount>;
export const earningsSchema = z.object({
  today: earnedSchema,
  thisWeek: earnedSchema,
  allTime: earnedSchema,
  account: partnerAccountSchema,
}) satisfies z.ZodType<Earnings>;

export const riderFields = {
  name: nullableText,
  vehicle: z.enum(VEHICLES),
  vehicleNumber: nullableText,
};
export const riderLocationSchema = z.object({
  ...pointFields,
  at: z.string(),
}) satisfies z.ZodType<RiderLocation>;
export const trackingSchema = z.object({
  status: z.enum(ORDER_STATUSES),
  rider: z.object({ ...riderFields, phone: nullableText }).nullable(),
  code: nullableText,
  location: riderLocationSchema.nullable(),
  restaurant: z.object(pointFields),
  destination: z.object(pointFields),
}) satisfies z.ZodType<Tracking>;

export const adminDeliveryPartnerPageSchema = pageOf(
  z.object({
    id: z.uuid(),
    name: nullableText,
    contact: nullableText,
    vehicle: z.enum(VEHICLES),
    status: z.enum(RESTAURANT_STATUSES),
    isOnline: z.boolean(),
    submittedAt: nullableText,
    createdAt: z.string(),
  }),
) satisfies z.ZodType<Page<AdminDeliveryPartnerSummary>>;

export const adminDeliveryPartnerSchema = ownDeliveryPartnerSchema.extend({
  person: z.object({
    id: z.uuid(),
    name: nullableText,
    email: nullableText,
    phone: nullableText,
  }),
  submittedAt: nullableText,
  earned: earnedSchema,
  account: partnerAccountSchema,
}) satisfies z.ZodType<AdminDeliveryPartner>;
