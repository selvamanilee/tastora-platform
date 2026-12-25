'use client';

import {
  type AdminDeliveryPartnerListQuery,
  type AdminPaymentListQuery,
  type AdminRefundListQuery,
  type AdminRestaurantListQuery,
  type DayRangeInput,
  type DeliveryHistoryQuery,
  type DishSearchQuery,
  type LocationQuery,
  MIN_SEARCH_LENGTH,
  type OrderListQuery,
  type OwnSettlementListQuery,
  type ReconciliationListQuery,
  type RestaurantListQuery,
  type RestaurantOrderListQuery,
  type TicketListQuery,
  type UserListQuery,
} from '@tastora/schemas';
import {
  infiniteQueryOptions,
  keepPreviousData,
  QueryClient,
  QueryClientProvider,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  type AppName,
  type CurrentCart,
  type GeoPoint,
  KITCHEN_STATUSES,
  type NotificationList,
  type Order,
  type OrderStatus,
  type Page,
  type PublicRestaurantSummary,
  type RiderLocation,
  type Tracking,
} from '@tastora/types';
import { createContext, type ReactNode, use, useEffect, useState } from 'react';
import { AuthProvider, useAuth } from './auth';
import { type ApiClient, ApiError, createApiClient } from './client';
import { LISTEN_AGAIN_MS, LiveProvider, useLive, useLiveConnection, useRefresh } from './live';
import { type PushState, readPushState, renewPush, turnPushOff, turnPushOn } from './push';

// How often to ask when no live connection says what changed. While there is one, much less often:
// see useRefresh.
const STATUS_REFRESH_MS = 15_000;
const CONFIRM_REFRESH_MS = 5_000;
const ORDERS_REFRESH_MS = 10_000;
const NEWS_REFRESH_MS = 30_000;
const JOB_REFRESH_MS = 5_000;
const JOB_CHECK_MS = 15_000;
/** Others move these on: the kitchen, then the delivery partner. */
const UNDER_WAY: readonly OrderStatus[] = [...KITCHEN_STATUSES, 'picked_up'];

interface ApiContextValue {
  app: AppName;
  baseUrl: string;
  client: ApiClient;
}

const ApiContext = createContext<ApiContextValue | null>(null);

export function useApi(): ApiContextValue {
  const value = use(ApiContext);
  if (!value) throw new Error('Wrap the app in <ApiProvider>.');
  return value;
}

function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 30_000,
        // Retrying cannot fix a request the API has rejected.
        retry: (failures, error) =>
          failures < 2 && !(error instanceof ApiError && error.status && error.status < 500),
      },
    },
  });
}

export function ApiProvider({
  baseUrl,
  liveUrl = baseUrl,
  app,
  children,
}: {
  baseUrl: string;
  /** Where the live connection goes, when that differs. */
  liveUrl?: string;
  app: AppName;
  children: ReactNode;
}) {
  const [queryClient] = useState(createQueryClient);
  const [api] = useState(() => ({ app, baseUrl, client: createApiClient(baseUrl, app) }));
  return (
    <QueryClientProvider client={queryClient}>
      <ApiContext value={api}>
        <AuthProvider client={api.client}>
          <LiveProvider baseUrl={liveUrl} client={api.client} isForPeople={app !== 'admin'}>
            <PushRenewal />
            {children}
          </LiveProvider>
        </AuthProvider>
      </ApiContext>
    </QueryClientProvider>
  );
}

/** Shows nothing. */
function PushRenewal() {
  const { client, app } = useApi();
  const auth = useAuth();
  const userId = auth.status === 'signed-in' && app !== 'admin' ? auth.user.id : undefined;
  useEffect(() => {
    // Nobody waits for it, and the account page shows whether it works.
    if (userId) renewPush(client, userId).catch(() => {});
  }, [client, userId]);
  return null;
}

export function useCuisines() {
  const { client } = useApi();
  return useQuery({
    queryKey: ['cuisines'],
    queryFn: ({ signal }) => client.listCuisines(signal),
  });
}

/** Areas matching what has been typed so far. */
export function usePlaces(search: string) {
  const { client } = useApi();
  return useQuery({
    queryKey: ['places', search],
    queryFn: ({ signal }) => client.searchPlaces(search, signal),
    enabled: search.length >= MIN_SEARCH_LENGTH,
    placeholderData: keepPreviousData,
  });
}

