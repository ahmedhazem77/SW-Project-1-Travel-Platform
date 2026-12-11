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
import { ChangePasswordForm } from "@/components/ui/auth/ChangePasswordForm";
import { getCurrentUser } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Change password",
};

async function PasswordContent() {
  const user = await getCurrentUser();

  if (!user) redirect("/login?next=/account/password");
  // Forced changes use the dedicated page.
  if (user.mustChangePassword) redirect("/change-password");

  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <CardTitle>Change password</CardTitle>
        <CardDescription>
          Enter your current password, then choose a new one. Your other
          sessions will be signed out.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ChangePasswordForm />
      </CardContent>
    </Card>
  );
}

export default function AccountPasswordPage() {
  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-md" />}>
        <PasswordContent />
      </Suspense>
    </main>
  );
}