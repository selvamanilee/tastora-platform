import {
  type AdjustmentInput,
  type AdminBranchListQuery,
  adminBranchPageSchema,
  adminBranchSchema,
  type AdminOrderListQuery,
  adminOrderPageSchema,
  adminOrderSchema,
  type AdminReviewListQuery,
  adminReviewPageSchema,
  adminReviewSchema,
  type AdminTicketListQuery,
  adminTicketPageSchema,
  type AdminTicketReplyInput,
  adminTicketSchema,
  adjustmentSchema,
  adminUserSchema,
  analyticsSchema,
  type AuditListQuery,
  auditPageSchema,
  type BranchAcceptingInput,
  type CommissionListQuery,
  commissionPageSchema,
  type CommissionSettingsInput,
  commissionSettingsSchema,
  type CreateSettlementsInput,
  dashboardSchema,
  type DayRangeInput,
  financeReportSchema,
  type FinishOrderInput,
  partnerAccountSchema,
  type PartnerBalanceListQuery,
  partnerBalancePageSchema,
  type PaySettlementInput,
  type MessageListQuery,
  messagingHealthSchema,
  type NotificationTemplateInput,
  notificationTemplateListSchema,
  notificationTemplateSchema,
  outgoingMessagePageSchema,
  outgoingMessageSchema,
  type ReasonInput,
  type RestaurantRateInput,
  type RestaurantRateListQuery,
  restaurantRatePageSchema,
  restaurantRateSchema,
  type RolePermissionsInput,
  rolePermissionsListSchema,
  rolePermissionsSchema,
  settlementListSchema,
  type SettlementListQuery,
  settlementPageSchema,
  settlementsDueSchema,
  settlementSchema,
  type TransferInput,
  type UpdateTicketInput,
} from '@tastora/schemas';
import type { ExportName, NotificationKind, StaffRole } from '@tastora/types';
import type { z } from 'zod';
import { toQuery } from './query';

/** How the methods below reach the API, as the person who is signed in. */
export interface Transport {
  get: <T>(path: string, schema: z.ZodType<T>, signal?: AbortSignal) => Promise<T>;
  save: <T>(
    method: 'POST' | 'PUT' | 'PATCH',
    path: string,
    schema: z.ZodType<T>,
    body?: unknown,
  ) => Promise<T>;
  /** Text that is not JSON. */
  getText: (path: string) => Promise<string>;
}

