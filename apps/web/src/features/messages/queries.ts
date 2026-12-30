import type {
  Announcement,
  AudienceBody,
  AudienceCount,
  MessageStop,
  MessagesState,
  MessageTemplate,
  PhoneMessage,
  WaitingAnnouncement,
} from "@dahab/shared";
import { keepPreviousData, queryOptions } from "@tanstack/react-query";
import { api, queryString } from "@/lib/api";
import { LIVE, listQuery } from "@/lib/work-queries";

export const messagesStateQuery = queryOptions({
  queryKey: ["messages-state"],
  queryFn: () => api<MessagesState>("/messages/state"),
});
export const messageTemplatesQuery = queryOptions({
  queryKey: ["message-templates"],
  queryFn: () => api<MessageTemplate[]>("/messages/templates"),
});
export const phoneMessagesQuery = (filters: Record<string, string>) => ({
  ...listQuery<PhoneMessage>("messages", filters),
  ...LIVE,
});
export const messageStopsQuery = (phone: string) =>
  queryOptions({
    queryKey: ["message-stops", phone],
    queryFn: () =>
      api<{ items: MessageStop[]; total: number }>(`/messages/stops${queryString({ phone })}`),
  });
export const announcementsQuery = listQuery<Announcement>("announcements", {});
export const waitingAnnouncementsQuery = queryOptions({
  queryKey: ["waiting-announcements"],
  queryFn: () => api<WaitingAnnouncement[]>("/announcements/waiting"),
});
/** كم سيصلهم. قراءة، ولو أن طلبها POST لطول قائمة الأسماء */
export const reachQuery = (body: AudienceBody) =>
  queryOptions({
    queryKey: ["announcement-reach", body],
    queryFn: () => api<AudienceCount>("/announcements/reach", { method: "POST", body }),
    placeholderData: keepPreviousData,
  });
