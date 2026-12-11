import type { Metadata } from "next";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { CreateModeratorForm } from "@/components/ui/admin/CreateModeratorForm";

export const metadata: Metadata = {
  title: "Create moderator | Administration",
};

export default function CreateModeratorPage() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold">Create moderator</h1>
      <Card className="max-w-xl">
        <CardHeader>
          <CardTitle>New moderator account</CardTitle>
          <CardDescription>
            Link a hotel or airline moderator to exactly one provider and set a
            temporary password.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <CreateModeratorForm />
        </CardContent>
      </Card>
    </div>
  );
}