/** A list that grows with “Show more”. */
const growing = <T,>(
  key: unknown[],
  load: (page: number, signal: AbortSignal) => Promise<Page<T>>,
) =>
  infiniteQueryOptions({
    queryKey: key,
    queryFn: ({ pageParam, signal }) => load(pageParam, signal),
    initialPageParam: 1,
    getNextPageParam: ({ page, pageSize, total }) =>
      page * pageSize < total ? page + 1 : undefined,
  });

export function useRestaurants(query: Omit<RestaurantListQuery, 'page'>, enabled = true) {
  const { client } = useApi();
  return useInfiniteQuery({
    ...growing(['restaurants', query], (page, signal) =>
      client.listRestaurants({ ...query, page }, signal),
    ),
    enabled,
  });
}

export function useDishes(query: Omit<DishSearchQuery, 'page'>, enabled = true) {
  const { client } = useApi();
  return useInfiniteQuery({
    ...growing(['dishes', query], (page, signal) =>
      client.searchDishes({ ...query, page }, signal),
    ),
    enabled,
  });
}

export function useSuggestions(search: string, location: LocationQuery) {
  const { client } = useApi();
  return useQuery({
    queryKey: ['suggestions', search, location],
    queryFn: ({ signal }) => client.suggest({ ...location, search }, signal),
    enabled: search.length >= MIN_SEARCH_LENGTH,
    placeholderData: keepPreviousData,
  });
}

export function usePublicRestaurant(slug: string, location: LocationQuery) {
  const { client } = useApi();
  return useQuery({
    queryKey: ['public-restaurant', slug, location],
    queryFn: ({ signal }) => client.getPublicRestaurant(slug, location, signal),
    // Changing the location keeps the page in place.
    placeholderData: keepPreviousData,
  });
}

export function usePublicMenu(restaurantId: string, branchId: string) {
  const { client } = useApi();
  return useQuery({
    queryKey: ['public-menu', restaurantId, branchId],
    queryFn: ({ signal }) => client.getPublicMenu(restaurantId, branchId, signal),
    placeholderData: keepPreviousData,
  });
}

export function useReviews(restaurantId: string) {
  const { client } = useApi();
  return useInfiniteQuery(
    growing(['reviews', restaurantId, 'all'], (page, signal) =>
      client.listReviews(restaurantId, { page, pageSize: 10 }, signal),
    ),
  );
}

/** The signed-in person's review. Not loaded for visitors. */
export function useOwnReview(restaurantId: string) {
  const { client } = useApi();
  const signedIn = useAuth().status === 'signed-in';
  return useQuery({
    queryKey: ['reviews', restaurantId, 'own'],
    queryFn: ({ signal }) => client.getOwnReview(restaurantId, signal),
    enabled: signedIn,
  });
}

/** The signed-in person's favourites. Not loaded for visitors. */
export function useFavourites(location: LocationQuery) {
  const { client } = useApi();
  const signedIn = useAuth().status === 'signed-in';
  return useQuery({
    queryKey: ['favourites', location],
    queryFn: ({ signal }) => client.listFavourites(location, signal),
    enabled: signedIn,
    placeholderData: keepPreviousData,
  });
}

/** Whether a restaurant is a favourite, and a way to change that which shows at once. */
export function useFavourite(restaurant: PublicRestaurantSummary, location: LocationQuery) {
  const { client } = useApi();
  const queryClient = useQueryClient();
  const { data } = useFavourites(location);
  const isFavourite = data?.some(({ id }) => id === restaurant.id) ?? false;

  async function toggle(): Promise<void> {
    const key = ['favourites'];
    await queryClient.cancelQueries({ queryKey: key });
    queryClient.setQueriesData<PublicRestaurantSummary[]>({ queryKey: key }, (list) =>
      isFavourite ? list?.filter(({ id }) => id !== restaurant.id) : [restaurant, ...(list ?? [])],
    );
    try {
      await client.setFavourite(restaurant.id, !isFavourite);
    } finally {
      // Also puts things back when the change failed.
      await queryClient.invalidateQueries({ queryKey: key });
    }
  }

  return { isFavourite, isKnown: data !== undefined, toggle };
}

