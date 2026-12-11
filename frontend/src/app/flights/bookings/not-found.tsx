import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/flight-bookings/states";
import { flightBookingRoutes } from "@/lib/flight-bookings/routes";

export default function BookingNotFound() {
  return (
    <main className="mx-auto grid w-full max-w-3xl content-start gap-4 px-4 py-8">
      <EmptyState title="Booking not found">
        This booking does not exist, or it belongs to another account.
      </EmptyState>
      <div>
        <Link href={flightBookingRoutes.list} className={buttonVariants({ variant: "outline" })}>
          My flight bookings
        </Link>
      </div>
    </main>
  );
}
