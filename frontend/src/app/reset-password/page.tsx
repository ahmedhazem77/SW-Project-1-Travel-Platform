import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ResetPasswordForm } from "@/components/ui/auth/ResetPasswordForm";

export const metadata: Metadata = {
  title: "Reset password",
  referrer: "no-referrer",
};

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
          <CardTitle>Choose a new password</CardTitle>
          <CardDescription>
            At least 8 characters with a letter and a digit.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {token ? (
            <ResetPasswordForm token={token} />
          ) : (
            <p role="alert" className="text-sm text-destructive">
              This reset link is incomplete.{" "}
              <Link href="/forgot-password" className="underline">
                Request a new link
              </Link>
            </p>
          )}
        </CardContent>
      </Card>
    </main>
  );
}

export default function ResetPasswordPage(props: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<main className="flex-1" />}>
      <Content {...props} />
    </Suspense>
  );
}
