import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ModeratorShell } from "@/features/moderator-dashboard/shell";

export const metadata: Metadata = {
  title: "Hotel dashboard",
};

const ITEMS = [
  { href: "/hotel/dashboard", label: "Profile" },
  { href: "/hotel/policies", label: "Policies" },
  { href: "/hotel/rooms", label: "Rooms" },
  { href: "/hotel/calendar", label: "Calendar" },
  { href: "/hotel/reservations", label: "Reservations" },
  { href: "/hotel/reviews", label: "Reviews" },
];

export default function HotelLayout({ children }: { children: ReactNode }) {
  return (
    <ModeratorShell role="hotel_moderator" title="Hotel" basePath="/hotel/dashboard" items={ITEMS}>
      {children}
    </ModeratorShell>
  );
}
