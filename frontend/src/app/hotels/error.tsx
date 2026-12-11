"use client";

import { Button } from "@/components/ui/button";
import { Notice } from "@/components/flight-bookings/states";

export default function HotelsError({ retry }: { error: Error; retry: () => void }) {
  return (
    <main className="mx-auto grid w-full max-w-3xl content-start gap-4 px-4 py-8">
      <Notice kind="error" title="Something went wrong with the hotel pages">
        Please try again in a moment.
      </Notice>
      <div>
        <Button onClick={() => retry()}>Try again</Button>
      </div>
    </main>
  );
}
