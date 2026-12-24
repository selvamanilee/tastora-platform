import {
  type AdminCuisine,
  type AdminRestaurant,
  type AdminRestaurantSummary,
  type Branch,
  DOCUMENT_STATUSES,
  DOCUMENT_TYPES,
  FOOD_TYPES,
  type MenuCategory,
  type MenuItem,
  type OwnRestaurant,
  type Page,
  type PublicRestaurant,
  type PublicRestaurantSummary,
  RESTAURANT_STATUSES,
  SETUP_STEPS,
  UPLOAD_KINDS,
  UPLOAD_RULES,
  type UploadTicket,
} from '@tastora/types';
import { z } from 'zod';
import { phoneSchema } from './auth';
import { hoursOverlap } from './opening-hours';
import { cuisineSchema } from './platform';

const text = (max: number, required: string) =>
  z.string().trim().min(1, required).max(max, `Use ${max} characters or fewer.`);
const optionalText = (max: number) =>
  z.string().trim().max(max, `Use ${max} characters or fewer.`).default('');

// --- Restaurant ---

const fssaiNumberSchema = z
  .string()
  .trim()
  .regex(/^\d{14}$/, 'Enter the 14-digit number on your FSSAI licence.');

const gstinSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/, 'Enter a 15-character GSTIN.');

const cuisineIdsSchema = z
  .array(z.uuid())
  .min(1, 'Choose at least one cuisine.')
  .max(5, 'Choose up to five cuisines.');

export const createRestaurantSchema = z.strictObject({
  name: text(80, 'Enter the restaurant’s name.'),
  description: optionalText(500),
  cuisineIds: cuisineIdsSchema,
  fssaiNumber: fssaiNumberSchema,
  /** An empty field means not registered. */
  gstin: z.union([z.literal('').transform(() => null), z.null(), gstinSchema]).default(null),
});

export const updateRestaurantSchema = z.strictObject({
  name: createRestaurantSchema.shape.name.optional(),
  description: z.string().trim().max(500, 'Use 500 characters or fewer.').optional(),
  cuisineIds: cuisineIdsSchema.optional(),
  fssaiNumber: fssaiNumberSchema.optional(),
  gstin: createRestaurantSchema.shape.gstin.unwrap().optional(),
});

// --- Branches ---

export const branchSchema = z.strictObject({
  name: text(80, 'Enter a name for this branch.'),
  phone: phoneSchema,
  addressLine: text(200, 'Enter the street address.'),
  city: text(60, 'Enter the city.'),
  state: text(60, 'Enter the state.'),
  pincode: z
    .string()
    .trim()
    .regex(/^[1-9]\d{5}$/, 'Enter a 6-digit PIN code.'),
  // Rough bounds of India: catches swapped and mistyped values.
  latitude: z
    .number('Enter the latitude.')
    .min(6, 'Latitude in India is between 6 and 38.')
    .max(38, 'Latitude in India is between 6 and 38.'),
  longitude: z
    .number('Enter the longitude.')
    .min(68, 'Longitude in India is between 68 and 98.')
    .max(98, 'Longitude in India is between 68 and 98.'),
  deliveryRadiusMeters: z
    .number('Enter a distance.')
    .int()
    .min(500, 'Deliver to at least 0.5 km.')
    .max(20_000, 'Deliver up to 20 km.'),
});

export const updateBranchSchema = branchSchema.extend({ isAcceptingOrders: z.boolean() }).partial();

const openingIntervalSchema = z.object({
  day: z.number().int().min(0).max(6),
  opensAt: z.number('Enter an opening time.').int().min(0).max(1439),
  closesAt: z.number('Enter a closing time.').int().min(1).max(1440),
});

export const setHoursSchema = z.strictObject({
  hours: z
    .array(openingIntervalSchema)
    .max(28)
    .refine((hours) => !hoursOverlap(hours), 'Some of these times overlap.'),
});

export const setHolidaysSchema = z.strictObject({
  holidays: z
    .array(z.iso.date('Choose a date.'))
    .max(60)
    .transform((dates) => [...new Set(dates)].sort()),
});

// --- Menu ---

const paise = z.number('Enter a price.').int().max(10_000_000, 'Enter a price up to ₹1,00,000.');

export const menuCategorySchema = z.strictObject({ name: text(60, 'Enter a category name.') });

