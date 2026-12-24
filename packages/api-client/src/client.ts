import {
  type AcceptOrderInput,
  type AddCartItemInput,
  type AddressInput,
  addressListSchema,
  addressResponseSchema,
  adminCuisineListSchema,
  adminCuisineSchema,
  type AdminDeliveryPartnerListQuery,
  adminDeliveryPartnerPageSchema,
  adminDeliveryPartnerSchema,
  type AdminPaymentListQuery,
  adminPaymentPageSchema,
  adminPaymentSchema,
  type AdminRefundListQuery,
  adminRefundPageSchema,
  type AdminRestaurantListQuery,
  adminRestaurantPageSchema,
  adminRestaurantSchema,
  apiErrorSchema,
  authResultSchema,
  type AvailabilityInput,
  type BranchInput,
  branchListSchema,
  branchResponseSchema,
  type ChargesInput,
  chargesSchema,
  type CheckoutInput,
  type CompleteDeliveryInput,
  type CouponListQuery,
  couponPageSchema,
  couponSchema,
  type CreateCouponInput,
  type CreateCuisineInput,
  type CreatePaymentInput,
  type CreateRestaurantInput,
  type CreateTicketInput,
  createUploadSchema,
  cuisineListSchema,
  currentCartSchema,
  currentJobSchema,
  currentUserSchema,
  type DayRangeInput,
  type DeliveryHistoryQuery,
  deliveryHistorySchema,
  type DeliveryPartnerInput,
  deliveryPaySchema,
  dishPageSchema,
  type DishSearchQuery,
  documentLinkSchema,
  earningsSchema,
  type FailDeliveryInput,
  type LocationQuery,
  type LoginInput,
  type MenuCategoryInput,
  menuCategoryResponseSchema,
  type MenuItemInput,
  menuItemResponseSchema,
  menuResponseSchema,
  type NearestPlaceQuery,
  notificationListSchema,
  type OrderListQuery,
  orderPageSchema,
  orderSchema,
  otpSentSchema,
  ownDeliveryPartnerSchema,
  ownRestaurantSchema,
  ownReviewSchema,
  type OwnSettlementListQuery,
  type PaymentSettingsInput,
  paymentSettingsSchema,
  paymentStartSchema,
  placeListSchema,
  placeSchema,
  platformStatusSchema,
  publicRestaurantListSchema,
  publicRestaurantPageSchema,
  publicRestaurantSchema,
  quoteResponseSchema,
  type ReasonInput,
  type ReconcileInput,
  type ReconciliationListQuery,
  reconciliationPageSchema,
  reconciliationSchema,
  type RefundInput,
  type RegisterInput,
  reorderedSchema,
  type ReorderInput,
  restaurantAccountSchema,
  restaurantAnalyticsSchema,
  type RestaurantListQuery,
  type RestaurantOrderListQuery,
  restaurantOrderPageSchema,
  restaurantOrderSchema,
  type ReviewDocumentInput,
  type ReviewInput,
  type ReviewPageQuery,
  reviewPageSchema,
  type RiderLocationInput,
  type SendOtpInput,
  type SendEmailCodeInput,
  type ConfirmEmailInput,
  type ContactSettingsInput,
  contactSettingsSchema,
  type PushDeviceInput,
  sessionListSchema,
  type SetHolidaysInput,
  type SetHoursInput,
  type SetRolesInput,
  settlementPageSchema,
  settlementSchema,
  type StopOrderInput,
  type SuggestionsQuery,
  suggestionsSchema,
  type TicketListQuery,
  ticketPageSchema,
  type TicketReplyInput,
  ticketSchema,
  trackingSchema,
  type UpdateBranchInput,
  type UpdateCuisineInput,
  type UpdateMenuItemInput,
  type UpdateProfileInput,
  type UpdateRestaurantInput,
  uploadTicketSchema,
  type UserListQuery,
  userPageSchema,
  userSummarySchema,
  type VerifyOtpInput,
  type VerifyPaymentInput,
} from '@tastora/schemas';
import {
  APP_HEADER,
  type AppName,
  type AuthResult,
  type CurrentUser,
  type DeliveryDocumentType,
  type DeliveryPay,
  type DocumentType,
  type KitchenStep,
  type UploadKind,
} from '@tastora/types';
import { z } from 'zod';
import { adminMethods } from './admin-client';
import { toQuery } from './query';

