import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Card } from "@/components/ui/card";
import { BookingForm, type BookingLegInfo } from "@/components/flight-bookings/booking-form";
import { FlightLeg, legLabel } from "@/components/flight-bookings/flight-leg";
import { CardsSkeleton, Notice } from "@/components/flight-bookings/states";
import { getFlight, getViewer, redirectIfLoggedOut } from "@/lib/flight-bookings/api.server";
import { CABIN_LABELS, plural } from "@/lib/flight-bookings/format";
import { parseBookParams } from "@/lib/flight-bookings/params";
import { flightBookingRoutes, flightSearchRoute } from "@/lib/flight-bookings/routes";

/*
 * Rendering: dynamic SSR (project PDF §9). The page needs the user's session
 * and live seat counts, so it renders per request. The hold, passenger and
 * baggage steps run in the browser (BookingForm).
 */

export const metadata: Metadata = {
  title: "Book your flight",
  robots: { index: false, follow: false },
};

export default function BookFlightPage(props: PageProps<"/flights/book">) {
  return (
    <main className="mx-auto grid w-full max-w-3xl content-start gap-6 px-4 py-8">
      <Link href={flightSearchRoute} className="text-sm text-primary hover:underline">
        ← Back to flight search
      </Link>
      <h1 className="text-3xl font-bold tracking-tight">Book your flight</h1>
      <Suspense fallback={<CardsSkeleton count={2} label="Loading your flight" />}>
        <BookContent searchParams={props.searchParams} />
      </Suspense>
    </main>
  );
}

function SearchAgain() {
  return (
    <Link href={flightSearchRoute} className="font-medium underline">
      Search flights again
    </Link>
  );
}

async function BookContent({ searchParams }: Pick<PageProps<"/flights/book">, "searchParams">) {
  const query = await searchParams;
  const returnQuery = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    if (typeof value === "string") returnQuery.set(name, value);
  }
  const returnTo = `${flightBookingRoutes.book}?${returnQuery}`;

  const request = parseBookParams(query);
  if (!request) {
    return (
      <Notice kind="error" title="This booking link is incomplete">
        Choose a flight from the search results to start a booking. <SearchAgain />
      </Notice>
    );
  }

  const viewer = await getViewer();
  redirectIfLoggedOut(viewer, returnTo);
  if (!viewer.ok) {
    return (
      <Notice kind="error" title="We could not check your account">
        The service is not responding. Please try again in a moment.
      </Notice>
    );
  }
  if (viewer.data.mustChangePassword) {
    return (
      <Notice kind="error" title="We could not check your account">
        You need to change your password before you can book.
      </Notice>
    );
  }
  if (viewer.data.role !== "traveler") {
    return (
      <Notice kind="warning" title="Only traveller accounts can book flights">
        You are logged in as a {viewer.data.role.replace(/_/g, " ")}.
      </Notice>
    );
  }

  const results = await Promise.all(request.legs.map((leg) => getFlight(leg.flightId)));
  if (results.some((r) => !r.ok)) {
    return (
      <Notice kind="error" title="The flight details could not be loaded">
        The flight service is not responding. Please try again in a moment.
      </Notice>
    );
  }

  const seatsNeeded = request.passengers.adults + request.passengers.children;
  const legs: BookingLegInfo[] = [];
  const problems: string[] = [];
  const views = [];

  for (const [index, leg] of request.legs.entries()) {
    const result = results[index];
    const flight = result.ok ? result.data : null;
    const label = legLabel(index, request.legs.length);
    if (!flight) {
      problems.push(`The ${label.toLowerCase()} flight no longer exists.`);
      continue;
    }
    const cabin = flight.cabins.find((c) => c.cabinClass === leg.cabinClass);
    if (flight.status !== "scheduled") {
      problems.push(`Flight ${flight.flightNumber} is ${flight.status} and cannot be booked.`);
    } else if (!cabin) {
      problems.push(`Flight ${flight.flightNumber} has no ${CABIN_LABELS[leg.cabinClass].toLowerCase()} cabin.`);
    } else if (!request.key && cabin.availableSeats < seatsNeeded) {
      // With a key, the user's own hold already counts against availableSeats.
      problems.push(
        `Flight ${flight.flightNumber} has only ${plural(cabin.availableSeats, "seat")} left in ${CABIN_LABELS[leg.cabinClass].toLowerCase()}.`,
      );
    }
    views.push({
      label,
      airline: flight.airline.name,
      flightNumber: flight.flightNumber,
      cabinClass: leg.cabinClass,
      origin: flight.origin,
      destination: flight.destination,
      departureUtc: flight.departureUtc,
      arrivalUtc: flight.arrivalUtc,
    });
    legs.push({
      flightId: flight.id,
      flightNumber: flight.flightNumber,
      label,
      cabinClass: leg.cabinClass,
      departureUtc: flight.departureUtc,
      freeBags: cabin?.freeBags ?? 0,
      maxBagKg: cabin?.maxBagKg ?? 0,
      extraBagPriceMinor: flight.policies.extraBagPriceMinor,
      maxExtraBags: flight.policies.maxExtraBags,
    });
  }

  const { adults, children, infants } = request.passengers;
  const travellers = [
    plural(adults, "adult"),
    children > 0 ? plural(children, "child", "children") : null,
    infants > 0 ? plural(infants, "infant") : null,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <>
      <Card className="gap-5 p-5">
        {views.map((view) => (
          <FlightLeg key={view.label} leg={view} />
        ))}
        <p className="text-sm text-muted-foreground">Travellers: {travellers}</p>
      </Card>
      {problems.length > 0 ? (
        <Notice kind="error" title="This trip cannot be booked">
          <ul className="list-disc pl-4">
            {problems.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
          <p className="mt-2">
            <SearchAgain />
          </p>
        </Notice>
      ) : (
        <BookingForm
          legs={legs}
          passengers={request.passengers}
          initialKey={request.key}
          returnTo={returnTo}
        />
      )}
    </>
  );
}
