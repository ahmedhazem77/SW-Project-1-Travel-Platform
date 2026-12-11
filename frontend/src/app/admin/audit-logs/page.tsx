import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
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
  AUDIT_ACTION_LABELS,
  formatDateTime,
  shortId,
} from "@/lib/format";
import type { AuditLogEntry, Paginated } from "@/lib/types";

export const metadata: Metadata = {
  title: "Audit logs | Administration",
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function describeDetails(details?: Record<string, unknown>): string {
  if (!details) return "-";
  const entries = Object.entries(details);
  if (entries.length === 0) return "-";
  return entries
    .map(([key, value]) =>
      `${key}: ${typeof value === "object" ? JSON.stringify(value) : String(value)}`,
    )
    .join(", ");
}

function actionLabel(action: string): string {
  return AUDIT_ACTION_LABELS[action] ?? action;
}

async function AuditContent({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const rawPage = Array.isArray(sp.page) ? sp.page[0] : sp.page;
  const parsed = Number.parseInt(rawPage ?? "1", 10);
  const page = Number.isInteger(parsed) && parsed >= 1 ? parsed : 1;

  let result: Paginated<AuditLogEntry> | null = null;
  let errorMessage: string | null = null;
  let authStatus: number | null = null;

  try {
    result = await serverApiFetch<Paginated<AuditLogEntry>>(
      `/admin/audit-logs${page > 1 ? `?page=${page}` : ""}`,
      true,
    );
  } catch (error) {
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
      authStatus = error.status;
    } else {
      errorMessage =
        error instanceof ApiError ? error.message : "Could not load audit logs.";
    }
  }

  if (authStatus === 401) redirect("/login?next=/admin/audit-logs");
  if (authStatus === 403) redirect("/");

  if (errorMessage || !result) {
    return (
      <div role="alert" className="space-y-3 rounded-md border p-6 text-center">
        <p className="text-destructive">
          {errorMessage ?? "Could not load audit logs."}
        </p>
        <Link
          href={page > 1 ? `/admin/audit-logs?page=${page}` : "/admin/audit-logs"}
          className="text-sm underline"
        >
          Try again
        </Link>
      </div>
    );
  }

  const { data, total, totalPages } = result;

  if (data.length === 0) {
    return (
      <div className="rounded-md border p-10 text-center text-muted-foreground">
        No admin actions have been recorded yet.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        {total} entr{total === 1 ? "y" : "ies"}
      </p>

      {/* Desktop table */}
      <div className="hidden md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>When</TableHead>
              <TableHead>Admin</TableHead>
              <TableHead>Action</TableHead>
              <TableHead>Target</TableHead>
              <TableHead>Details</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.map((entry) => (
              <TableRow key={entry._id}>
                <TableCell className="whitespace-nowrap">
                  {formatDateTime(entry.timestamp)}
                </TableCell>
                <TableCell title={entry.actorId}>{shortId(entry.actorId)}</TableCell>
                <TableCell className="font-medium">
                  {actionLabel(entry.action)}
                </TableCell>
                <TableCell title={entry.targetId}>
                  {entry.targetType} · {shortId(entry.targetId)}
                </TableCell>
                <TableCell className="max-w-xs break-words text-muted-foreground">
                  {describeDetails(entry.details)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {/* Mobile cards */}
      <ul className="space-y-3 md:hidden">
        {data.map((entry) => (
          <li key={entry._id} className="space-y-1 rounded-md border p-3 text-sm">
            <p className="font-medium">{actionLabel(entry.action)}</p>
            <p className="text-muted-foreground">
              {formatDateTime(entry.timestamp)}
            </p>
            <p>
              Admin {shortId(entry.actorId)} · {entry.targetType}{" "}
              {shortId(entry.targetId)}
            </p>
            <p className="break-words text-muted-foreground">
              {describeDetails(entry.details)}
            </p>
          </li>
        ))}
      </ul>

      <Pagination
        page={page}
        totalPages={totalPages}
        basePath="/admin/audit-logs"
        params={{}}
      />
    </div>
  );
}

export default function AuditLogsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Audit logs</h1>
      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <AuditContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}