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
import { LogoutButton } from "@/components/ui/auth/LogoutButton";
import { getCurrentUser } from "@/lib/auth";
import { homeForRole } from "@/lib/routes";

export const metadata: Metadata = {
  title: "Change your password",
};

async function ChangePasswordContent() {
  const user = await getCurrentUser();

  if (!user) redirect("/login?next=/change-password");
  // Normal (voluntary) password changes live on the account page.
  if (!user.mustChangePassword) redirect("/account/password");

  return (
    <Card className="w-full max-w-md">
      <CardHeader>
        <CardTitle>Set a new password</CardTitle>
        <CardDescription>
          Your password was set by an administrator. Choose a new one to
          continue.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <ChangePasswordForm forced redirectTo={homeForRole(user.role)} />
        <div className="flex justify-center">
          <LogoutButton />
        </div>
      </CardContent>
    </Card>
  );
}

export default function ChangePasswordPage() {
  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <Suspense fallback={<Skeleton className="h-96 w-full max-w-md" />}>
        <ChangePasswordContent />
      </Suspense>
    </main>
  );
}