"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { remainingHoldSeconds } from "@/lib/reservation-checkout/hold-clock.mjs";

export function CheckoutHoldClock({
  expiresAt,
  mapHref,
}: {
  expiresAt: string;
  mapHref: string;
}) {
  const [remaining, setRemaining] = useState<number | null>(null);

  useEffect(() => {
    function tick() {
      setRemaining(remainingHoldSeconds(expiresAt));
    }
    tick();
    const interval = window.setInterval(tick, 1000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [expiresAt]);

  return (
    <div>
      <p>
        Estimated hold time remaining:{" "}
        <strong>
          {remaining === null
            ? "Checking…"
            : Math.floor(remaining / 60) +
              ":" +
              String(remaining % 60).padStart(2, "0")}
        </strong>
        . The server determines actual expiry.
      </p>
      {remaining === 0 ? (
        <p role="alert">
          The displayed hold time has ended.{" "}
          <Link href={mapHref}>Return to the live booking map</Link> to choose
          available dates again. This timer does not extend or release holds.
        </p>
      ) : null}
    </div>
  );
}
