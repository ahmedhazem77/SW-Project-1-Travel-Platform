"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Popover } from "@base-ui/react/popover";
import { Bell, ChevronLeft, ChevronRight } from "lucide-react";

import { Button, buttonVariants } from "@/components/ui/button";
import { ApiError, apiFetch } from "@/lib/api";
import { cn } from "@/lib/utils";
import { notificationHref, timeAgo, type Notification, type NotificationPage } from "./notification-utils";

// GEN-01: in-app notifications (unread count, list, mark as read).
// GEN-05: the list is paginated, 10 per page (the backend sends 10 per page).
// Member 1 places <NotificationBell /> in the navbar.

// How often the bell asks the backend for new notifications.
const REFRESH_MS = 30_000;

export function NotificationBell() {
  const [unread, setUnread] = useState(0);
  const [loggedIn, setLoggedIn] = useState(true);
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<NotificationPage | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // 1) The red number on the bell.
  // Returns the count, or null when the user is not logged in (401).
  const fetchUnreadCount = useCallback(async (): Promise<number | null> => {
    try {
      const res = await apiFetch<{ unreadCount: number }>(
        "/notifications/unread-count",
      );
      return res.unreadCount;
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) return null;
      throw err;
    }
  }, []);

  // Save the count in state (null = not logged in -> hide the bell).
  const applyUnreadCount = useCallback((count: number | null) => {
    setLoggedIn(count !== null);
    if (count !== null) setUnread(count);
  }, []);

  // 2) One page of the list (newest first).
  const loadPage = useCallback(async (pageNumber: number) => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<NotificationPage>(
        `/notifications?page=${pageNumber}`,
      );
      setData(res);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not load notifications",
      );
    } finally {
      setLoading(false);
    }
  }, []);

  // Load the count now, then refresh it every 30 seconds.
  // State is only changed inside .then(), when the backend answers.
  useEffect(() => {
    let active = true; // stops updates after the component is gone
    const refresh = () => {
      fetchUnreadCount()
        .then((count) => {
          if (active) applyUnreadCount(count);
        })
        .catch(() => {
          // Network problem: keep the last known count, try again later.
        });
    };
    refresh();
    const timer = setInterval(refresh, REFRESH_MS);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [fetchUnreadCount, applyUnreadCount]);

  // Go to a page of the list (used by open, Prev and Next).
  function goToPage(pageNumber: number) {
    setPage(pageNumber);
    loadPage(pageNumber);
  }

  // 3) Click a notification -> mark it as read.
  async function markAsRead(item: Notification) {
    if (item.isRead) return;
    try {
      await apiFetch(`/notifications/${item._id}/read`, { method: "PATCH" });
      setData((current) =>
        current && {
          ...current,
          items: current.items.map((n) =>
            n._id === item._id ? { ...n, isRead: true } : n,
          ),
        },
      );
      setUnread((count) => Math.max(0, count - 1));
    } catch {
      setError("Could not mark the notification as read");
    }
  }

  // 4) "Mark all read" button.
  async function markAllAsRead() {
    try {
      await apiFetch("/notifications/read-all", { method: "PATCH" });
      setData((current) =>
        current && {
          ...current,
          items: current.items.map((n) => ({ ...n, isRead: true })),
        },
      );
      setUnread(0);
    } catch {
      setError("Could not mark notifications as read");
    }
  }

  if (!loggedIn) return null;

  const totalPages = data?.totalPages ?? 0;

  return (
    <Popover.Root
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) {
          goToPage(1); // opening the bell loads the newest notifications
        } else {
          fetchUnreadCount()
            .then(applyUnreadCount)
            .catch(() => {});
        }
      }}
    >
      <Popover.Trigger
        aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`}
        className={cn(
          buttonVariants({ variant: "ghost", size: "icon" }),
          "relative",
        )}
      >
        <Bell />
        {unread > 0 && (
          <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-semibold text-white">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </Popover.Trigger>

      <Popover.Portal>
        <Popover.Positioner side="bottom" align="end" sideOffset={8}>
          <Popover.Popup className="z-50 w-80 rounded-lg border border-border bg-white text-sm text-foreground shadow-lg outline-none">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <Popover.Title className="font-semibold">
                Notifications
              </Popover.Title>
              <Button
                variant="ghost"
                size="xs"
                onClick={markAllAsRead}
                disabled={unread === 0}
              >
                Mark all read
              </Button>
            </div>

            {/* Body: loading / error / empty / list */}
            <div className="max-h-96 overflow-y-auto">
              {loading && !data && (
                <p className="px-4 py-6 text-center text-muted-foreground">
                  Loading...
                </p>
              )}

              {error && (
                <div className="px-4 py-3 text-red-700">
                  <p>{error}</p>
                  <Button
                    variant="link"
                    size="xs"
                    className="px-0"
                    onClick={() => loadPage(page)}
                  >
                    Try again
                  </Button>
                </div>
              )}

              {!loading && !error && data?.items.length === 0 && (
                <p className="px-4 py-6 text-center text-muted-foreground">
                  No notifications yet
                </p>
              )}

              {data?.items.map((item) => {
                const href = notificationHref(item);
                const itemClass = cn(
                  "flex w-full gap-3 border-b border-border px-4 py-3 text-left last:border-b-0 hover:bg-muted",
                  !item.isRead && "bg-blue-50/60",
                );
                const body = (
                  <>
                    <span
                      aria-hidden="true"
                      className={cn(
                        "mt-1.5 size-2 shrink-0 rounded-full",
                        item.isRead ? "bg-transparent" : "bg-primary",
                      )}
                    />
                    <span className="flex flex-col gap-0.5">
                      <span className={cn(!item.isRead && "font-semibold")}>
                        {item.title}
                      </span>
                      <span className="text-muted-foreground">
                        {item.message}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {timeAgo(item.createdAt)}
                        {!item.isRead && <span className="sr-only"> (unread)</span>}
                      </span>
                    </span>
                  </>
                );
                return href ? (
                  <Link
                    key={item._id}
                    href={href}
                    onClick={() => {
                      void markAsRead(item);
                      setOpen(false);
                    }}
                    className={itemClass}
                  >
                    {body}
                  </Link>
                ) : (
                  <button
                    key={item._id}
                    type="button"
                    onClick={() => markAsRead(item)}
                    className={itemClass}
                  >
                    {body}
                  </button>
                );
              })}
            </div>

            <div className="border-t border-border px-4 py-2 text-center">
              <Link href="/notifications" onClick={() => setOpen(false)} className="text-xs underline">
                View all notifications
              </Link>
            </div>

            {/* Footer: pagination (only when more than one page) */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between border-t border-border px-4 py-2">
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => goToPage(page - 1)}
                  disabled={page <= 1 || loading}
                >
                  <ChevronLeft /> Prev
                </Button>
                <span className="text-xs text-muted-foreground">
                  Page {page} of {totalPages}
                </span>
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => goToPage(page + 1)}
                  disabled={page >= totalPages || loading}
                >
                  Next <ChevronRight />
                </Button>
              </div>
            )}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
