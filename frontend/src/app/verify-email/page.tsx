import type { Metadata } from "next";
import { Suspense } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { VerifyEmailStatus } from "@/components/ui/auth/VerifyEmailStatus";

export const metadata: Metadata = { title: "Verify email", referrer: "no-referrer" };

async function Content({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const raw = sp.token;
  const token = (Array.isArray(raw) ? raw[0] : raw) ?? "";
  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>Email verification</CardTitle>
        </CardHeader>
        <CardContent>
          {token ? (
            <VerifyEmailStatus token={token} />
          ) : (
            <p role="alert" className="text-sm text-destructive">This verification link is incomplete.</p>
          )}
        </CardContent>
      </Card>
    </main>
  );
}

export default function VerifyEmailPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<main className="flex-1" />}>
      <Content {...props} />
    </Suspense>
  );
}
