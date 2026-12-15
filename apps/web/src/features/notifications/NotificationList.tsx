import { useMemo, useState } from "react";
import type { NotificationItem } from "@job-tracker/shared/api";
import { useJobs } from "../jobs/queries";
import { NotificationCard } from "./NotificationCard";
import { ReminderForm } from "./ReminderForm";
import { useNotificationActions, useNotifications } from "./queries";
import { useVisibleStaleReads } from "./useVisibleStaleReads";
import { copy } from "./copy";

export function StaleNotificationList({
  covered,
  onOpenJob,
}: {
  covered: boolean;
  onOpenJob: (id: string) => void;
}) {
  const { data: jobs } = useJobs();
  const inactiveDays = useMemo(() => {
    const days = new Map<string, number>();
    for (const job of jobs ?? []) {
      if (job.attention) days.set(job.id, job.attention.days);
    }
    return days;
  }, [jobs]);

  return (
    <NotificationList
      state="published"
      kind="application_stale"
      covered={covered}
      inactiveDays={inactiveDays}
      onOpenJob={onOpenJob}
    />
  );
}

export function NotificationList({
  state,
  jobId,
  kind,
  covered = false,
  inactiveDays,
  onOpenJob,
}: {
  state: "published" | "scheduled";
  jobId?: string;
  covered?: boolean;
  inactiveDays?: ReadonlyMap<string, number>;
  kind: NotificationItem["kind"];
  onOpenJob?: (id: string) => void;
}) {
  const query = useNotifications(state, jobId, kind);
  const actions = useNotificationActions();
  const [editing, setEditing] = useState<NotificationItem | null>(null);
  const items = useMemo(() => query.data?.pages.flatMap((page) => page.items) ?? [], [query.data]);
  const list = useVisibleStaleReads(
    items,
    kind === "application_stale" && !covered && !query.isError,
    actions.readStale.mutate,
  );
  const emptyPublished = kind === "application_stale" ? copy.emptyStale : copy.emptyInbox;
  const busy = actions.read.isPending || actions.cancel.isPending;
  if (query.isPending)
    return (
      <p role="status" className="p-4 text-sm text-ink-muted">
        {copy.loading}
      </p>
    );
  if (query.isError)
    return (
      <div className="space-y-2 p-4 text-sm">
        <p role="alert">{copy.loadError}</p>
        <button className="text-accent" onClick={() => void query.refetch()}>
          {copy.retry}
        </button>
      </div>
    );
  return (
    <>
      {items.length === 0 && !jobId && (
        <p className="py-6 text-sm text-ink-muted">
          {state === "scheduled" ? copy.emptyScheduled : emptyPublished}
        </p>
      )}
      <ul ref={list} className="space-y-2">
        {items.map((item) => (
          <NotificationCard
            key={item.id}
            item={item}
            inactiveDays={
              item.job_id && !item.resolved_at ? inactiveDays?.get(item.job_id) : undefined
            }
            busy={busy}
            onRead={() => actions.read.mutate(item)}
            onEdit={() => setEditing(item)}
            onCancel={() => actions.cancel.mutate(item)}
            onOpenJob={item.job_id && onOpenJob ? () => onOpenJob(item.job_id!) : undefined}
          />
        ))}
      </ul>
      {query.hasNextPage && (
        <button
          disabled={query.isFetchingNextPage}
          onClick={() => void query.fetchNextPage()}
          className="my-3 rounded border border-line px-3 py-2 text-sm text-accent disabled:opacity-50"
        >
          {copy.more}
        </button>
      )}
      {editing && <ReminderForm initial={editing} jobId={jobId} onClose={() => setEditing(null)} />}
    </>
  );
}
