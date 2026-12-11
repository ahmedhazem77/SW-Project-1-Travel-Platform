import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { ContentModerationForm } from "@/components/ui/admin/ContentModerationForm";
import { Pagination } from "@/components/ui/admin/Pagination";
import { ReportActions } from "@/components/ui/admin/ReportActions";
import { ApiError } from "@/lib/api";
import { serverApiFetch } from "@/lib/api.server";
import { formatDateTime, humanize, shortId } from "@/lib/format";
import type { AdminReport, Paginated } from "@/lib/types";

export const metadata: Metadata = {
  title: "Reports | Administration",
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const TAB_BASE = "inline-flex h-9 items-center rounded-md px-4 text-sm";

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function reporterName(report: AdminReport): string {
  if (report.reporter?.name) return report.reporter.name;
  if (report.reporter?.id) return shortId(report.reporter.id);
  return "Unknown";
}

async function ReportsContent({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const status = first(sp.status) === "resolved" ? "resolved" : "open";

  const parsedPage = Number.parseInt(first(sp.page) ?? "1", 10);
  const page = Number.isInteger(parsedPage) && parsedPage >= 1 ? parsedPage : 1;

  const qs = new URLSearchParams();
  if (status === "resolved") qs.set("status", "resolved");
  if (page > 1) qs.set("page", String(page));

  let result: Paginated<AdminReport> | null = null;
  let errorMessage: string | null = null;
  let authStatus: number | null = null;

  try {
    result = await serverApiFetch<Paginated<AdminReport>>(
      `/admin/reports${qs.toString() ? `?${qs.toString()}` : ""}`,
      true,
    );
  } catch (error) {
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
      authStatus = error.status;
    } else {
      errorMessage =
        error instanceof ApiError ? error.message : "Could not load reports.";
    }
  }

  if (authStatus === 401) redirect("/login?next=/admin/reports");
  if (authStatus === 403) redirect("/");

  const tabs = (
    <div className="flex gap-2" role="tablist" aria-label="Report status">
      <Link
        href="/admin/reports"
        role="tab"
        aria-selected={status === "open"}
        className={`${TAB_BASE} ${
          status === "open"
            ? "bg-primary text-primary-foreground"
            : "hover:bg-muted"
        }`}
      >
        Open
      </Link>
      <Link
        href="/admin/reports?status=resolved"
        role="tab"
        aria-selected={status === "resolved"}
        className={`${TAB_BASE} ${
          status === "resolved"
            ? "bg-primary text-primary-foreground"
            : "hover:bg-muted"
        }`}
      >
        Resolved
      </Link>
    </div>
  );

  if (errorMessage || !result) {
    const retry = qs.toString()
      ? `/admin/reports?${qs.toString()}`
      : "/admin/reports";
    return (
      <div className="space-y-4">
        {tabs}
        <div role="alert" className="space-y-3 rounded-md border p-6 text-center">
          <p className="text-destructive">
            {errorMessage ?? "Could not load reports."}
          </p>
          <Link href={retry} className="text-sm underline">
            Try again
          </Link>
        </div>
      </div>
    );
  }

  const { data, total, totalPages } = result;

  return (
    <div className="space-y-4">
      {tabs}

      {data.length === 0 ? (
        <div className="rounded-md border p-10 text-center text-muted-foreground">
          {status === "open"
            ? "No open reports. Nothing needs your attention."
            : "No resolved reports yet."}
        </div>
      ) : (
        <>
          <p className="text-sm text-muted-foreground">
            {total} report{total === 1 ? "" : "s"}
          </p>

          <ul className="space-y-3">
            {data.map((report) => (
              <li key={report.id} className="space-y-3 rounded-md border p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline">{humanize(report.targetType)}</Badge>
                  <span className="text-sm font-medium">
                    {humanize(report.reason)}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    · Reported by {reporterName(report)} ·{" "}
                    {formatDateTime(report.createdAt)}
                  </span>
                </div>

                <div className="space-y-1 rounded-md bg-muted/50 p-3 text-sm">
                  {report.snapshot.title && (
                    <p className="font-medium">{report.snapshot.title}</p>
                  )}
                  <p className="break-words">{report.snapshot.excerpt}</p>
                  <p
                    className="text-xs text-muted-foreground"
                    title={report.targetId}
                  >
                    Content {shortId(report.targetId)} · Author{" "}
                    {shortId(report.snapshot.authorId)}
                  </p>
                </div>

                {report.description && (
                  <p className="break-words text-sm">
                    <span className="text-muted-foreground">
                      Reporter&apos;s note:{" "}
                    </span>
                    {report.description}
                  </p>
                )}

                {status === "open" ? (
                  <ReportActions reportId={report.id} />
                ) : (
                  <p className="text-sm text-muted-foreground">
                    {humanize(report.status)}
                    {report.action ? ` (${humanize(report.action)})` : ""}
                    {report.closeReason
                      ? ` · ${humanize(report.closeReason)}`
                      : ""}
                    {report.resolvedAt
                      ? ` · ${formatDateTime(report.resolvedAt)}`
                      : ""}
                    {report.resolutionNote ? ` · ${report.resolutionNote}` : ""}
                  </p>
                )}
              </li>
            ))}
          </ul>

          <Pagination
            page={page}
            totalPages={totalPages}
            basePath="/admin/reports"
            params={{ status: status === "resolved" ? "resolved" : undefined }}
          />
        </>
      )}
    </div>
  );
}

export default function AdminReportsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Reports</h1>

      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <ReportsContent searchParams={searchParams} />
      </Suspense>

      <Card className="max-w-xl">
        <CardHeader>
          <CardTitle>Moderate content directly</CardTitle>
          <CardDescription>
            Hide or delete a post, comment, review or itinerary by its ID,
            without a report. Hidden content stays visible to its author and
            admins.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ContentModerationForm />
        </CardContent>
      </Card>
    </div>
  );
}