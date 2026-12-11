import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ModeratorShell } from "@/features/moderator-dashboard/shell";

export const metadata: Metadata = {
  title: "Airline dashboard",
};

const ITEMS = [
  { href: "/airline/dashboard", label: "Profile" },
  { href: "/airline/flights", label: "Flights" },
  { href: "/airline/policies", label: "Policies" },
];

export default function AirlineLayout({ children }: { children: ReactNode }) {
  return (
    <ModeratorShell role="airline_moderator" title="Airline" basePath="/airline/dashboard" items={ITEMS}>
      {children}
    </ModeratorShell>
  );
}
