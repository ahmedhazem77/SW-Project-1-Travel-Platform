import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { EmptyState } from "../moderator-dashboard/states";
import { cabinLabel, type Manifest } from "./types";

export function BookingsView({ manifest }: { manifest: Manifest }) {
  return (
    <div className="space-y-6">
      <section aria-label="Seats remaining" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {manifest.seatsRemaining.map((s) => (
          <div key={s.cabinClass} className="rounded-md border p-3">
            <p className="font-medium">{cabinLabel(s.cabinClass)}</p>
            <p className="text-2xl font-semibold">{s.availableSeats}</p>
            <p className="text-xs text-muted-foreground">free · {s.heldSeats} held · {s.bookedSeats} booked</p>
          </div>
        ))}
      </section>

      {manifest.items.length === 0 ? (
        <EmptyState>No bookings for this flight yet.</EmptyState>
      ) : (
        <>
          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Reference</TableHead>
                  <TableHead>Passengers</TableHead>
                  <TableHead>Cabin</TableHead>
                  <TableHead>Seats</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {manifest.items.map((b) => (
                  <TableRow key={b.bookingId}>
                    <TableCell className="font-mono">{b.bookingReference}</TableCell>
                    <TableCell>{b.passengerNames.join(", ")}</TableCell>
                    <TableCell>{cabinLabel(b.cabinClass)}</TableCell>
                    <TableCell>{b.seats}</TableCell>
                    <TableCell><Badge variant="outline" className="capitalize">{b.status}</Badge></TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <ul className="space-y-3 md:hidden">
            {manifest.items.map((b) => (
              <li key={b.bookingId} className="space-y-1 rounded-md border p-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono">{b.bookingReference}</span>
                  <Badge variant="outline" className="capitalize">{b.status}</Badge>
                </div>
                <p className="text-sm">{b.passengerNames.join(", ")}</p>
                <p className="text-sm text-muted-foreground">{cabinLabel(b.cabinClass)} · {b.seats} seat{b.seats === 1 ? "" : "s"}</p>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
