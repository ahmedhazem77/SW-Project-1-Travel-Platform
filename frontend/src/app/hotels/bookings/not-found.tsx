import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/flight-bookings/states";
import { hotelRoutes } from "@/lib/hotels/routes";

export default function BookingNotFound() {
  return (
    <main className="mx-auto grid w-full max-w-3xl content-start gap-4 px-4 py-8">
      <EmptyState title="Booking not found">
        This booking does not exist, or it belongs to another account.
      </EmptyState>
      <div>
        <Link href={hotelRoutes.bookings} className={buttonVariants({ variant: "outline" })}>
          My hotel bookings
        </Link>
      </div>
    </main>
  );
}
