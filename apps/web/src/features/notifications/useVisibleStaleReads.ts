import { useEffect, useRef } from "react";
import type { NotificationItem } from "@job-tracker/shared/api";
import type { ViewedPublication } from "./client";

export function useVisibleStaleReads(
  items: NotificationItem[],
  active: boolean,
  markRead: (items: ViewedPublication[]) => void,
) {
  const list = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const root = list.current;
    if (!active || !root || typeof IntersectionObserver === "undefined") return;

    const unread = new Map<Element, ViewedPublication>();
    items.forEach((item, index) => {
      if (
        item.kind === "application_stale" &&
        item.published_at &&
        !item.read_at &&
        !item.resolved_at
      )
        unread.set(root.children[index], { id: item.id, published_at: item.published_at });
    });
    if (!unread.size) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (document.hidden || !root.isConnected) return;
        const viewed: ViewedPublication[] = [];
        for (const entry of entries) {
          const publication = unread.get(entry.target);
          if (!publication || !entry.isIntersecting || entry.intersectionRatio < 0.5) continue;
          viewed.push(publication);
          unread.delete(entry.target);
          observer.unobserve(entry.target);
        }
        if (viewed.length) markRead(viewed);
      },
      { threshold: 0.5 },
    );

    function observeVisible() {
      observer.disconnect();
      if (!document.hidden) unread.forEach((_, card) => observer.observe(card));
    }
    observeVisible();
    document.addEventListener("visibilitychange", observeVisible);
    return () => {
      unread.clear();
      observer.disconnect();
      document.removeEventListener("visibilitychange", observeVisible);
    };
  }, [items, active, markRead]);

  return list;
}
