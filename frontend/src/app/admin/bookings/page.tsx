import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Pagination } from "@/components/ui/admin/Pagination";
import { ApiError } from "@/lib/api";
import { serverApiFetch } from "@/lib/api.server";
import {
  BOOKING_STATUS_LABELS,
  formatDate,
  formatDateTime,
  formatMoney,
  humanize,
} from "@/lib/format";
import type { AdminBooking, ItemsPage } from "@/lib/types";

export const metadata: Metadata = {
  title: "Bookings | Administration",
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const FIELD_CLASS =
  "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function BookingFilters({
  type,
  status,
  dateBasis,
  from,
  to,
}: {
  type?: string;
  status?: string;
  dateBasis: string;
  from?: string;
  to?: string;
}) {
  return (
    <form
      method="get"
      action="/admin/bookings"
      className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6 lg:items-end"
    >
      <div className="space-y-2">
        <Label htmlFor="booking-type">Type</Label>
        <select id="booking-type" name="type" defaultValue={type ?? ""} className={FIELD_CLASS}>
          <option value="">All types</option>
          <option value="flight">Flight</option>
          <option value="hotel">Hotel</option>
        </select>
      </div>
      <div className="space-y-2">
        <Label htmlFor="booking-status">Status</Label>
        <select id="booking-status" name="status" defaultValue={status ?? ""} className={FIELD_CLASS}>
          <option value="">All statuses</option>
          {Object.entries(BOOKING_STATUS_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-2">
        <Label htmlFor="booking-basis">Date applies to</Label>
        <select id="booking-basis" name="dateBasis" defaultValue={dateBasis} className={FIELD_CLASS}>
          <option value="created">Created</option>
          <option value="travel_start">Travel start</option>
        </select>
      </div>
      <div className="space-y-2">
        <Label htmlFor="booking-from">From</Label>
        <input id="booking-from" name="from" type="date" defaultValue={from} className={FIELD_CLASS} />
      </div>
      <div className="space-y-2">
        <Label htmlFor="booking-to">To</Label>
        <input id="booking-to" name="to" type="date" defaultValue={to} className={FIELD_CLASS} />
      </div>
      <div className="flex gap-2">
        <Button type="submit">Apply</Button>
        <Link
          href="/admin/bookings"
          className="inline-flex h-9 items-center rounded-md border px-3 text-sm hover:bg-muted"
        >
          Clear
        </Link>
      </div>
    </form>
  );
}

function providerNames(booking: AdminBooking): string {
  const names = (booking.providers ?? []).map((p) => p.name).filter(Boolean);
  return names.length ? names.join(", ") : "-";
}

function UserCell({ booking }: { booking: AdminBooking }) {
  if (!booking.userName && !booking.userEmail) return <>...{booking.userId.slice(-6)}</>;
  return (
    <>
      <span className="block font-medium">{booking.userName ?? "Unnamed"}</span>
      <span className="block text-xs text-muted-foreground">{booking.userEmail}</span>
    </>
  );
}

function travelDates(booking: AdminBooking): string {
  if (!booking.travelStart) return "-";
  const start = formatDate(booking.travelStart);
  return booking.travelEnd ? `${start} - ${formatDate(booking.travelEnd)}` : start;
}

function StatusBadge({ status }: { status: string }) {
  return <Badge variant="outline">{BOOKING_STATUS_LABELS[status] ?? humanize(status)}</Badge>;
}

async function BookingsContent({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const rawType = first(sp.type);
  const type = rawType === "flight" || rawType === "hotel" ? rawType : undefined;
  const rawStatus = first(sp.status);
  const status = rawStatus && rawStatus in BOOKING_STATUS_LABELS ? rawStatus : undefined;
  const dateBasis = first(sp.dateBasis) === "travel_start" ? "travel_start" : "created";
  const rawFrom = first(sp.from);
  const rawTo = first(sp.to);
  const from = rawFrom && DATE_RE.test(rawFrom) ? rawFrom : undefined;
  const to = rawTo && DATE_RE.test(rawTo) ? rawTo : undefined;
  const parsed = Number.parseInt(first(sp.page) ?? "1", 10);
  const page = Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;

  const filters = { type, status, dateBasis: dateBasis === "created" ? undefined : dateBasis, from, to };
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value) query.set(key, value);
  }
  const filterQuery = query.toString();
  if (page > 1) query.set("page", String(page));

  let result: ItemsPage<AdminBooking> | null = null;
  let errorMessage: string | null = null;
  let authStatus: number | null = null;
  try {
    const qs = query.toString();
    result = await serverApiFetch<ItemsPage<AdminBooking>>(
      `/admin/bookings${qs ? `?${qs}` : ""}`,
      true,
    );
  } catch (error) {
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
      authStatus = error.status;
    } else {
      errorMessage = error instanceof ApiError ? error.message : "Could not load bookings.";
    }
  }
  if (authStatus === 401) redirect("/login?next=/admin/bookings");
  if (authStatus === 403) redirect("/");

  const paginationParams = Object.fromEntries(new URLSearchParams(filterQuery));

  return (
    <div className="space-y-4">
      <BookingFilters type={type} status={status} dateBasis={dateBasis} from={from} to={to} />

      {errorMessage || !result ? (
        <div role="alert" className="space-y-3 rounded-md border p-6 text-center">
          <p className="text-destructive">{errorMessage ?? "Could not load bookings."}</p>
          <Link href={filterQuery ? `/admin/bookings?${filterQuery}` : "/admin/bookings"} className="text-sm underline">
            Try again
          </Link>
        </div>
      ) : result.items.length === 0 ? (
        <div className="rounded-md border p-10 text-center text-muted-foreground">
          No bookings match these filters.
        </div>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {result.total} booking{result.total === 1 ? "" : "s"}
          </p>

          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Reference</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>User</TableHead>
                  <TableHead>Provider</TableHead>
                  <TableHead>Travel dates</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Created</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {result.items.map((b) => (
                  <TableRow key={`${b.type}-${b.id}`}>
                    <TableCell className="font-medium">{b.bookingReference ?? "-"}</TableCell>
                    <TableCell>{humanize(b.type)}</TableCell>
                    <TableCell title={b.userId}>
                      <UserCell booking={b} />
                    </TableCell>
                    <TableCell>{providerNames(b)}</TableCell>
                    <TableCell className="whitespace-nowrap">{travelDates(b)}</TableCell>
                    <TableCell className="whitespace-nowrap">{formatMoney(b.amountMinor, b.currency)}</TableCell>
                    <TableCell><StatusBadge status={b.status} /></TableCell>
                    <TableCell className="whitespace-nowrap">{formatDateTime(b.createdAt)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>

          <ul className="space-y-3 md:hidden">
            {result.items.map((b) => (
              <li key={`${b.type}-${b.id}`} className="space-y-1 rounded-md border p-3 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <p className="font-medium">{b.bookingReference ?? "No reference"}</p>
                  <StatusBadge status={b.status} />
                </div>
                <p>
                  <UserCell booking={b} />
                </p>
                <p className="text-muted-foreground">
                  {humanize(b.type)} · {providerNames(b)}
                </p>
                <p>{travelDates(b)}</p>
                <p>{formatMoney(b.amountMinor, b.currency)}</p>
                <p className="text-muted-foreground">{formatDateTime(b.createdAt)}</p>
              </li>
            ))}
          </ul>

          <Pagination page={page} totalPages={result.totalPages} basePath="/admin/bookings" params={paginationParams} />
        </>
      )}
    </div>
  );
}

export default function AdminBookingsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Bookings</h1>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <BookingsContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