const TIMEOUT_MS = 10_000;
/** A year of records takes a while to write. */
const REPORT_TIMEOUT_MS = 60_000;
/** Long enough for the largest file on a slow phone connection. */
const UPLOAD_TIMEOUT_MS = 5 * 60_000;

export class ApiError extends Error {
  constructor(
    /** An API error code, or `UNREACHABLE` / `BAD_RESPONSE` when no usable answer arrived. */
    readonly code: string,
    message: string,
    readonly status?: number,
    readonly details: string[] = [],
    readonly requestId?: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'ApiError';
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

interface RequestOptions<T> {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  schema: z.ZodType<T>;
  signal?: AbortSignal;
  /** The answer is text for people, not JSON. */
  isText?: boolean;
}

const nothing = z.undefined();

export type ApiClient = ReturnType<typeof createApiClient>;

/**
 * Talks to the API on behalf of one app. The access token lives only in this closure; the refresh
 * token is a cookie that scripts cannot read.
 */
export function createApiClient(baseUrl: string, app: AppName) {
  let accessToken: string | undefined;
  let refreshing: Promise<CurrentUser> | undefined;
  let onSessionEnded = () => {};

  async function send<T>(path: string, options: RequestOptions<T>): Promise<T> {
    const { method = 'GET', body, schema, signal, isText = false } = options;
    const timeout = AbortSignal.timeout(isText ? REPORT_TIMEOUT_MS : TIMEOUT_MS);
    let response: Response;
    let text: string;
    try {
      response = await fetch(new URL(`/api/v1${path}`, baseUrl), {
        method,
        // Sends and stores the refresh cookie, which lives on the API's own host.
        credentials: 'include',
        headers: {
          accept: isText ? 'text/csv, application/json' : 'application/json',
          [APP_HEADER]: app,
          ...(body !== undefined && { 'content-type': 'application/json' }),
          ...(accessToken && { authorization: `Bearer ${accessToken}` }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
      text = await response.text();
    } catch (cause) {
      if (signal?.aborted) throw cause;
      throw new ApiError(
        'UNREACHABLE',
        'We can’t reach Tastora. Check your connection and try again.',
        undefined,
        [],
        undefined,
        { cause },
      );
    }

    const json = parseJson(text);
    if (!response.ok) {
      const parsed = apiErrorSchema.safeParse(json);
      if (parsed.success) {
        const { code, message, details, requestId } = parsed.data.error;
        throw new ApiError(code, message, response.status, details, requestId);
      }
    } else {
      const parsed = schema.safeParse(isText ? text : json);
      if (parsed.success) return parsed.data;
    }
    throw new ApiError(
      'BAD_RESPONSE',
      'Tastora sent an answer this page can’t read. Reload to try again.',
      response.status,
    );
  }

  /** Like `send`, but renews an expired access token once and tries again. */
  async function sendAsUser<T>(path: string, options: RequestOptions<T>): Promise<T> {
    try {
      return await send(path, options);
    } catch (error) {
      if (!(error instanceof ApiError) || error.code !== 'UNAUTHENTICATED') throw error;
    }
    await restoreSession();
    return send(path, options);
  }

  const keep = ({ accessToken: token, user }: AuthResult): CurrentUser => {
    accessToken = token;
    return user;
  };

  /**
   * Gets a new access token from the refresh cookie. Callers share one request, because each
   * refresh token works once.
   */
  function restoreSession(): Promise<CurrentUser> {
    refreshing ??= send('/auth/refresh', { method: 'POST', schema: authResultSchema })
      .then(keep)
      .catch((error: unknown) => {
        if (error instanceof ApiError && error.status === 401) {
          accessToken = undefined;
          onSessionEnded();
        }
        throw error;
      })
      .finally(() => {
        refreshing = undefined;
      });
    return refreshing;
  }

  /** Sends a file to the storage and returns the id that attaches it to something. */
  async function upload(kind: UploadKind, file: File): Promise<string> {
    const input = { kind, contentType: file.type, sizeBytes: file.size };
    const checked = createUploadSchema.safeParse(input);
    if (!checked.success) throw new ApiError('INVALID_FILE', checked.error.issues[0]!.message);

    const { url, uploadId } = await sendAsUser('/uploads', {
      method: 'POST',
      body: input,
      schema: uploadTicketSchema,
    });
    let stored = false;
    try {
      const response = await fetch(url, {
        method: 'PUT',
        body: file,
        headers: { 'content-type': file.type },
        signal: AbortSignal.timeout(UPLOAD_TIMEOUT_MS),
      });
      stored = response.ok;
    } catch {
      // Reported below, like a refusal.
    }
    if (!stored) {
      throw new ApiError(
        'UPLOAD_FAILED',
        'The file didn’t upload. Check your connection and try again.',
      );
    }
    return uploadId;
  }

  const save = <T>(
    method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    schema: z.ZodType<T>,
    body?: unknown,
  ) => sendAsUser(path, { method, schema, body });

  const adminPartner = (id: string, action: string, input?: unknown) =>
    save('POST', `/admin/delivery-partners/${id}/${action}`, adminDeliveryPartnerSchema, input);
  const jobStep = (id: string, step: string, input?: unknown) =>
    save('POST', `/delivery/jobs/${id}/${step}`, currentJobSchema, input);

  const signInWith = async (path: string, body: unknown) =>
    keep(await send(path, { method: 'POST', body, schema: authResultSchema }));

  const admin = adminMethods({
    get: (path, schema, signal) => sendAsUser(path, { schema, signal }),
    save,
    getText: (path) => sendAsUser(path, { schema: z.string(), isText: true }),
  });

  return {
    ...admin,

    /** For Socket.IO, which has no headers for it. Any request above keeps it fresh. */
    getAccessToken: () => accessToken,

    getStatus: (signal?: AbortSignal) =>
      send('/health/status', { schema: platformStatusSchema, signal }),
    listCuisines: (signal?: AbortSignal) =>
      send('/cuisines', { schema: cuisineListSchema, signal }),

    searchPlaces: (search: string, signal?: AbortSignal) =>
      send(`/places${toQuery({ search })}`, { schema: placeListSchema, signal }),
    nearestPlace: (point: NearestPlaceQuery, signal?: AbortSignal) =>
      send(`/places/nearest${toQuery({ ...point })}`, { schema: placeSchema, signal }),
    listRestaurants: (query: RestaurantListQuery, signal?: AbortSignal) =>
      send(`/restaurants${toQuery(query)}`, { schema: publicRestaurantPageSchema, signal }),
    getPublicRestaurant: (idOrSlug: string, location: LocationQuery, signal?: AbortSignal) =>
      send(`/restaurants/${encodeURIComponent(idOrSlug)}${toQuery(location)}`, {
        schema: publicRestaurantSchema,
        signal,
      }),
    getPublicMenu: (id: string, branchId: string, signal?: AbortSignal) =>
      send(`/restaurants/${id}/menu${toQuery({ branchId })}`, {
        schema: menuResponseSchema,
        signal,
      }),
    searchDishes: (query: DishSearchQuery, signal?: AbortSignal) =>
      send(`/search/dishes${toQuery(query)}`, { schema: dishPageSchema, signal }),
    suggest: (query: SuggestionsQuery, signal?: AbortSignal) =>
      send(`/search/suggestions${toQuery(query)}`, { schema: suggestionsSchema, signal }),
    listReviews: (restaurantId: string, query: ReviewPageQuery, signal?: AbortSignal) =>
      send(`/restaurants/${restaurantId}/reviews${toQuery(query)}`, {
        schema: reviewPageSchema,
        signal,
      }),

    getOwnReview: (restaurantId: string, signal?: AbortSignal) =>
      sendAsUser(`/restaurants/${restaurantId}/my-review`, { schema: ownReviewSchema, signal }),
    saveReview: (restaurantId: string, input: ReviewInput) =>
      save('PUT', `/restaurants/${restaurantId}/my-review`, ownReviewSchema, input),
    removeReview: (restaurantId: string) =>
      save('DELETE', `/restaurants/${restaurantId}/my-review`, nothing),
    listFavourites: (location: LocationQuery, signal?: AbortSignal) =>
      sendAsUser(`/favourites${toQuery(location)}`, { schema: publicRestaurantListSchema, signal }),
    setFavourite: (restaurantId: string, isFavourite: boolean) =>
      save(isFavourite ? 'PUT' : 'DELETE', `/favourites/${restaurantId}`, nothing),

    getCart: (signal?: AbortSignal) => sendAsUser('/cart', { schema: currentCartSchema, signal }),
    addCartItem: (input: AddCartItemInput) => save('POST', '/cart/items', currentCartSchema, input),
    setCartQuantity: (id: string, quantity: number) =>
      save('PATCH', `/cart/items/${id}`, currentCartSchema, { quantity }),
    removeCartItem: (id: string) => save('DELETE', `/cart/items/${id}`, currentCartSchema),
    applyCoupon: (code: string) => save('PUT', '/cart/coupon', currentCartSchema, { code }),
    removeCoupon: () => save('DELETE', '/cart/coupon', currentCartSchema),
    listAddresses: (signal?: AbortSignal) =>
      sendAsUser('/addresses', { schema: addressListSchema, signal }),
    createAddress: (input: AddressInput) =>
      save('POST', '/addresses', addressResponseSchema, input),
    updateAddress: (id: string, input: AddressInput) =>
      save('PUT', `/addresses/${id}`, addressResponseSchema, input),
    removeAddress: (id: string) => save('DELETE', `/addresses/${id}`, nothing),
    getQuote: (addressId: string, signal?: AbortSignal) =>
      sendAsUser('/checkout/quote', {
        method: 'POST',
        body: { addressId },
        schema: quoteResponseSchema,
        signal,
      }),
    checkout: (input: CheckoutInput) => save('POST', '/checkout', orderSchema, input),
    getOrder: (id: string, signal?: AbortSignal) =>
      sendAsUser(`/orders/${id}`, { schema: orderSchema, signal }),
    listOrders: (query: OrderListQuery, signal?: AbortSignal) =>
      sendAsUser(`/orders${toQuery(query)}`, { schema: orderPageSchema, signal }),
    cancelOrder: (id: string) => save('POST', `/orders/${id}/cancel`, orderSchema),
    reorder: (id: string, input: ReorderInput) =>
      save('POST', `/orders/${id}/reorder`, reorderedSchema, input),
    listNotifications: (signal?: AbortSignal) =>
      sendAsUser('/notifications', { schema: notificationListSchema, signal }),
    readNotifications: (until: string) =>
      save('POST', '/notifications/read', notificationListSchema, { until }),
    getContactSettings: (signal?: AbortSignal) =>
      sendAsUser('/notifications/settings', { schema: contactSettingsSchema, signal }),
    updateContactSettings: (input: ContactSettingsInput) =>
      save('PATCH', '/notifications/settings', contactSettingsSchema, input),
    addPushDevice: (input: PushDeviceInput) =>
      save('POST', '/notifications/devices', nothing, input),
    removePushDevice: (endpoint: string) =>
      save('DELETE', '/notifications/devices', nothing, { endpoint }),
    listTickets: (query: TicketListQuery, signal?: AbortSignal) =>
      sendAsUser(`/support/tickets${toQuery(query)}`, { schema: ticketPageSchema, signal }),
    getTicket: (id: string, signal?: AbortSignal) =>
      sendAsUser(`/support/tickets/${id}`, { schema: ticketSchema, signal }),
    createTicket: (input: CreateTicketInput) =>
      save('POST', '/support/tickets', ticketSchema, input),
    replyToTicket: (id: string, input: TicketReplyInput) =>
      save('POST', `/support/tickets/${id}/messages`, ticketSchema, input),
    readTicket: (id: string) => save('POST', `/support/tickets/${id}/read`, nothing),
    createPayment: (input: CreatePaymentInput) =>
      save('POST', '/payments/create', paymentStartSchema, input),
    verifyPayment: (input: VerifyPaymentInput) =>
      save('POST', '/payments/verify', orderSchema, input),

    register: (input: RegisterInput) => signInWith('/auth/register', input),
    login: (input: LoginInput) => signInWith('/auth/login', input),
    verifyOtp: (input: VerifyOtpInput) => signInWith('/auth/verify-otp', input),
    sendOtp: (input: SendOtpInput) =>
      send('/auth/send-otp', { method: 'POST', body: input, schema: otpSentSchema }),
    restoreSession,
    logout: async () => {
      await send('/auth/logout', { method: 'POST', schema: nothing });
      accessToken = undefined;
    },
    /** Called when the server says the session is over. */
    setSessionEndedHandler: (handler: () => void) => {
      onSessionEnded = handler;
    },

    getCurrentUser: () => sendAsUser('/auth/me', { schema: currentUserSchema }),
    updateProfile: (input: UpdateProfileInput) =>
      sendAsUser('/auth/me', { method: 'PATCH', body: input, schema: currentUserSchema }),
    linkPhone: (input: VerifyOtpInput) =>
      sendAsUser('/auth/me/phone', { method: 'PUT', body: input, schema: currentUserSchema }),
    sendEmailCode: (input: SendEmailCodeInput) =>
      save('POST', '/auth/me/email-code', otpSentSchema, input),
    confirmEmail: (input: ConfirmEmailInput) =>
      save('PUT', '/auth/me/email', currentUserSchema, input),
    listSessions: (signal?: AbortSignal) =>
      sendAsUser('/auth/sessions', { schema: sessionListSchema, signal }),
    endSession: (id: string) =>
      sendAsUser(`/auth/sessions/${id}`, { method: 'DELETE', schema: nothing }),

    listUsers: (query: UserListQuery, signal?: AbortSignal) =>
      sendAsUser(`/admin/users${toQuery(query)}`, { schema: userPageSchema, signal }),
    setUserRoles: (id: string, input: SetRolesInput) =>
      sendAsUser(`/admin/users/${id}/roles`, {
        method: 'PUT',
        body: input,
        schema: userSummarySchema,
      }),

    imageUrl: (id: string) => new URL(`/api/v1/images/${id}`, baseUrl).href,

    registerRestaurant: (input: CreateRestaurantInput) =>
      save('POST', '/restaurant/onboarding', ownRestaurantSchema, input),
    getRestaurant: (signal?: AbortSignal) =>
      sendAsUser('/restaurant/profile', { schema: ownRestaurantSchema, signal }),
    updateRestaurant: (input: UpdateRestaurantInput) =>
      save('PATCH', '/restaurant/profile', ownRestaurantSchema, input),
    setCover: async (file: File) =>
      save('PUT', '/restaurant/profile/cover', ownRestaurantSchema, {
        uploadId: await upload('image', file),
      }),
    removeCover: () => save('DELETE', '/restaurant/profile/cover', ownRestaurantSchema),
    setDocument: async (type: DocumentType, file: File) =>
      save('PUT', `/restaurant/documents/${type}`, ownRestaurantSchema, {
        uploadId: await upload('document', file),
        fileName: file.name.slice(-120),
      }),
    submitRestaurant: () => save('POST', '/restaurant/submit', ownRestaurantSchema),

    listBranches: (signal?: AbortSignal) =>
      sendAsUser('/restaurant/branches', { schema: branchListSchema, signal }),
    createBranch: (input: BranchInput) =>
      save('POST', '/restaurant/branches', branchResponseSchema, input),
    updateBranch: (id: string, input: UpdateBranchInput) =>
      save('PATCH', `/restaurant/branches/${id}`, branchResponseSchema, input),
    removeBranch: (id: string) => save('DELETE', `/restaurant/branches/${id}`, nothing),
    setHours: (id: string, input: SetHoursInput) =>
      save('PUT', `/restaurant/branches/${id}/hours`, branchResponseSchema, input),
    setHolidays: (id: string, input: SetHolidaysInput) =>
      save('PUT', `/restaurant/branches/${id}/holidays`, branchResponseSchema, input),
    setBranchAvailability: (id: string, itemId: string, isAvailable: boolean) =>
      save(
        'PUT',
        `/restaurant/branches/${id}/menu-items/${itemId}/availability`,
        branchResponseSchema,
        { isAvailable },
      ),

    listRestaurantOrders: (query: RestaurantOrderListQuery, signal?: AbortSignal) =>
      sendAsUser(`/restaurant/orders${toQuery(query)}`, {
        schema: restaurantOrderPageSchema,
        signal,
      }),
    acceptOrder: (id: string, input: AcceptOrderInput) =>
      save('POST', `/restaurant/orders/${id}/accept`, restaurantOrderSchema, input),
    rejectOrder: (id: string, input: StopOrderInput) =>
      save('POST', `/restaurant/orders/${id}/reject`, restaurantOrderSchema, input),
    advanceOrder: (id: string, status: KitchenStep) =>
      save('POST', `/restaurant/orders/${id}/status`, restaurantOrderSchema, { status }),
    stopOrder: (id: string, input: StopOrderInput) =>
      save('POST', `/restaurant/orders/${id}/cancel`, restaurantOrderSchema, input),

    getRestaurantAccount: (signal?: AbortSignal) =>
      sendAsUser('/restaurant/account', { schema: restaurantAccountSchema, signal }),
    getRestaurantAnalytics: (range: DayRangeInput, signal?: AbortSignal) =>
      sendAsUser(`/restaurant/analytics${toQuery(range)}`, {
        schema: restaurantAnalyticsSchema,
        signal,
      }),
    listOwnSettlements: (query: OwnSettlementListQuery, signal?: AbortSignal) =>
      sendAsUser(`/restaurant/settlements${toQuery(query)}`, {
        schema: settlementPageSchema,
        signal,
      }),
    getOwnSettlement: (id: string, signal?: AbortSignal) =>
      sendAsUser(`/restaurant/settlements/${id}`, { schema: settlementSchema, signal }),

    getMenu: (signal?: AbortSignal) =>
      sendAsUser('/restaurant/menu', { schema: menuResponseSchema, signal }),
    createCategory: (input: MenuCategoryInput) =>
      save('POST', '/restaurant/menu-categories', menuCategoryResponseSchema, input),
    renameCategory: (id: string, input: MenuCategoryInput) =>
      save('PATCH', `/restaurant/menu-categories/${id}`, menuCategoryResponseSchema, input),
    removeCategory: (id: string) => save('DELETE', `/restaurant/menu-categories/${id}`, nothing),
    createMenuItem: (input: MenuItemInput) =>
      save('POST', '/restaurant/menu-items', menuItemResponseSchema, input),
    updateMenuItem: (id: string, input: UpdateMenuItemInput) =>
      save('PATCH', `/restaurant/menu-items/${id}`, menuItemResponseSchema, input),
    removeMenuItem: (id: string) => save('DELETE', `/restaurant/menu-items/${id}`, nothing),
    setMenuItemImage: async (id: string, file: File) =>
      save('PUT', `/restaurant/menu-items/${id}/image`, menuItemResponseSchema, {
        uploadId: await upload('image', file),
      }),
    removeMenuItemImage: (id: string) =>
      save('DELETE', `/restaurant/menu-items/${id}/image`, menuItemResponseSchema),

    listAdminRestaurants: (query: AdminRestaurantListQuery, signal?: AbortSignal) =>
      sendAsUser(`/admin/restaurants${toQuery(query)}`, {
        schema: adminRestaurantPageSchema,
        signal,
      }),
    getAdminRestaurant: (id: string, signal?: AbortSignal) =>
      sendAsUser(`/admin/restaurants/${id}`, { schema: adminRestaurantSchema, signal }),
    approveRestaurant: (id: string) =>
      save('POST', `/admin/restaurants/${id}/approve`, adminRestaurantSchema),
    rejectRestaurant: (id: string, input: ReasonInput) =>
      save('POST', `/admin/restaurants/${id}/reject`, adminRestaurantSchema, input),
    suspendRestaurant: (id: string, input: ReasonInput) =>
      save('POST', `/admin/restaurants/${id}/suspend`, adminRestaurantSchema, input),
    reinstateRestaurant: (id: string) =>
      save('POST', `/admin/restaurants/${id}/reinstate`, adminRestaurantSchema),
    reviewDocument: (id: string, documentId: string, input: ReviewDocumentInput) =>
      save(
        'PUT',
        `/admin/restaurants/${id}/documents/${documentId}/review`,
        adminRestaurantSchema,
        input,
      ),
    openDocument: (id: string, documentId: string) =>
      save('POST', `/admin/restaurants/${id}/documents/${documentId}/open`, documentLinkSchema),

    listAdminDeliveryPartners: (query: AdminDeliveryPartnerListQuery, signal?: AbortSignal) =>
      sendAsUser(`/admin/delivery-partners${toQuery(query)}`, {
        schema: adminDeliveryPartnerPageSchema,
        signal,
      }),
    getAdminDeliveryPartner: (id: string, signal?: AbortSignal) =>
      sendAsUser(`/admin/delivery-partners/${id}`, { schema: adminDeliveryPartnerSchema, signal }),
    approveDeliveryPartner: (id: string) => adminPartner(id, 'approve'),
    rejectDeliveryPartner: (id: string, input: ReasonInput) => adminPartner(id, 'reject', input),
    suspendDeliveryPartner: (id: string, input: ReasonInput) => adminPartner(id, 'suspend', input),
    reinstateDeliveryPartner: (id: string) => adminPartner(id, 'reinstate'),
    reviewDeliveryDocument: (id: string, documentId: string, input: ReviewDocumentInput) =>
      save(
        'PUT',
        `/admin/delivery-partners/${id}/documents/${documentId}/review`,
        adminDeliveryPartnerSchema,
        input,
      ),
    openDeliveryDocument: (id: string, documentId: string) =>
      save(
        'POST',
        `/admin/delivery-partners/${id}/documents/${documentId}/open`,
        documentLinkSchema,
      ),
    getDeliveryPay: (signal?: AbortSignal) =>
      sendAsUser('/admin/delivery-pay', { schema: deliveryPaySchema, signal }),
    updateDeliveryPay: (input: DeliveryPay) =>
      save('PUT', '/admin/delivery-pay', deliveryPaySchema, input),

    startDelivering: (input: DeliveryPartnerInput) =>
      save('POST', '/delivery/onboarding', ownDeliveryPartnerSchema, input),
    getDeliveryProfile: (signal?: AbortSignal) =>
      sendAsUser('/delivery/profile', { schema: ownDeliveryPartnerSchema, signal }),
    updateDeliveryProfile: (input: DeliveryPartnerInput) =>
      save('PUT', '/delivery/profile', ownDeliveryPartnerSchema, input),
    setDeliveryDocument: async (type: DeliveryDocumentType, file: File) =>
      save('PUT', `/delivery/documents/${type}`, ownDeliveryPartnerSchema, {
        uploadId: await upload('document', file),
        fileName: file.name.slice(-120),
      }),
    submitDeliveryProfile: () => save('POST', '/delivery/submit', ownDeliveryPartnerSchema),
    setAvailability: (input: AvailabilityInput) =>
      save('PATCH', '/delivery/availability', ownDeliveryPartnerSchema, input),
    sendLocation: (point: RiderLocationInput) => save('POST', '/delivery/location', nothing, point),
    getDeliveryJob: (signal?: AbortSignal) =>
      sendAsUser('/delivery/jobs', { schema: currentJobSchema, signal }),
    acceptJob: (id: string) => jobStep(id, 'accept'),
    rejectJob: (id: string) => jobStep(id, 'reject'),
    pickUpJob: (id: string) => jobStep(id, 'pickup'),
    completeJob: (id: string, input: CompleteDeliveryInput) => jobStep(id, 'complete', input),
    failJob: (id: string, input: FailDeliveryInput) => jobStep(id, 'fail', input),
    listDeliveries: (query: DeliveryHistoryQuery, signal?: AbortSignal) =>
      sendAsUser(`/delivery/history${toQuery(query)}`, { schema: deliveryHistorySchema, signal }),
    getEarnings: (signal?: AbortSignal) =>
      sendAsUser('/delivery/earnings', { schema: earningsSchema, signal }),
    trackOrder: (id: string, signal?: AbortSignal) =>
      sendAsUser(`/orders/${id}/tracking`, { schema: trackingSchema, signal }),

    listAdminCuisines: (signal?: AbortSignal) =>
      sendAsUser('/admin/cuisines', { schema: adminCuisineListSchema, signal }),
    createCuisine: (input: CreateCuisineInput) =>
      save('POST', '/admin/cuisines', adminCuisineSchema, input),
    updateCuisine: (id: string, input: UpdateCuisineInput) =>
      save('PATCH', `/admin/cuisines/${id}`, adminCuisineSchema, input),
    listCoupons: (query: CouponListQuery, signal?: AbortSignal) =>
      sendAsUser(`/admin/coupons${toQuery(query)}`, { schema: couponPageSchema, signal }),
    createCoupon: (input: CreateCouponInput) => save('POST', '/admin/coupons', couponSchema, input),
    switchCoupon: (id: string, isActive: boolean) =>
      save('PATCH', `/admin/coupons/${id}`, couponSchema, { isActive }),
    getCharges: (signal?: AbortSignal) =>
      sendAsUser('/admin/charges', { schema: chargesSchema, signal }),
    updateCharges: (input: ChargesInput) => save('PUT', '/admin/charges', chargesSchema, input),
    getPaymentSettings: (signal?: AbortSignal) =>
      sendAsUser('/admin/payment-settings', { schema: paymentSettingsSchema, signal }),
    updatePaymentSettings: (input: PaymentSettingsInput) =>
      save('PUT', '/admin/payment-settings', paymentSettingsSchema, input),
    listPayments: (query: AdminPaymentListQuery, signal?: AbortSignal) =>
      sendAsUser(`/admin/payments${toQuery(query)}`, { schema: adminPaymentPageSchema, signal }),
    getAdminPayment: (id: string, signal?: AbortSignal) =>
      sendAsUser(`/admin/payments/${id}`, { schema: adminPaymentSchema, signal }),
    refundPayment: (id: string, input: RefundInput) =>
      save('POST', `/payments/${id}/refund`, adminPaymentSchema, input),
    listRefunds: (query: AdminRefundListQuery, signal?: AbortSignal) =>
      sendAsUser(`/admin/refunds${toQuery(query)}`, { schema: adminRefundPageSchema, signal }),
    listReconciliations: (query: ReconciliationListQuery, signal?: AbortSignal) =>
      sendAsUser(`/admin/reconciliations${toQuery(query)}`, {
        schema: reconciliationPageSchema,
        signal,
      }),
    getReconciliation: (id: string, signal?: AbortSignal) =>
      sendAsUser(`/admin/reconciliations/${id}`, { schema: reconciliationSchema, signal }),
    reconcile: (input: ReconcileInput) =>
      save('POST', '/admin/reconciliations', reconciliationSchema, input),
  };
}
