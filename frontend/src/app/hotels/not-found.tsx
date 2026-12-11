import Link from "next/link";
import { EmptyState } from "@/components/flight-bookings/states";

export default function HotelNotFound() {
  return (
    <main className="mx-auto grid w-full max-w-3xl content-start gap-4 px-4 py-8">
      <EmptyState title="We could not find that page">
        <Link href="/hotels" className="text-primary hover:underline">Search hotels</Link>
      </EmptyState>
    </main>
  );
}
