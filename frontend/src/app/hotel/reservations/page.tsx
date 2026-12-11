import Link from "next/link";
import { Suspense } from "react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Pagination } from "@/components/ui/admin/Pagination";
import type { Reservation } from "@/features/hotel-dashboard/types";
import { getAssignedProviderId, intParam, loadForModerator } from "@/features/moderator-dashboard/server";
import { EmptyState, LoadError, NoProvider } from "@/features/moderator-dashboard/states";
import { formatDate, formatMoney } from "@/lib/format";

type SearchParams = Promise<Record<string, string | string[] | undefined>>;
const STATUSES = ["pending", "confirmed", "completed", "expired", "cancelled"];

async function Content({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const page = intParam(sp.page);
  const raw = Array.isArray(sp.status) ? sp.status[0] : sp.status;
  const status = raw && STATUSES.includes(raw) ? raw : undefined;
  const hotelId = await getAssignedProviderId("hotel");
  if (!hotelId) return <NoProvider kind="hotel" />;
  const { data, error } = await loadForModerator<{ items: Reservation[]; total: number }>(
    `/hotels/${hotelId}/reservations?page=${page}&limit=10${status ? `&status=${status}` : ""}`,
    "/hotel/reservations",
  );
  if (!data) return <LoadError message={error} href="/hotel/reservations" />;
  const totalPages = Math.max(1, Math.ceil(data.total / 10));
  return (
    <div className="space-y-4">
      <nav aria-label="Filter by status" className="flex flex-wrap gap-2 text-sm">
        {[undefined, ...STATUSES].map((s) => (
          <Link key={s ?? "all"} href={s ? `/hotel/reservations?status=${s}` : "/hotel/reservations"} aria-current={s === status ? "page" : undefined} className={`rounded-full border px-3 py-1 capitalize ${s === status ? "bg-muted font-medium" : "hover:bg-muted"}`}>
            {s ?? "all"}
          </Link>
        ))}
      </nav>
      {data.items.length === 0 ? (
        <EmptyState>No reservations{status ? ` with status ${status}` : " yet"}.</EmptyState>
      ) : (
        <>
          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Reference</TableHead><TableHead>Guest</TableHead><TableHead>Stay</TableHead><TableHead>Guests</TableHead><TableHead>Total</TableHead><TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.items.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell className="font-mono">{r.reference}</TableCell>
                    <TableCell>{r.guestName}</TableCell>
                    <TableCell>{formatDate(r.checkIn)} → {formatDate(r.checkOut)}</TableCell>
                    <TableCell>{r.guestCount}</TableCell>
                    <TableCell>{formatMoney(r.total, r.currency)}</TableCell>
                    <TableCell><Badge variant="outline" className="capitalize">{r.status}</Badge></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <ul className="space-y-3 md:hidden">
            {data.items.map((r) => (
              <li key={r.id} className="space-y-1 rounded-md border p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono">{r.reference}</span>
                  <Badge variant="outline" className="capitalize">{r.status}</Badge>
                </div>
                <p className="text-sm">{r.guestName} · {r.guestCount} guest{r.guestCount === 1 ? "" : "s"}</p>
                <p className="text-sm text-muted-foreground">{formatDate(r.checkIn)} → {formatDate(r.checkOut)} · {formatMoney(r.total, r.currency)}</p>
              </li>
            ))}
          </ul>
          <Pagination page={page} totalPages={totalPages} basePath="/hotel/reservations" params={status ? { status } : {}} />
        </>
      )}
    </div>
  );
}

export default function HotelReservationsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Reservations</h1>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <Content searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