export const menuItemSchema = z.strictObject({
  categoryId: z.uuid('Choose a category.'),
  name: text(100, 'Enter the item’s name.'),
  description: optionalText(500),
  foodType: z.enum(FOOD_TYPES, 'Choose veg, egg or non-veg.'),
  pricePaise: paise.min(100, 'Enter a price of at least ₹1.'),
  isAvailable: z.boolean().default(true),
  /** Complete lists. An entry without an id is new; one that is left out is removed. */
  variants: z
    .array(
      z.strictObject({
        id: z.uuid().optional(),
        name: text(60, 'Enter a name.'),
        priceDeltaPaise: paise.min(0),
      }),
    )
    .max(20)
    .default([]),
  addons: z
    .array(
      z.strictObject({
        id: z.uuid().optional(),
        name: text(60, 'Enter a name.'),
        pricePaise: paise.min(0),
        isAvailable: z.boolean().default(true),
      }),
    )
    .max(30)
    .default([]),
});

const { description, isAvailable, variants, addons } = menuItemSchema.shape;
/** Fields that are left out keep their value, so the defaults above must not apply here. */
export const updateMenuItemSchema = menuItemSchema
  .extend({
    description: description.unwrap(),
    isAvailable: isAvailable.unwrap(),
    variants: variants.unwrap(),
    addons: addons.unwrap(),
  })
  .partial();

export const itemAvailabilitySchema = z.strictObject({ isAvailable: z.boolean() });

// --- Uploads ---

export const createUploadSchema = z
  .strictObject({
    kind: z.enum(UPLOAD_KINDS),
    contentType: z.string().max(100),
    sizeBytes: z.number().int().min(1, 'This file is empty.'),
  })
  .superRefine(({ kind, contentType, sizeBytes }, ctx) => {
    const rules = UPLOAD_RULES[kind];
    if (!rules.contentTypes.includes(contentType)) {
      const message =
        kind === 'image' ? 'Use a JPEG, PNG or WebP image.' : 'Use a PDF, JPEG or PNG.';
      ctx.addIssue({ code: 'custom', path: ['contentType'], message });
    }
    if (sizeBytes > rules.maxBytes) {
      const message = `Use a file smaller than ${rules.maxBytes / 1024 / 1024} MB.`;
      ctx.addIssue({ code: 'custom', path: ['sizeBytes'], message });
    }
  });

export const attachImageSchema = z.strictObject({ uploadId: z.uuid() });
export const attachDocumentSchema = z.strictObject({
  uploadId: z.uuid(),
  fileName: text(120, 'The file needs a name.'),
});

// --- Administration ---

export const reasonSchema = z.strictObject({
  reason: text(500, 'Explain why, so the owner can act.'),
});

export const reviewDocumentSchema = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('verified') }),
  z.strictObject({ status: z.literal('rejected'), note: text(300, 'Say what is wrong with it.') }),
]);

export const adminRestaurantListQuerySchema = z.strictObject({
  status: z.enum(RESTAURANT_STATUSES).optional(),
  search: z.string().trim().max(100).default(''),
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const createCuisineSchema = z.strictObject({ name: text(40, 'Enter a name.') });
export const updateCuisineSchema = z
  .strictObject({
    name: text(40, 'Enter a name.'),
    sortOrder: z.number().int().min(0).max(100_000),
    isActive: z.boolean(),
  })
  .partial();

export const publicRestaurantListQuerySchema = z.strictObject({
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(20),
});
export const publicMenuQuerySchema = z.strictObject({ branchId: z.uuid().optional() });

export type CreateRestaurantInput = z.output<typeof createRestaurantSchema>;
export type UpdateRestaurantInput = z.output<typeof updateRestaurantSchema>;
export type BranchInput = z.output<typeof branchSchema>;
export type UpdateBranchInput = z.output<typeof updateBranchSchema>;
export type SetHoursInput = z.output<typeof setHoursSchema>;
export type SetHolidaysInput = z.output<typeof setHolidaysSchema>;
export type MenuCategoryInput = z.output<typeof menuCategorySchema>;
export type MenuItemInput = z.output<typeof menuItemSchema>;
export type UpdateMenuItemInput = z.output<typeof updateMenuItemSchema>;
export type ItemAvailabilityInput = z.output<typeof itemAvailabilitySchema>;
export type CreateUploadInput = z.output<typeof createUploadSchema>;
export type AttachImageInput = z.output<typeof attachImageSchema>;
export type AttachDocumentInput = z.output<typeof attachDocumentSchema>;
export type ReasonInput = z.output<typeof reasonSchema>;
export type ReviewDocumentInput = z.output<typeof reviewDocumentSchema>;
export type AdminRestaurantListQuery = z.output<typeof adminRestaurantListQuerySchema>;
export type CreateCuisineInput = z.output<typeof createCuisineSchema>;
export type UpdateCuisineInput = z.output<typeof updateCuisineSchema>;
export type PublicRestaurantListQuery = z.output<typeof publicRestaurantListQuerySchema>;
export type PublicMenuQuery = z.output<typeof publicMenuQuerySchema>;

// --- Responses ---

const nullableText = z.string().nullable();
const pageOf = <T extends z.ZodType>(item: T) =>
  z.object({
    items: z.array(item),
    page: z.number(),
    pageSize: z.number(),
    total: z.number(),
  });

export const ownRestaurantSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  slug: z.string(),
  description: z.string(),
  status: z.enum(RESTAURANT_STATUSES),
  statusReason: nullableText,
  fssaiNumber: z.string(),
  gstin: nullableText,
  coverImageId: nullableText,
  cuisines: z.array(cuisineSchema),
  documents: z.array(
    z.object({
      id: z.uuid(),
      type: z.enum(DOCUMENT_TYPES),
      fileName: z.string(),
      status: z.enum(DOCUMENT_STATUSES),
      note: nullableText,
      uploadedAt: z.string(),
    }),
  ),
  missing: z.array(z.enum(SETUP_STEPS)),
}) satisfies z.ZodType<OwnRestaurant>;

