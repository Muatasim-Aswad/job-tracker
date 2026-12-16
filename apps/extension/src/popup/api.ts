import { copy } from "./copy";
// The extension origin fetches the API directly; content scripts use the CSP-safe worker proxy.
import { API_BASE_URL, SERVER_URL, serverScope, initializeServerConfig } from "../config.js";
import type { BridgeRequest } from "../messages.js";
import type {
  ListingCreate,
  ListingUpsertResult,
  ReminderCreate,
  NotificationItem,
} from "@job-tracker/shared/api";
import type { PopupJob, PopupJobDetail, PopupListing } from "./types";

export { API_BASE_URL as BASE_URL } from "../config.js";

async function api(path: string, opts?: RequestInit, allowNotFound = false) {
  await initializeServerConfig();
  const server = SERVER_URL;
  const res = await fetch(`${API_BASE_URL}${path}`, opts);
  if (server !== SERVER_URL) throw new Error(copy.api.serverChangedRetryThisAction);
  if (allowNotFound && res.status === 404) return null;
  if (!res.ok) throw new Error(`${path} → ${res.status}`);
  const result = res.status === 204 ? null : await res.json();
  if (server !== SERVER_URL) throw new Error(copy.api.serverChangedRetryThisAction);
  if (opts?.method && opts.method !== "GET") notifyChange();
  return result;
}

// Notify the worker after direct writes so other tabs invalidate their read models.
// A missed notification cannot turn a successful mutation into an error.
function notifyChange(): void {
  const msg: BridgeRequest = { type: "notify-change", ...serverScope() };
  chrome.runtime.sendMessage(msg).catch(() => {});
}

export const searchJobs = (q: string) => api(`/jobs?${new URLSearchParams({ q, limit: "8" })}`);

function markManualClosures(events: unknown[]): unknown[] {
  return events.map((item) => {
    if (typeof item !== "object" || item === null || !("event" in item) || item.event !== "closed")
      return item;
    const meta =
      "meta" in item && typeof item.meta === "object" && item.meta !== null ? item.meta : {};
    return { ...item, meta: { ...meta, source: "manual" } };
  });
}

// `ts` (UTC ISO) back-dates the events to when they really happened — e.g. the
// received date of the open Gmail rejection the user is recording by hand.
// Omitted → the server stamps now().
export const postEvents = (jobId: string, events: unknown[], ts?: string) =>
  api("/events", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      job_id: jobId,
      events: markManualClosures(events),
      ...(ts ? { ts } : {}),
    }),
  });

export const noteTitles = () => api("/meta/note-titles").catch(() => []);

export const createListing = (body: ListingCreate): Promise<ListingUpsertResult> =>
  api("/listings", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

// Full job record for attaching a comment to the latest status event.
export const getJob = (jobId: string, signal?: AbortSignal): Promise<PopupJobDetail> =>
  api(`/jobs/${jobId}`, { signal });

export async function getJobForListing(
  jobId: string,
  listing: PopupListing,
  signal: AbortSignal,
): Promise<PopupJob> {
  const server = SERVER_URL;
  const job = await getJob(jobId, signal);
  if (server !== SERVER_URL) throw new Error(copy.api.serverChangedRetryThisAction);
  const stored = job.listings?.find(
    (item) => item.platform === listing.platform && item.platform_id === listing.platform_id,
  );
  return {
    id: job.id,
    title: job.title,
    company: job.company,
    status: job.status,
    primary_listing: { ...listing, url: stored?.url || listing.url },
  };
}

export async function findJobForListing(
  { platform, platform_id, url }: PopupListing,
  signal: AbortSignal,
): Promise<PopupJob | null> {
  const params = new URLSearchParams({ platform, platform_id });
  const found: ListingUpsertResult | null = await api(
    `/listings/lookup?${params}`,
    { signal },
    true,
  );
  return found ? getJobForListing(found.job_id, { platform, platform_id, url }, signal) : null;
}

export const createReminder = (body: ReminderCreate): Promise<NotificationItem> =>
  api("/notifications", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });

// Enrich an already-logged event with meta after the fact. Replaces the whole meta
// bag, but the verb and timestamp are immutable, so this only adds or updates the
// note on a transition — never its status.
export const patchEventMeta = (eventId: number, meta: unknown) =>
  api(`/events/${eventId}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ meta }),
  });

// Only opted-in callers send diagnostics. keepalive lets pagehide requests finish
// after teardown; failure must not affect the popup.
export function logSearch(body: unknown, keepalive = false): void {
  try {
    fetch(`${API_BASE_URL}/search-log`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      keepalive,
    }).catch(() => {});
  } catch {
    /* offline or teardown; diagnostics are best-effort */
  }
}