const CART = ['cart'];
const NEWS = ['notifications'];

/** The signed-in person's cart. Not loaded for visitors. */
export function useCart() {
  const { client } = useApi();
  const signedIn = useAuth().status === 'signed-in';
  return useQuery({
    queryKey: CART,
    queryFn: ({ signal }) => client.getCart(signal),
    enabled: signedIn,
  });
}

/** Changes the cart and shows what it became, without loading it again. */
export function useCartChange() {
  const queryClient = useQueryClient();
  return async (change: Promise<CurrentCart>): Promise<void> => {
    const cart = await change;
    // A copy still on its way could be from before the change.
    await queryClient.cancelQueries({ queryKey: CART });
    queryClient.setQueryData(CART, cart);
    await queryClient.invalidateQueries({ queryKey: ['quote'] });
  };
}

export function useAddresses() {
  const { client } = useApi();
  return useQuery({
    queryKey: ['addresses'],
    queryFn: ({ signal }) => client.listAddresses(signal),
  });
}

export function useNearestPlace(point: GeoPoint | undefined) {
  const { client } = useApi();
  return useQuery({
    queryKey: ['nearest-place', point],
    queryFn: ({ signal }) => client.nearestPlace(point!, signal),
    enabled: point !== undefined,
  });
}

/** The bill for the cart, delivered to one address. Always fresh when the page opens. */
export function useQuote(addressId: string | undefined) {
  const { client } = useApi();
  return useQuery({
    queryKey: ['quote', addressId],
    queryFn: ({ signal }) => client.getQuote(addressId!, signal),
    enabled: addressId !== undefined,
    staleTime: 0,
  });
}

/** Shows what an order became, without loading it again. */
export function useOrderChanged() {
  const queryClient = useQueryClient();
  return (order: Order) => queryClient.setQueryData(['order', order.id], order);
}

/** Hands a new order to its page, and forgets the cart it was made from. */
export function useOrderPlaced() {
  const queryClient = useQueryClient();
  const orderChanged = useOrderChanged();
  return (order: Order) => {
    orderChanged(order);
    queryClient.setQueryData(CART, { cart: null } satisfies CurrentCart);
  };
}

/** Looks again by itself while something can happen to the order without this person. */
export function useOrder(id: string, isConfirming = false) {
  const { client } = useApi();
  const refresh = useRefresh(ORDERS_REFRESH_MS);
  return useQuery({
    queryKey: ['order', id],
    queryFn: ({ signal }) => client.getOrder(id, signal),
    refetchInterval: ({ state: { data } }) => {
      if (data && UNDER_WAY.includes(data.status)) return refresh;
      if (data?.status !== 'awaiting_payment') return false;
      const { due, attempts } = data.payment;
      if (isConfirming || !due || attempts.some(({ status }) => status === 'authorized')) {
        return CONFIRM_REFRESH_MS;
      }
      return Math.max(CONFIRM_REFRESH_MS, new Date(due.payBy).getTime() - Date.now());
    },
  });
}

/**
 * Where an order is. The location arrives over Socket.IO as the partner moves. Asking again now and
 * then finds everything else, and the location too when that connection fails.
 */
export function useTracking(orderId: string, isOnTheWay: boolean) {
  const { client } = useApi();
  const { socket } = useLive();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!isOnTheWay) return;
    const follow = () => {
      const accessToken = client.getAccessToken();
      if (socket.connected && accessToken) {
        socket.emit('order.track', { orderId, accessToken }, () => {});
      }
    };
    const onLocation = (event: { orderId: string; location: RiderLocation }) => {
      if (event.orderId !== orderId) return;
      queryClient.setQueryData<Tracking>(
        ['tracking', orderId],
        (before) => before && { ...before, location: event.location },
      );
    };
    socket.on('connect', follow);
    socket.on('delivery.location', onLocation);
    follow();
    const timer = setInterval(follow, LISTEN_AGAIN_MS);
    return () => {
      clearInterval(timer);
      socket.off('connect', follow);
      socket.off('delivery.location', onLocation);
    };
  }, [client, isOnTheWay, orderId, queryClient, socket]);

  return useQuery({
    queryKey: ['tracking', orderId],
    queryFn: ({ signal }) => client.trackOrder(orderId, signal),
    refetchInterval: useRefresh(ORDERS_REFRESH_MS),
    staleTime: 0,
  });
}