const branchAddressFields = {
  id: z.uuid(),
  name: z.string(),
  phone: z.string(),
  addressLine: z.string(),
  city: z.string(),
  state: z.string(),
  pincode: z.string(),
  latitude: z.number(),
  longitude: z.number(),
  deliveryRadiusMeters: z.number(),
  hours: z.array(z.object({ day: z.number(), opensAt: z.number(), closesAt: z.number() })),
  holidays: z.array(z.string()),
};

export const branchResponseSchema = z.object({
  ...branchAddressFields,
  isAcceptingOrders: z.boolean(),
  unavailableItemIds: z.array(z.uuid()),
}) satisfies z.ZodType<Branch>;
export const branchListSchema = z.array(branchResponseSchema);

export const menuItemResponseSchema = z.object({
  id: z.uuid(),
  categoryId: z.uuid(),
  name: z.string(),
  description: z.string(),
  foodType: z.enum(FOOD_TYPES),
  pricePaise: z.number(),
  isAvailable: z.boolean(),
  imageId: nullableText,
  variants: z.array(z.object({ id: z.uuid(), name: z.string(), priceDeltaPaise: z.number() })),
  addons: z.array(
    z.object({ id: z.uuid(), name: z.string(), pricePaise: z.number(), isAvailable: z.boolean() }),
  ),
}) satisfies z.ZodType<MenuItem>;

export const menuCategoryResponseSchema = z.object({
  id: z.uuid(),
  name: z.string(),
  items: z.array(menuItemResponseSchema),
}) satisfies z.ZodType<MenuCategory>;
export const menuResponseSchema = z.array(menuCategoryResponseSchema);

export const uploadTicketSchema = z.object({
  uploadId: z.uuid(),
  url: z.url(),
}) satisfies z.ZodType<UploadTicket>;

const publicSummarySchema = z.object({
  id: z.uuid(),
  name: z.string(),
  slug: z.string(),
  description: z.string(),
  coverImageId: nullableText,
  cuisines: z.array(cuisineSchema),
}) satisfies z.ZodType<PublicRestaurantSummary>;
export const publicRestaurantPageSchema = pageOf(publicSummarySchema) satisfies z.ZodType<
  Page<PublicRestaurantSummary>
>;
export const publicRestaurantSchema = publicSummarySchema.extend({
  fssaiNumber: z.string(),
  branches: z.array(z.object({ ...branchAddressFields, isOpen: z.boolean() })),
}) satisfies z.ZodType<PublicRestaurant>;

export const adminRestaurantPageSchema = pageOf(
  z.object({
    id: z.uuid(),
    name: z.string(),
    status: z.enum(RESTAURANT_STATUSES),
    ownerName: nullableText,
    ownerContact: nullableText,
    submittedAt: nullableText,
    createdAt: z.string(),
  }),
) satisfies z.ZodType<Page<AdminRestaurantSummary>>;

export const adminRestaurantSchema = ownRestaurantSchema.extend({
  owner: z.object({
    id: z.uuid(),
    name: nullableText,
    email: nullableText,
    phone: nullableText,
  }),
  submittedAt: nullableText,
  branches: branchListSchema,
  menu: menuResponseSchema,
}) satisfies z.ZodType<AdminRestaurant>;

export const documentLinkSchema = z.object({ url: z.url() });

export const adminCuisineSchema = cuisineSchema.extend({
  sortOrder: z.number(),
  isActive: z.boolean(),
}) satisfies z.ZodType<AdminCuisine>;
export const adminCuisineListSchema = z.array(adminCuisineSchema);