/** What only the admin app uses, apart from checking restaurants, partners and payments. */
export const adminMethods = ({ get, save, getText }: Transport) => ({
  getDashboard: (signal?: AbortSignal) => get('/admin/dashboard', dashboardSchema, signal),
  getAnalytics: (range: DayRangeInput, signal?: AbortSignal) =>
    get(`/admin/analytics${toQuery(range)}`, analyticsSchema, signal),
  getFinanceReport: (range: DayRangeInput, signal?: AbortSignal) =>
    get(`/admin/finance${toQuery(range)}`, financeReportSchema, signal),
  exportCsv: (name: ExportName, range: DayRangeInput) =>
    getText(`/admin/exports/${name}${toQuery(range)}`),

  listAdminOrders: (query: AdminOrderListQuery, signal?: AbortSignal) =>
    get(`/admin/orders${toQuery(query)}`, adminOrderPageSchema, signal),
  getAdminOrder: (id: string, signal?: AbortSignal) =>
    get(`/admin/orders/${id}`, adminOrderSchema, signal),
  stopOrderForStaff: (id: string, input: ReasonInput) =>
    save('POST', `/admin/orders/${id}/cancel`, adminOrderSchema, input),
  releasePartner: (id: string, input: ReasonInput) =>
    save('POST', `/admin/orders/${id}/release-partner`, adminOrderSchema, input),
  finishOrder: (id: string, input: FinishOrderInput) =>
    save('POST', `/admin/orders/${id}/finish`, adminOrderSchema, input),

  listMessages: (query: MessageListQuery, signal?: AbortSignal) =>
    get(`/admin/messages${toQuery(query)}`, outgoingMessagePageSchema, signal),
  getMessagingHealth: (signal?: AbortSignal) =>
    get('/admin/messages/health', messagingHealthSchema, signal),
  retryMessage: (id: string) => save('POST', `/admin/messages/${id}/retry`, outgoingMessageSchema),
  listNotificationTemplates: (signal?: AbortSignal) =>
    get('/admin/messages/templates', notificationTemplateListSchema, signal),
  changeNotificationTemplate: (kind: NotificationKind, input: NotificationTemplateInput) =>
    save('PUT', `/admin/messages/templates/${kind}`, notificationTemplateSchema, input),

  getAdminUser: (id: string, signal?: AbortSignal) =>
    get(`/admin/users/${id}`, adminUserSchema, signal),
  suspendUser: (id: string, input: ReasonInput) =>
    save('POST', `/admin/users/${id}/suspend`, adminUserSchema, input),
  reinstateUser: (id: string) => save('POST', `/admin/users/${id}/reinstate`, adminUserSchema),
  listPermissions: (signal?: AbortSignal) =>
    get('/admin/permissions', rolePermissionsListSchema, signal),
  setPermissions: (role: StaffRole, input: RolePermissionsInput) =>
    save('PUT', `/admin/permissions/${role}`, rolePermissionsSchema, input),
  listAuditLog: (query: AuditListQuery, signal?: AbortSignal) =>
    get(`/admin/audit-log${toQuery(query)}`, auditPageSchema, signal),

  listAdminBranches: (query: AdminBranchListQuery, signal?: AbortSignal) =>
    get(`/admin/branches${toQuery(query)}`, adminBranchPageSchema, signal),
  setBranchAccepting: (id: string, input: BranchAcceptingInput) =>
    save('PUT', `/admin/branches/${id}/accepting-orders`, adminBranchSchema, input),
  listAdminReviews: (query: AdminReviewListQuery, signal?: AbortSignal) =>
    get(`/admin/reviews${toQuery(query)}`, adminReviewPageSchema, signal),
  hideReview: (id: string, input: ReasonInput) =>
    save('POST', `/admin/reviews/${id}/hide`, adminReviewSchema, input),
  showReview: (id: string) => save('POST', `/admin/reviews/${id}/show`, adminReviewSchema),

  getCommissionSettings: (signal?: AbortSignal) =>
    get('/admin/commission-settings', commissionSettingsSchema, signal),
  updateCommissionSettings: (input: CommissionSettingsInput) =>
    save('PUT', '/admin/commission-settings', commissionSettingsSchema, input),
  listRestaurantRates: (query: RestaurantRateListQuery, signal?: AbortSignal) =>
    get(`/admin/commission-rates${toQuery(query)}`, restaurantRatePageSchema, signal),
  setRestaurantRate: (id: string, input: RestaurantRateInput) =>
    save('PUT', `/admin/restaurants/${id}/commission`, restaurantRateSchema, input),
  listCommissions: (query: CommissionListQuery, signal?: AbortSignal) =>
    get(`/admin/commissions${toQuery(query)}`, commissionPageSchema, signal),

  listSettlements: (query: SettlementListQuery, signal?: AbortSignal) =>
    get(`/admin/settlements${toQuery(query)}`, settlementPageSchema, signal),
  listSettlementsDue: (until: string, signal?: AbortSignal) =>
    get(`/admin/settlements/due${toQuery({ until })}`, settlementsDueSchema, signal),
  getSettlement: (id: string, signal?: AbortSignal) =>
    get(`/admin/settlements/${id}`, settlementSchema, signal),
  createSettlements: (input: CreateSettlementsInput) =>
    save('POST', '/admin/settlements', settlementListSchema, input),
  paySettlement: (id: string, input: PaySettlementInput) =>
    save('POST', `/admin/settlements/${id}/pay`, settlementSchema, input),
  cancelSettlement: (id: string, input: ReasonInput) =>
    save('POST', `/admin/settlements/${id}/cancel`, settlementSchema, input),
  adjustRestaurant: (id: string, input: AdjustmentInput) =>
    save('POST', `/admin/restaurants/${id}/adjustments`, adjustmentSchema, input),
  listPartnerBalances: (query: PartnerBalanceListQuery, signal?: AbortSignal) =>
    get(`/admin/partner-balances${toQuery(query)}`, partnerBalancePageSchema, signal),
  recordTransfer: (partnerId: string, input: TransferInput) =>
    save('POST', `/admin/delivery-partners/${partnerId}/transfers`, partnerAccountSchema, input),

  listAdminTickets: (query: AdminTicketListQuery, signal?: AbortSignal) =>
    get(`/admin/support/tickets${toQuery(query)}`, adminTicketPageSchema, signal),
  getAdminTicket: (id: string, signal?: AbortSignal) =>
    get(`/admin/support/tickets/${id}`, adminTicketSchema, signal),
  answerTicket: (id: string, input: AdminTicketReplyInput) =>
    save('POST', `/admin/support/tickets/${id}/messages`, adminTicketSchema, input),
  updateTicket: (id: string, input: UpdateTicketInput) =>
    save('PATCH', `/admin/support/tickets/${id}`, adminTicketSchema, input),
});