export function useDeliveryProfile(enabled = true) {
  const { client } = useApi();
  return useQuery({
    queryKey: ['delivery-profile'],
    queryFn: ({ signal }) => client.getDeliveryProfile(signal),
    enabled,
    // Tastora takes partners offline who don't answer.
    refetchInterval: useRefresh(NEWS_REFRESH_MS),
    refetchIntervalInBackground: true,
  });
}

/** The offer or job of the signed-in partner. Looks for the next one also in the background. */
export function useDeliveryJob(enabled = true) {
  const { client } = useApi();
  return useQuery({
    queryKey: ['delivery-job'],
    queryFn: ({ signal }) => client.getDeliveryJob(signal),
    enabled,
    staleTime: 0,
    // An offer lasts 45 seconds, so one whose event was lost must still be found in time.
    refetchInterval: useRefresh(JOB_REFRESH_MS, JOB_CHECK_MS),
    refetchIntervalInBackground: true,
  });
}

export function useEarnings() {
  const { client } = useApi();
  return useQuery({
    queryKey: ['earnings'],
    queryFn: ({ signal }) => client.getEarnings(signal),
    staleTime: 0,
  });
}

export function useDeliveries(query: DeliveryHistoryQuery) {
  const { client } = useApi();
  return useQuery({
    queryKey: ['deliveries', query],
    queryFn: ({ signal }) => client.listDeliveries(query, signal),
    placeholderData: keepPreviousData,
    staleTime: 0,
  });
}

export function useOrders(query: OrderListQuery) {
  const { client } = useApi();
  return useQuery({
    queryKey: ['orders', query],
    queryFn: ({ signal }) => client.listOrders(query, signal),
    placeholderData: keepPreviousData,
    // Orders change without this page doing anything.
    staleTime: 0,
  });
}

/** The queue looks for new orders by itself, also while its window is in the background. */
export function useRestaurantOrders(query: RestaurantOrderListQuery, enabled = true) {
  const { client } = useApi();
  const refresh = useRefresh(ORDERS_REFRESH_MS);
  const isQueue = query.stage === 'active';
  return useQuery({
    queryKey: ['restaurant-orders', query],
    queryFn: ({ signal }) => client.listRestaurantOrders(query, signal),
    placeholderData: keepPreviousData,
    enabled,
    staleTime: 0,
    refetchInterval: isQueue ? refresh : false,
    refetchIntervalInBackground: isQueue,
  });
}

/** News for the signed-in person in this app. */
export function useNotifications() {
  const { client } = useApi();
  const signedIn = useAuth().status === 'signed-in';
  return useQuery({
    queryKey: NEWS,
    queryFn: ({ signal }) => client.listNotifications(signal),
    enabled: signedIn,
    refetchInterval: useRefresh(NEWS_REFRESH_MS),
  });
}

/** Marks news as read, up to the latest that is on screen. */
export function useReadNotifications() {
  const { client } = useApi();
  const queryClient = useQueryClient();
  return async (list: NotificationList): Promise<void> => {
    const [latest] = list.items;
    if (!latest) return;
    const after = await client.readNotifications(latest.createdAt);
    await queryClient.cancelQueries({ queryKey: NEWS });
    queryClient.setQueryData(NEWS, after);
  };
}

/** What the signed-in person asked support in this app. */
export function useTickets(query: TicketListQuery) {
  const { client } = useApi();
  return useQuery({
    queryKey: ['tickets', 'list', query],
    queryFn: ({ signal }) => client.listTickets(query, signal),
    placeholderData: keepPreviousData,
    staleTime: 0,
  });
}

export function useTicket(id: string) {
  const { client } = useApi();
  return useQuery({
    queryKey: ['tickets', 'one', id],
    queryFn: ({ signal }) => client.getTicket(id, signal),
    refetchInterval: useRefresh(ORDERS_REFRESH_MS),
    staleTime: 0,
  });
}

/** How the signed-in person hears from Tastora outside the app. */
export function useContactSettings() {
  const { client } = useApi();
  return useQuery({
    queryKey: ['contact-settings'],
    queryFn: ({ signal }) => client.getContactSettings(signal),
  });
}

