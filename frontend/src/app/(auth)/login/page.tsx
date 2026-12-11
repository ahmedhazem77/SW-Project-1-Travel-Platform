import type { Metadata } from "next";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { LoginForm } from "@/components/ui/auth/LoginForm";
import { getCurrentUser } from "@/lib/auth";
import { homeForRole, safeNextPath } from "@/lib/routes";

export const metadata: Metadata = {
  title: "Log in",
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

async function LoginContent({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const rawNext = first(sp.next);
  const next = rawNext ? safeNextPath(rawNext, "") || undefined : undefined;
  const registered = first(sp.registered) === "1";
  const expired = first(sp.reason) === "expired";

  // Already logged in: skip the form.
  const user = await getCurrentUser();
  if (user) {
    if (user.mustChangePassword) redirect("/change-password");
    redirect(next ?? homeForRole(user.role));
  }

  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <CardTitle>Log in</CardTitle>
        <CardDescription>
          Sign in to book flights and hotels and plan your trips.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {expired && (
          <p role="status" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            Your session expired. Log in to continue where you left off.
          </p>
        )}
        {registered && (
          <p role="status" className="rounded-md border p-3 text-sm text-green-700">
            Account created. We emailed you a verification link; verify it before booking. You can log in now.
          </p>
        )}
        <LoginForm next={next} />
      </CardContent>
    </Card>
  );
}

export default function LoginPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-md" />}>
        <LoginContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}