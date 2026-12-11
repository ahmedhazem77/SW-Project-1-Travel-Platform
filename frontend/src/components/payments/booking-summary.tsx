import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatMoney } from "@/components/payments/refund-status-badge";
import type { CheckoutBooking } from "@/components/payments/payments-api";

// "What am I paying for?" – shown at the top of the checkout (PAY-01, PAY-04).
// The price is shown in the single platform currency, never converted.

export function BookingSummary({ booking }: { booking: CheckoutBooking }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          {booking.type === "hotel" ? "Hotel reservation" : "Flight booking"}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-sm">
        <p className="text-base font-semibold">{booking.title}</p>
        <ul className="flex flex-col gap-1 text-muted-foreground">
          {booking.details.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <div className="flex items-center justify-between border-t border-border pt-3">
          <span className="font-medium">Total to pay</span>
          <span className="text-lg font-semibold">
            {formatMoney(booking.amountMinor, booking.currency)}
          </span>
        </div>
      </CardContent>
    </Card>
  );
}
