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
import { RegisterForm } from "@/components/ui/auth/RegisterForm";
import { getCurrentUser } from "@/lib/auth";
import { homeForRole, safeNextPath } from "@/lib/routes";

export const metadata: Metadata = {
  title: "Create account",
};

type SearchParams = Promise<Record<string, string | string[] | undefined>>;

async function RegisterContent({ searchParams }: { searchParams: SearchParams }) {
  const sp = await searchParams;
  const rawNext = Array.isArray(sp.next) ? sp.next[0] : sp.next;
  const next = rawNext ? safeNextPath(rawNext, "") || undefined : undefined;

  const user = await getCurrentUser();
  if (user) redirect(homeForRole(user.role));

  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <CardTitle>Create your account</CardTitle>
        <CardDescription>
          Register to book flights and hotels, plan itineraries and share your
          trips.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <RegisterForm next={next} />
      </CardContent>
    </Card>
  );
}

export default function RegisterPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <Suspense fallback={<Skeleton className="h-[34rem] w-full max-w-md" />}>
        <RegisterContent searchParams={searchParams} />
      </Suspense>
    </main>
  );
}