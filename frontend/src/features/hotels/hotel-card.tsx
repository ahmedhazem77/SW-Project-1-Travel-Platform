import Image from "next/image";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { formatMoney, plural } from "@/lib/hotels/format";
import { hotelRoutes } from "@/lib/hotels/routes";
import type { SearchItem } from "@/lib/hotels/types";
import { FavouriteButton } from "@/components/favourites/favourite-button";
import { RatingSummary } from "./rating";

export function HotelCard({ item, stayQuery, nights }: { item: SearchItem; stayQuery: string; nights: number }) {
  const { hotel } = item;
  const photo = hotel.photos[0];
  return (
    <Card className="grid gap-0 p-0 sm:grid-cols-[14rem_1fr]">
      <div className="relative aspect-[16/10] bg-muted sm:aspect-auto sm:min-h-40">
        {photo ? (
          <Image src={photo.url} alt={`${hotel.name}, main photo`} fill unoptimized sizes="(min-width: 640px) 224px, 100vw" className="object-cover" />
        ) : (
          <div className="flex size-full items-center justify-center text-xs text-muted-foreground">No photo</div>
        )}
      </div>
      <div className="grid gap-3 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-semibold">
              <Link href={`${hotelRoutes.detail(hotel.id)}?${stayQuery}`} className="hover:underline">
                {hotel.name}
              </Link>
            </h2>
            <p className="text-sm text-muted-foreground">
              {"★".repeat(hotel.starClass)} {hotel.starClass}-star · {hotel.address}
            </p>
          </div>
          <div className="flex items-center gap-3">
            <RatingSummary rating={item.rating} />
            <FavouriteButton type="hotel" id={hotel.id} label={hotel.name} />
          </div>
        </div>
        {hotel.amenities.length > 0 && (
          <p className="text-xs text-muted-foreground">{hotel.amenities.slice(0, 5).join(" · ")}</p>
        )}
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-sm text-muted-foreground">From</p>
            <p className="text-xl font-semibold tabular-nums">
              {formatMoney(item.matchingNightlyPrice, item.currency)}
              <span className="text-sm font-normal text-muted-foreground"> / night</span>
            </p>
            <p className="text-xs text-muted-foreground">
              {formatMoney(item.matchingNightlyPrice * nights, item.currency)} for {plural(nights, "night")} (cheapest room)
            </p>
          </div>
          <Link href={`${hotelRoutes.detail(hotel.id)}?${stayQuery}`} className={buttonVariants()}>
            View rooms
          </Link>
        </div>
      </div>
    </Card>
  );
}
