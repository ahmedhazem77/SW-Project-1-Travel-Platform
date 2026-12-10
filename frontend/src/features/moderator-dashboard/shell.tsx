import { Suspense, type ReactNode } from "react";
import { redirect } from "next/navigation";
import { Skeleton } from "@/components/ui/skeleton";
import { LogoutButton } from "@/components/ui/auth/LogoutButton";
import { getCurrentUser } from "@/lib/auth";
import type { Role } from "@/lib/types";
import { ModeratorNav, type NavItem } from "./nav";

async function Shell({
  role,
  title,
  basePath,
  items,
  children,
}: {
  role: Role;
  title: string;
  basePath: string;
  items: NavItem[];
  children: ReactNode;
}) {
  const user = await getCurrentUser();
  if (!user) redirect(`/login?next=${basePath}`);
  if (user.mustChangePassword) redirect("/change-password");
  // UX guard only: the backend enforces the role and assignment on every endpoint.
  if (user.role !== role) redirect("/");

  return (
    <div className="flex flex-1 flex-col md:flex-row">
      <aside className="space-y-3 border-b p-3 md:w-56 md:shrink-0 md:border-b-0 md:border-r">
        <p className="px-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">{title}</p>
        <ModeratorNav items={items} label={title} />
        <div className="space-y-1 border-t pt-3">
          <p className="truncate px-2 text-sm text-muted-foreground">{user.name}</p>
          <LogoutButton />
        </div>
      </aside>
      <div className="min-w-0 flex-1 p-4 md:p-6">{children}</div>
    </div>
  );
}

export function ModeratorShell(props: {
  role: Role;
  title: string;
  basePath: string;
  items: NavItem[];
  children: ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex flex-1 flex-col gap-4 p-4 md:flex-row md:p-6">
          <Skeleton className="h-32 w-full md:h-96 md:w-56" />
          <Skeleton className="h-96 flex-1" />
        </div>
      }
    >
      <Shell {...props} />
    </Suspense>
  );
}
