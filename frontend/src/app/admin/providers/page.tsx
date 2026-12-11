import type { Metadata } from "next";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { CreateProviderForm } from "@/components/ui/admin/CreateProviderForm";
import { ProviderStatusForm } from "@/components/ui/admin/ProviderStatusForm";

export const metadata: Metadata = {
  title: "Providers | Administration",
};

export default function AdminProvidersPage() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Providers</h1>
      <Card className="max-w-xl">
        <CardHeader>
          <CardTitle>Create an airline or hotel</CardTitle>
          <CardDescription>
            Create the provider profile first, then link a moderator to its ID.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <CreateProviderForm />
        </CardContent>
      </Card>
      <Card className="max-w-xl">
        <CardHeader>
          <CardTitle>Deactivate or reactivate a provider</CardTitle>
          <CardDescription>
            A deactivated hotel or airline is hidden from search and cannot be
            booked. This is separate from suspending its moderator account.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ProviderStatusForm />
        </CardContent>
      </Card>
    </div>
  );
}