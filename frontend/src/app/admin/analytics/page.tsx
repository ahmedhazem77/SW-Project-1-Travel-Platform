import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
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
import { ApiError } from "@/lib/api";
import { serverApiFetch } from "@/lib/api.server";
import { formatMoney, humanize } from "@/lib/format";

export const metadata: Metadata = { title: "Analytics | Administration" };

type Analytics = {
  from: string;
  to: string;
  currency: string;
  totals: { bookings: number; revenueMinor: number; cancelled: number };
  providers: {
    type: "airline" | "hotel";
    providerId: string;
    name: string;
    bookings: number;
    revenueMinor: number;
    cancelled: number;
  }[];
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const FIELD_CLASS =
  "h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50";
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold tabular-nums">{value}</p>
    </div>
  );
}

async function AnalyticsContent({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const rawFrom = first(sp.from);
  const rawTo = first(sp.to);
  const from = rawFrom && DATE_RE.test(rawFrom) ? rawFrom : undefined;
  const to = rawTo && DATE_RE.test(rawTo) ? rawTo : undefined;
  const query = new URLSearchParams();
  if (from) query.set("from", from);
  if (to) query.set("to", to);

  let data: Analytics | null = null;
  let message = "";
  try {
    data = await serverApiFetch<Analytics>(
      `/admin/analytics${query.size ? `?${query}` : ""}`,
      true,
    );
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) redirect("/login?next=/admin/analytics");
    if (error instanceof ApiError && error.status === 403) redirect("/");
    message = error instanceof ApiError ? error.message : "Could not load analytics.";
  }

  const day = (iso: string) => iso.slice(0, 10);

  return (
    <div className="space-y-5">
      <form method="get" action="/admin/analytics" className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <div className="space-y-2">
          <Label htmlFor="an-from">From</Label>
          <input id="an-from" name="from" type="date" defaultValue={from ?? (data ? day(data.from) : "")} className={FIELD_CLASS} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="an-to">To</Label>
          <input id="an-to" name="to" type="date" defaultValue={to ?? (data ? day(data.to) : "")} className={FIELD_CLASS} />
        </div>
        <div className="flex gap-2">
          <Button type="submit">Apply</Button>
          <Link href="/admin/analytics" className="inline-flex h-9 items-center rounded-md border px-3 text-sm hover:bg-muted">
            Last 30 days
          </Link>
        </div>
      </form>

      {!data ? (
        <p role="alert" className="rounded-md border p-6 text-center text-destructive">{message}</p>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            Paid bookings (confirmed or completed) created {day(data.from)} to {day(data.to)}. Revenue in {data.currency}.
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            <Stat label="Bookings" value={String(data.totals.bookings)} />
            <Stat label="Revenue" value={formatMoney(data.totals.revenueMinor, data.currency)} />
            <Stat label="Cancelled" value={String(data.totals.cancelled)} />
          </div>
          {data.providers.length === 0 ? (
            <div className="rounded-md border p-10 text-center text-muted-foreground">
              No bookings in this period.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Provider</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead className="text-right">Bookings</TableHead>
                  <TableHead className="text-right">Revenue</TableHead>
                  <TableHead className="text-right">Cancelled</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.providers.map((p) => (
                  <TableRow key={`${p.type}-${p.providerId}`}>
                    <TableCell className="font-medium">{p.name}</TableCell>
                    <TableCell>{humanize(p.type)}</TableCell>
                    <TableCell className="text-right tabular-nums">{p.bookings}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatMoney(p.revenueMinor, data.currency)}</TableCell>
                    <TableCell className="text-right tabular-nums">{p.cancelled}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </>
      )}
    </div>
  );
}

export default function AnalyticsPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Analytics</h1>
      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <AnalyticsContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
