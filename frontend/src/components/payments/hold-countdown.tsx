"use client";

import { useEffect, useState } from "react";
import { Clock } from "lucide-react";

import { cn } from "@/lib/utils";

// Shows how long the 10-minute hold has left (HTL-18 / FLT-22, PAY-01).
// Calls onExpire() once when the time runs out.

function secondsLeft(expiresAt: string): number {
  return Math.max(
    0,
    Math.floor((new Date(expiresAt).getTime() - Date.now()) / 1000),
  );
}

type HoldCountdownProps = {
  expiresAt: string;
  onExpire: () => void;
};

export function HoldCountdown({ expiresAt, onExpire }: HoldCountdownProps) {
  const [left, setLeft] = useState(() => secondsLeft(expiresAt));

  useEffect(() => {
    // Tick every second; state is only changed inside the timer callback.
    const timer = setInterval(() => {
      const next = secondsLeft(expiresAt);
      setLeft(next);
      if (next === 0) {
        clearInterval(timer);
        onExpire();
      }
    }, 1000);
    return () => clearInterval(timer);
  }, [expiresAt, onExpire]);

  const minutes = Math.floor(left / 60);
  const seconds = String(left % 60).padStart(2, "0");
  const urgent = left <= 60; // last minute -> amber

  return (
    <div
      role="timer"
      aria-live="polite"
      className={cn(
        "flex items-center gap-2 rounded-lg border px-4 py-3 text-sm",
        urgent
          ? "border-amber-300 bg-amber-50 text-amber-900"
          : "border-border bg-white text-foreground",
      )}
    >
      <Clock className="size-4" aria-hidden="true" />
      <span>
        Your booking is held for{" "}
        <strong className="tabular-nums">
          {minutes}:{seconds}
        </strong>{" "}
        more. Complete the payment before the time runs out.
      </span>
    </div>
  );
}
