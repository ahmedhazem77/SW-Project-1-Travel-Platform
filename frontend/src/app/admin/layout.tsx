import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { redirect } from "next/navigation";
import { Skeleton } from "@/components/ui/skeleton";
import { AdminNav } from "@/components/ui/admin/AdminNav";
import { LogoutButton } from "@/components/ui/auth/LogoutButton";
import { getCurrentUser } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Administration",
};

async function AdminShell({ children }: { children: ReactNode }) {
  const user = await getCurrentUser();

  if (!user) redirect("/login?next=/admin/accounts");
  if (user.mustChangePassword) redirect("/change-password");
  // UX guard only: the backend enforces the admin role on every admin endpoint.
  if (user.role !== "admin") redirect("/");

  return (
    <div className="flex flex-1 flex-col md:flex-row">
      <aside className="space-y-3 border-b p-3 md:w-56 md:shrink-0 md:border-b-0 md:border-r">
        <p className="px-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Administration
        </p>
        <AdminNav />
        <div className="space-y-1 border-t pt-3">
          <p className="truncate px-2 text-sm text-muted-foreground">
            {user.name}
          </p>
          <LogoutButton />
        </div>
      </aside>
      <div className="min-w-0 flex-1 p-4 md:p-6">{children}</div>
    </div>
  );
}

export default function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense
      fallback={
        <div className="flex flex-1 flex-col gap-4 p-4 md:flex-row md:p-6">
          <Skeleton className="h-32 w-full md:h-96 md:w-56" />
          <Skeleton className="h-96 flex-1" />
        </div>
      }
    >
      <AdminShell>{children}</AdminShell>
    </Suspense>
  );
}