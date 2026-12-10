import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { AccountActions } from "@/components/ui/admin/AccountActions";
import { AccountFilters } from "@/components/ui/admin/AccountFilters";
import { Pagination } from "@/components/ui/admin/Pagination";
import { ApiError } from "@/lib/api";
import { serverApiFetch } from "@/lib/api.server";
import {
  ROLE_LABELS,
  STATUS_LABELS,
  formatDate,
} from "@/lib/format";
import type { AdminAccount, Paginated, UserStatus } from "@/lib/types";

export const metadata: Metadata = {
  title: "Accounts | Administration",
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

const STATUS_CLASS: Record<UserStatus, string> = {
  active: "border-green-600 text-green-700",
  suspended: "border-destructive text-destructive",
  deactivated: "text-muted-foreground",
};

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function StatusBadge({ status }: { status: UserStatus }) {
  return (
    <Badge variant="outline" className={STATUS_CLASS[status]}>
      {STATUS_LABELS[status]}
    </Badge>
  );
}

async function AccountsContent({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;

  const search = first(sp.search)?.trim() || undefined;
  const role =
    first(sp.role) && first(sp.role)! in ROLE_LABELS ? first(sp.role) : undefined;
  const status =
    first(sp.status) && first(sp.status)! in STATUS_LABELS
      ? first(sp.status)
      : undefined;
  const parsedPage = Number.parseInt(first(sp.page) ?? "1", 10);
  const page = Number.isInteger(parsedPage) && parsedPage >= 1 ? parsedPage : 1;

  const qs = new URLSearchParams();
  if (search) qs.set("search", search);
  if (role) qs.set("role", role);
  if (status) qs.set("status", status);
  if (page > 1) qs.set("page", String(page));

  let result: Paginated<AdminAccount> | null = null;
  let errorMessage: string | null = null;
  let authStatus: number | null = null;

  try {
    result = await serverApiFetch<Paginated<AdminAccount>>(
      `/admin/accounts${qs.toString() ? `?${qs.toString()}` : ""}`,
      true,
    );
  } catch (error) {
    if (error instanceof ApiError && (error.status === 401 || error.status === 403)) {
      authStatus = error.status;
    } else {
      errorMessage =
        error instanceof ApiError
          ? error.message
          : "Could not load accounts.";
    }
  }

  if (authStatus === 401) redirect("/login?next=/admin/accounts");
  if (authStatus === 403) redirect("/");

  if (errorMessage || !result) {
    const retry = qs.toString()
      ? `/admin/accounts?${qs.toString()}`
      : "/admin/accounts";
    return (
      <div role="alert" className="space-y-3 rounded-md border p-6 text-center">
        <p className="text-destructive">{errorMessage ?? "Could not load accounts."}</p>
        <Link href={retry} className="text-sm underline">
          Try again
        </Link>
      </div>
    );
  }

  const { data, total, totalPages } = result;

  if (data.length === 0) {
    return (
      <div className="rounded-md border p-10 text-center text-muted-foreground">
        No accounts match your filters.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        {total} account{total === 1 ? "" : "s"}
      </p>

      {/* Desktop table */}
      <div className="hidden md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Registered</TableHead>
              <TableHead>Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {data.map((account) => (
              <TableRow key={account._id}>
                <TableCell className="font-medium">{account.name}</TableCell>
                <TableCell>{account.email}</TableCell>
                <TableCell>{ROLE_LABELS[account.role]}</TableCell>
                <TableCell>
                  <StatusBadge status={account.status} />
                </TableCell>
                <TableCell>{formatDate(account.createdAt)}</TableCell>
                <TableCell>
                  <AccountActions account={account} />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      {/* Mobile cards */}
      <ul className="space-y-3 md:hidden">
        {data.map((account) => (
          <li key={account._id} className="space-y-2 rounded-md border p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate font-medium">{account.name}</p>
                <p className="truncate text-sm text-muted-foreground">
                  {account.email}
                </p>
              </div>
              <StatusBadge status={account.status} />
            </div>
            <p className="text-sm">
              {ROLE_LABELS[account.role]} · Registered{" "}
              {formatDate(account.createdAt)}
            </p>
            <AccountActions account={account} />
          </li>
        ))}
      </ul>

      <Pagination
        page={page}
        totalPages={totalPages}
        basePath="/admin/accounts"
        params={{ search, role, status }}
      />
    </div>
  );
}

export default function AdminAccountsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-2xl font-semibold">Accounts</h1>
        <Link
          href="/admin/moderators/new"
          className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm text-primary-foreground hover:opacity-90"
        >
          Create moderator
        </Link>
      </div>

      <Suspense fallback={null}>
        <AccountFilters />
      </Suspense>

      <Suspense fallback={<Skeleton className="h-96 w-full" />}>
        <AccountsContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}