/** Push messages in this browser. The state is undefined until it is known. */
export function usePush(pushKey: string | null) {
  const { client } = useApi();
  const auth = useAuth();
  const userId = auth.status === 'signed-in' ? auth.user.id : undefined;
  const [state, setState] = useState<PushState>();
  useEffect(() => {
    if (userId) readPushState(userId).then(setState, () => setState('unsupported'));
  }, [userId]);
  return {
    state,
    toggle: async (isOn: boolean): Promise<void> => {
      if (!userId || !pushKey) return;
      setState(await (isOn ? turnPushOn(client, userId, pushKey) : turnPushOff(client)));
    },
  };
}

export function useRestaurantAccount() {
  const { client } = useApi();
  return useQuery({
    queryKey: ['restaurant-account'],
    queryFn: ({ signal }) => client.getRestaurantAccount(signal),
    staleTime: 0,
  });
}

export function useRestaurantAnalytics(range: DayRangeInput) {
  const { client } = useApi();
  return useQuery({
    queryKey: ['restaurant-analytics', range],
    queryFn: ({ signal }) => client.getRestaurantAnalytics(range, signal),
    placeholderData: keepPreviousData,
    staleTime: 0,
  });
}

export function useOwnSettlements(query: OwnSettlementListQuery) {
  const { client } = useApi();
  return useQuery({
    queryKey: ['own-settlements', 'list', query],
    queryFn: ({ signal }) => client.listOwnSettlements(query, signal),
    placeholderData: keepPreviousData,
    staleTime: 0,
  });
}

export function useOwnSettlement(id: string) {
  const { client } = useApi();
  return useQuery({
    queryKey: ['own-settlements', 'one', id],
    queryFn: ({ signal }) => client.getOwnSettlement(id, signal),
  });
}

export function useCharges() {
  const { client } = useApi();
  return useQuery({
    queryKey: ['admin-charges'],
    queryFn: ({ signal }) => client.getCharges(signal),
  });
}

export function usePaymentSettings() {
  const { client } = useApi();
  return useQuery({
    queryKey: ['admin-payment-settings'],
    queryFn: ({ signal }) => client.getPaymentSettings(signal),
  });
}

export function useAdminPayments(query: AdminPaymentListQuery) {
  const { client } = useApi();
  return useQuery({
    queryKey: ['admin-payments', 'list', query],
    queryFn: ({ signal }) => client.listPayments(query, signal),
    placeholderData: keepPreviousData,
  });
}

export function useAdminPayment(id: string) {
  const { client } = useApi();
  return useQuery({
    queryKey: ['admin-payments', id],
    queryFn: ({ signal }) => client.getAdminPayment(id, signal),
  });
}

export function useRefunds(query: AdminRefundListQuery) {
  const { client } = useApi();
  return useQuery({
    queryKey: ['admin-payments', 'refunds', query],
    queryFn: ({ signal }) => client.listRefunds(query, signal),
    placeholderData: keepPreviousData,
  });
}

export function useReconciliations(query: ReconciliationListQuery) {
  const { client } = useApi();
  return useQuery({
    queryKey: ['admin-reconciliations', 'list', query],
    queryFn: ({ signal }) => client.listReconciliations(query, signal),
    placeholderData: keepPreviousData,
  });
}

/** Looks again by itself until the comparison is finished. */
export function useReconciliation(id: string) {
  const { client } = useApi();
  return useQuery({
    queryKey: ['admin-reconciliations', id],
    queryFn: ({ signal }) => client.getReconciliation(id, signal),
    refetchInterval: ({ state: { data } }) => (data?.status === 'running' ? 1_500 : false),
  });
}

export function usePlatformStatus() {
  const { client } = useApi();
  return useQuery({
    queryKey: ['platform-status'],
    queryFn: ({ signal }) => client.getStatus(signal),
    refetchInterval: STATUS_REFRESH_MS,
    staleTime: 0,
  });
}

export function useSessions() {
  const { client } = useApi();
  return useQuery({
    queryKey: ['sessions'],
    queryFn: ({ signal }) => client.listSessions(signal),
  });
}

