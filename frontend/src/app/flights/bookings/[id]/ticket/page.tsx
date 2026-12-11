import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Download } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FlightLeg, legLabel } from "@/components/flight-bookings/flight-leg";
import { PrintButton } from "@/components/flight-bookings/print-button";
import { CardsSkeleton, Notice } from "@/components/flight-bookings/states";
import { getETicket, redirectIfLoggedOut } from "@/lib/flight-bookings/api.server";
import { formatMoment, formatMoney, PASSENGER_LABELS, plural } from "@/lib/flight-bookings/format";
import { flightBookingRoutes } from "@/lib/flight-bookings/routes";
import type { ETicket } from "@/lib/flight-bookings/types";

/*
 * Rendering: dynamic SSR (project PDF §9). Private data, rendered per request.
 * FLT-23: the e-ticket as a printable page, plus the PDF from Member 6's
 * GET /flight-bookings/:id/e-ticket/pdf.
 */

export const metadata: Metadata = {
  title: "E-ticket",
  robots: { index: false, follow: false },
};

export default function TicketPage(props: PageProps<"/flights/bookings/[id]/ticket">) {
  return (
    <main className="mx-auto grid w-full max-w-3xl content-start gap-6 px-4 py-8 print:max-w-none print:p-0">
      <Suspense fallback={<CardsSkeleton count={2} label="Loading your e-ticket" />}>
        <TicketContent params={props.params} />
      </Suspense>
    </main>
  );
}

async function TicketContent({ params }: Pick<PageProps<"/flights/bookings/[id]/ticket">, "params">) {
  const { id } = await params;
  const result = await getETicket(id);
  redirectIfLoggedOut(result, flightBookingRoutes.ticket(id));

  const back = (
    <Link href={flightBookingRoutes.detail(id)} className="text-sm text-primary hover:underline print:hidden">
      ← Booking details
    </Link>
  );

  if (!result.ok) {
    return (
      <>
        {back}
        {result.status === 409 ? (
          <Notice kind="info" title="No e-ticket yet">
            The e-ticket is available once the booking is paid and confirmed.
          </Notice>
        ) : (
          <Notice kind="error" title="The e-ticket could not be loaded">
            The booking service is not responding. Please try again in a moment.
          </Notice>
        )}
      </>
    );
  }
  if (!result.data) notFound();

  return (
    <>
      {back}
      <TicketView ticket={result.data} bookingId={id} />
    </>
  );
}

function TicketView({ ticket, bookingId }: { ticket: ETicket; bookingId: string }) {
  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground">E-ticket · booking reference</p>
          <h1 className="font-mono text-4xl font-bold tracking-widest">{ticket.bookingReference}</h1>
          <p className="text-sm text-muted-foreground">Issued {formatMoment(ticket.confirmedAt)}</p>
        </div>
        <div className="flex flex-wrap gap-2 print:hidden">
          <a
            href={flightBookingRoutes.ticketPdf(bookingId)}
            download
            className={buttonVariants()}
          >
            <Download aria-hidden="true" />
            Download PDF
          </a>
          <PrintButton />
        </div>
      </header>

      <Card className="gap-5 p-5 print:shadow-none">
        {ticket.legs.map((leg, index) => (
          <FlightLeg
            key={`${leg.flightId}-${index}`}
            leg={{
              label: legLabel(index, ticket.legs.length),
              airline: leg.airlineName,
              flightNumber: leg.flightNumber,
              cabinClass: leg.cabinClass,
              origin: leg.origin,
              destination: leg.destination,
              departureUtc: leg.departureUtc,
              arrivalUtc: leg.arrivalUtc,
            }}
          />
        ))}
        <p className="text-xs text-muted-foreground">Times are local to each airport.</p>
      </Card>

      <Card className="gap-3 p-5 print:shadow-none">
        <h2 className="text-lg font-semibold">Passengers</h2>
        <ul className="grid gap-3">
          {ticket.passengers.map((p, index) => (
            <li key={p.id} className="grid gap-0.5">
              <p className="font-medium uppercase">{p.fullName}</p>
              <p className="text-sm text-muted-foreground">
                {PASSENGER_LABELS[p.type]} · document {p.documentNumber}
              </p>
              {ticket.legs.map((leg, legIndex) => {
                const extra =
                  ticket.baggage.find((b) => b.passengerIndex === index && b.legIndex === legIndex)
                    ?.extraBags ?? 0;
                if (p.type === "infant") return null;
                return (
                  <p key={legIndex} className="text-sm">
                    {leg.flightNumber}: {plural(leg.policy.freeBags + extra, "bag")} up to{" "}
                    {leg.policy.maxBagKg} kg each
                    {extra > 0 && ` (${plural(extra, "extra bag")} included)`}
                  </p>
                );
              })}
            </li>
          ))}
        </ul>
      </Card>

      <p className="text-sm">
        Total paid: <strong>{formatMoney(ticket.totalPriceMinor, ticket.currency)}</strong>
      </p>
    </>
  );
}
