import { useCallback, useRef, useState } from "react";
import { Bell, Plus, X } from "lucide-react";
import { IconButton } from "../../shared/ui/IconButton";
import { useFocusTrap, useScrollLock } from "../../shared/useFocusTrap";
import { NotificationList, StaleNotificationList } from "./NotificationList";
import { ReminderForm } from "./ReminderForm";
import { useNotifications } from "./queries";
import { useNotificationTimeZone } from "./useNotificationTimeZone";
import { useNotificationStream } from "./useNotificationStream";
import { copy } from "./copy";

const tabs = ["inbox", "stale", "scheduled"] as const;
type Tab = (typeof tabs)[number];

function Inbox({
  onClose,
  onOpenJob,
  unread,
}: {
  onClose: () => void;
  onOpenJob: (id: string) => void;
  unread: Record<Tab, number>;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [tab, setTab] = useState<Tab>("inbox");
  const [adding, setAdding] = useState(false);
  const close = useCallback(() => {
    if (!adding) onClose();
  }, [adding, onClose]);
  useFocusTrap(ref, close);
  useScrollLock();
  function openJob(id: string) {
    onClose();
    onOpenJob(id);
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="absolute inset-0 bg-overlay" onClick={close} />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-labelledby="notifications-title"
        tabIndex={-1}
        className="relative flex h-full w-full max-w-md flex-col border-l border-line bg-canvas text-ink shadow-2xl outline-none"
      >
        <div className="border-b border-line px-5 pt-4">
          <div className="flex items-center justify-between">
            <h2 id="notifications-title" className="font-semibold">
              {copy.title}
            </h2>
            <div className="flex items-center gap-1">
              <IconButton label={copy.add} onClick={() => setAdding(true)} className="text-accent">
                <Plus size={17} />
              </IconButton>
              <IconButton label={copy.close} onClick={close}>
                <X size={18} />
              </IconButton>
            </div>
          </div>
          <div className="mt-2 flex gap-4 sm:gap-6" role="tablist" aria-label={copy.title}>
            {tabs.map((value, index) => (
              <button
                key={value}
                role="tab"
                id={`notifications-${value}`}
                aria-controls="notifications-panel"
                tabIndex={tab === value ? 0 : -1}
                onKeyDown={(event) => {
                  const offset =
                    event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
                  if (!offset) return;
                  event.preventDefault();
                  const next = tabs[(index + offset + tabs.length) % tabs.length];
                  setTab(next);
                  document.getElementById(`notifications-${next}`)?.focus();
                }}
                aria-selected={tab === value}
                onClick={() => setTab(value)}
                className={`flex items-center gap-1 border-b-2 py-3 text-sm focus-visible:outline-accent ${tab === value ? "border-accent font-medium text-accent" : "border-transparent text-ink-muted"}`}
              >
                {copy[value]}
                {unread[value] > 0 && (
                  <span
                    className="rounded-full bg-surface-hover px-1.5 text-xs tabular-nums"
                    aria-label={copy.unread(unread[value])}
                  >
                    {unread[value] > 99 ? "99+" : unread[value]}
                  </span>
                )}
              </button>
            ))}
          </div>
        </div>
        <div
          key={tab}
          id="notifications-panel"
          aria-labelledby={`notifications-${tab}`}
          className="min-h-0 flex-1 overflow-y-auto px-5 py-4"
          role="tabpanel"
        >
          {tab === "stale" ? (
            <StaleNotificationList covered={adding} onOpenJob={openJob} />
          ) : (
            <NotificationList
              state={tab === "scheduled" ? "scheduled" : "published"}
              kind="manual_reminder"
              onOpenJob={openJob}
            />
          )}
        </div>
        {adding && <ReminderForm onClose={() => setAdding(false)} />}
      </div>
    </div>
  );
}

export function NotificationBell({ onOpenJob }: { onOpenJob: (id: string) => void }) {
  const [open, setOpen] = useState(() =>
    new URLSearchParams(window.location.search).has("notification"),
  );
  useNotificationStream();
  useNotificationTimeZone();
  const query = useNotifications("published", undefined, "manual_reminder");
  const page = query.data?.pages[0];
  const count = page?.unread_count ?? 0;
  const stale = page?.stale_unread_count ?? 0;
  return (
    <div className="relative ml-auto lg:ml-0">
      <IconButton label={count ? copy.unread(count) : copy.open} onClick={() => setOpen(true)}>
        <Bell size={17} />
        {count > 0 && (
          <span className="absolute -right-1 -top-1 min-w-4 rounded-full bg-accent px-1 text-center text-[10px] font-semibold text-white">
            {count > 99 ? "99+" : count}
          </span>
        )}
      </IconButton>
      {open && (
        <Inbox
          unread={{ inbox: count - stale, stale, scheduled: 0 }}
          onClose={() => setOpen(false)}
          onOpenJob={onOpenJob}
        />
      )}
    </div>
  );
}