export function useUsers(query: UserListQuery) {
  const { client } = useApi();
  return useQuery({
    queryKey: ['users', query],
    queryFn: ({ signal }) => client.listUsers(query, signal),
    // Keeps the table in place while the next page or search loads.
    placeholderData: keepPreviousData,
  });
}

export function useRestaurant() {
  const { client } = useApi();
  return useQuery({
    queryKey: ['restaurant'],
    queryFn: ({ signal }) => client.getRestaurant(signal),
  });
}

export function useBranches() {
  const { client } = useApi();
  return useQuery({
    queryKey: ['branches'],
    queryFn: ({ signal }) => client.listBranches(signal),
  });
}

export function useMenu() {
  const { client } = useApi();
  return useQuery({ queryKey: ['menu'], queryFn: ({ signal }) => client.getMenu(signal) });
}

export function useAdminRestaurants(query: AdminRestaurantListQuery) {
  const { client } = useApi();
  return useQuery({
    queryKey: ['admin-restaurants', 'list', query],
    queryFn: ({ signal }) => client.listAdminRestaurants(query, signal),
    placeholderData: keepPreviousData,
  });
}

export function useAdminRestaurant(id: string) {
  const { client } = useApi();
  return useQuery({
    queryKey: ['admin-restaurants', 'one', id],
    queryFn: ({ signal }) => client.getAdminRestaurant(id, signal),
  });
}

export function useAdminDeliveryPartners(query: AdminDeliveryPartnerListQuery) {
  const { client } = useApi();
  return useQuery({
    queryKey: ['admin-delivery-partners', 'list', query],
    queryFn: ({ signal }) => client.listAdminDeliveryPartners(query, signal),
    placeholderData: keepPreviousData,
  });
}

export function useAdminDeliveryPartner(id: string) {
  const { client } = useApi();
  return useQuery({
    queryKey: ['admin-delivery-partners', 'one', id],
    queryFn: ({ signal }) => client.getAdminDeliveryPartner(id, signal),
  });
}

export function useDeliveryPay() {
  const { client } = useApi();
  return useQuery({
    queryKey: ['admin-delivery-pay'],
    queryFn: ({ signal }) => client.getDeliveryPay(signal),
  });
}

export function useAdminCuisines() {
  const { client } = useApi();
  return useQuery({
    queryKey: ['admin-cuisines'],
    queryFn: ({ signal }) => client.listAdminCuisines(signal),
  });
}

type QueryKey =
  | 'addresses'
  | 'admin-branches'
  | 'admin-charges'
  | 'admin-commission'
  | 'admin-coupons'
  | 'admin-cuisines'
  | 'admin-dashboard'
  | 'admin-delivery-partners'
  | 'admin-delivery-pay'
  | 'admin-orders'
  | 'admin-partner-balances'
  | 'admin-payment-settings'
  | 'admin-payments'
  | 'admin-reconciliations'
  | 'admin-permissions'
  | 'admin-restaurants'
  | 'admin-reviews'
  | 'admin-settlements'
  | 'admin-tickets'
  | 'branches'
  | 'admin-messages'
  | 'cart'
  | 'contact-settings'
  | 'deliveries'
  | 'delivery-job'
  | 'delivery-profile'
  | 'earnings'
  | 'menu'
  | 'notifications'
  | 'order'
  | 'public-menu'
  | 'public-restaurant'
  | 'quote'
  | 'orders'
  | 'restaurant'
  | 'restaurant-orders'
  | 'restaurants'
  | 'reviews'
  | 'sessions'
  | 'tickets'
  | 'users';

/** Re-reads everything whose key starts with one of `keys`. */
export function useInvalidate() {
  const queryClient = useQueryClient();
  return (...keys: QueryKey[]) =>
    Promise.all(keys.map((key) => queryClient.invalidateQueries({ queryKey: [key] })));
}

/** One thing a button does: whether it is running, and why it failed last time. */
export function useAction() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  /** Resolves to whether it worked. */
  async function run(work: () => Promise<unknown>): Promise<boolean> {
    if (pending) return false;
    setPending(true);
    setError(undefined);
    try {
      await work();
      return true;
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Something went wrong. Try again.');
      return false;
    } finally {
      setPending(false);
    }
  }

  return { run, pending, error };
}

export { useAuth, useLiveConnection };
