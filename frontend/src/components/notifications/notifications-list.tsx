"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ApiError, apiFetch } from "@/lib/api";
import { cn } from "@/lib/utils";
import { notificationHref, timeAgo, type Notification, type NotificationPage } from "./notification-utils";

export function NotificationsList() {
  const [page, setPage] = useState(1);
  const [data, setData] = useState<NotificationPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(
    (pageNumber: number, isCurrent: () => boolean = () => true) => {
      return apiFetch<NotificationPage>(`/notifications?page=${pageNumber}`)
        .then((result) => {
          if (!isCurrent()) return;
          setData(result);
          setPage(pageNumber);
        })
        .catch((err) => {
          if (!isCurrent()) return;
          if (err instanceof ApiError && err.status === 401) {
            window.location.assign("/login?next=/notifications");
            return;
          }
          setError(
            err instanceof ApiError
              ? err.message
              : "Could not load notifications."
          );
        })
        .finally(() => {
          if (isCurrent()) setLoading(false);
        });
    },
    []
  );

  useEffect(() => {
    let active = true;
    void load(1, () => active);
    return () => {
      active = false;
    };
  }, [load]);

  function changePage(pageNumber: number) {
    setLoading(true);
    setError(null);
    void load(pageNumber);
  }

  async function markRead(item: Notification) {
    if (item.isRead) return;
    try {
      await apiFetch(`/notifications/${item._id}/read`, { method: "PATCH" });
      setData((d) => d && { ...d, items: d.items.map((n) => (n._id === item._id ? { ...n, isRead: true } : n)) });
    } catch {
      setError("Could not mark the notification as read.");
    }
  }

  async function markAll() {
    try {
      await apiFetch("/notifications/read-all", { method: "PATCH" });
      setData((d) => d && { ...d, items: d.items.map((n) => ({ ...n, isRead: true })) });
    } catch {
      setError("Could not mark notifications as read.");
    }
  }

  if (loading && !data) return <p className="text-muted-foreground">Loading...</p>;

  return (
    <div className="space-y-4">
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {data && data.items.length === 0 && (
        <p className="rounded-md border p-8 text-center text-muted-foreground">No notifications yet.</p>
      )}
      {data && data.items.length > 0 && (
        <>
          <div className="flex items-center justify-between">
            <p className="text-sm text-muted-foreground">{data.total} total</p>
            <Button variant="outline" size="sm" onClick={markAll} disabled={data.items.every((n) => n.isRead)}>
              Mark all read
            </Button>
          </div>
          <ul className="divide-y rounded-md border">
            {data.items.map((item) => {
              const href = notificationHref(item);
              const body = (
                <>
                  <span className={cn("block", !item.isRead && "font-semibold")}>
                    {item.title}
                    {!item.isRead && <span className="sr-only"> (unread)</span>}
                  </span>
                  <span className="block text-sm text-muted-foreground">{item.message}</span>
                  <span className="block text-xs text-muted-foreground">{timeAgo(item.createdAt)}</span>
                </>
              );
              return (
                <li key={item._id} className={cn(!item.isRead && "bg-blue-50/60")}>
                  {href ? (
                    <Link href={href} onClick={() => void markRead(item)} className="block px-4 py-3 hover:bg-muted">
                      {body}
                    </Link>
                  ) : (
                    <button type="button" onClick={() => void markRead(item)} className="block w-full px-4 py-3 text-left hover:bg-muted">
                      {body}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
          {data.totalPages > 1 && (
            <div className="flex items-center justify-between">
              <Button variant="outline" size="sm" onClick={() => changePage(page - 1)} disabled={page <= 1 || loading}>
                Previous
              </Button>
              <span className="text-sm text-muted-foreground">
                Page {page} of {data.totalPages}
              </span>
              <Button variant="outline" size="sm" onClick={() => changePage(page + 1)} disabled={page >= data.totalPages || loading}>
                Next
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
