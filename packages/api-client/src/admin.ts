'use client';

import type {
  AdminBranchListQuery,
  AdminOrderListQuery,
  AdminReviewListQuery,
  AdminTicketListQuery,
  AuditListQuery,
  CommissionListQuery,
  CouponListQuery,
  DayRangeInput,
  MessageListQuery,
  PartnerBalanceListQuery,
  RestaurantRateListQuery,
  SettlementListQuery,
} from '@tastora/schemas';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { ApiClient } from './client';
import { useApi } from './react';

const WORK_REFRESH_MS = 60_000;
const LIVE_REFRESH_MS = 15_000;

type Load<T> = (client: ApiClient, signal: AbortSignal) => Promise<T>;

/** One thing. */
function useOne<T>(key: unknown[], load: Load<T>, refetchInterval?: number) {
  const { client } = useApi();
  return useQuery({
    queryKey: key,
    queryFn: ({ signal }) => load(client, signal),
    refetchInterval,
    // Colleagues change the same things.
    staleTime: 0,
  });
}

/** A list, which stays on screen while the next page or search loads. */
function useList<T>(key: unknown[], load: Load<T>, refetchInterval?: number) {
  const { client } = useApi();
  return useQuery({
    queryKey: key,
    queryFn: ({ signal }) => load(client, signal),
    placeholderData: keepPreviousData,
    refetchInterval,
    staleTime: 0,
  });
}

export const useDashboard = () =>
  useOne(['admin-dashboard'], (api, signal) => api.getDashboard(signal), WORK_REFRESH_MS);
export const useAnalytics = (range: DayRangeInput) =>
  useList(['admin-analytics', range], (api, signal) => api.getAnalytics(range, signal));
export const useFinanceReport = (range: DayRangeInput) =>
  useList(['admin-finance', range], (api, signal) => api.getFinanceReport(range, signal));

export const useMessages = (query: MessageListQuery) =>
  useList(
    ['admin-messages', 'list', query],
    (api, signal) => api.listMessages(query, signal),
    LIVE_REFRESH_MS,
  );
export const useMessagingHealth = () =>
  useOne(
    ['admin-messages', 'health'],
    (api, signal) => api.getMessagingHealth(signal),
    LIVE_REFRESH_MS,
  );
export const useNotificationTemplates = () =>
  useOne(['admin-messages', 'templates'], (api, signal) => api.listNotificationTemplates(signal));

export const useAdminOrders = (query: AdminOrderListQuery) =>
  useList(
    ['admin-orders', 'list', query],
    (api, signal) => api.listAdminOrders(query, signal),
    query.view === 'all' ? undefined : LIVE_REFRESH_MS,
  );
export const useAdminOrder = (id: string) =>
  useOne(
    ['admin-orders', 'one', id],
    (api, signal) => api.getAdminOrder(id, signal),
    LIVE_REFRESH_MS,
  );

export const useAdminUser = (id: string) =>
  useOne(['users', 'one', id], (api, signal) => api.getAdminUser(id, signal));
export const usePermissions = () =>
  useOne(['admin-permissions'], (api, signal) => api.listPermissions(signal));
export const useAuditLog = (query: AuditListQuery) =>
  useList(['admin-audit', query], (api, signal) => api.listAuditLog(query, signal));

export const useAdminBranches = (query: AdminBranchListQuery) =>
  useList(['admin-branches', query], (api, signal) => api.listAdminBranches(query, signal));
export const useAdminReviews = (query: AdminReviewListQuery) =>
  useList(['admin-reviews', query], (api, signal) => api.listAdminReviews(query, signal));
export const useCoupons = (query: CouponListQuery) =>
  useList(['admin-coupons', query], (api, signal) => api.listCoupons(query, signal));

export const useCommissionSettings = () =>
  useOne(['admin-commission', 'settings'], (api, signal) => api.getCommissionSettings(signal));
export const useRestaurantRates = (query: RestaurantRateListQuery) =>
  useList(['admin-commission', 'rates', query], (api, signal) =>
    api.listRestaurantRates(query, signal),
  );
export const useCommissions = (query: CommissionListQuery) =>
  useList(['admin-commission', 'list', query], (api, signal) => api.listCommissions(query, signal));

export const useSettlements = (query: SettlementListQuery) =>
  useList(['admin-settlements', 'list', query], (api, signal) =>
    api.listSettlements(query, signal),
  );
export const useSettlementsDue = (until: string) =>
  useList(['admin-settlements', 'due', until], (api, signal) =>
    api.listSettlementsDue(until, signal),
  );
export const useAdminSettlement = (id: string) =>
  useOne(['admin-settlements', 'one', id], (api, signal) => api.getSettlement(id, signal));
export const usePartnerBalances = (query: PartnerBalanceListQuery) =>
  useList(['admin-partner-balances', query], (api, signal) =>
    api.listPartnerBalances(query, signal),
  );

export const useAdminTickets = (query: AdminTicketListQuery) =>
  useList(
    ['admin-tickets', 'list', query],
    (api, signal) => api.listAdminTickets(query, signal),
    WORK_REFRESH_MS,
  );
export const useAdminTicket = (id: string) =>
  useOne(
    ['admin-tickets', 'one', id],
    (api, signal) => api.getAdminTicket(id, signal),
    LIVE_REFRESH_MS,
  );
