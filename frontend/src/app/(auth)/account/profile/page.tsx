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
import { ProfileForm } from "@/components/ui/auth/ProfileForm";
import { DeactivateAccount } from "@/components/ui/auth/DeactivateAccount";
import { getCurrentUser } from "@/lib/auth";

export const metadata: Metadata = {
  title: "My profile",
};

async function ProfileContent() {
  const user = await getCurrentUser();

  if (!user) redirect("/login?next=/account/profile");
  if (user.mustChangePassword) redirect("/change-password");

  return (
    <div className="w-full max-w-lg space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>My profile</CardTitle>
          <CardDescription>
            Update your name, phone number and preferred currency.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ProfileForm
            key={`${user.name}|${user.phone}|${user.preferredCurrency}`}
            user={user}
          />
        </CardContent>
      </Card>

      {user.role === "traveler" && (
        <Card className="border-destructive/40">
          <CardHeader>
            <CardTitle>Danger zone</CardTitle>
            <CardDescription>
              Deactivating your account is blocked while you have upcoming
              confirmed bookings.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <DeactivateAccount />
          </CardContent>
        </Card>
      )}
    </div>
  );
}

export default function AccountProfilePage() {
  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <Suspense fallback={<Skeleton className="h-[32rem] w-full max-w-lg" />}>
        <ProfileContent />
      </Suspense>
    </main>
  );
}