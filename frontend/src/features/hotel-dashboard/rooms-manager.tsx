"use client";

import Link from "next/link";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { apiFetch } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import { fromMinor, toMinor } from "../moderator-dashboard/errors";
import { EmptyState } from "../moderator-dashboard/states";
import { ConfirmButton, Field, FormStatus, usePaged, useAction } from "../moderator-dashboard/ui";
import type { Room } from "./types";

const FIELDS = ["roomNumber", "type", "beds", "occupancy", "nightlyPrice"];

function RoomForm({ hotelId, room, onDone }: { hotelId: string; room?: Room; onDone?: () => void }) {
  const [roomNumber, setRoomNumber] = useState(room?.roomNumber ?? "");
  const [type, setType] = useState(room?.type ?? "");
  const [beds, setBeds] = useState(String(room?.beds ?? 1));
  const [occupancy, setOccupancy] = useState(String(room?.occupancy ?? 2));
  const [price, setPrice] = useState(room ? fromMinor(room.nightlyPrice) : "");
  const { busy, errors, done, run, fail } = useAction(FIELDS);
  const id = room?.id ?? "new";

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const minor = toMinor(price);
    const fields: Record<string, string> = {};
    if (!roomNumber.trim()) fields.roomNumber = "Enter a room number.";
    if (!type.trim()) fields.type = "Enter a room type, e.g. double.";
    if (!/^[1-9]\d*$/.test(beds)) fields.beds = "Enter a whole number of 1 or more.";
    if (!/^[1-9]\d*$/.test(occupancy)) fields.occupancy = "Enter a whole number of 1 or more.";
    if (minor === null || minor < 1) fields.nightlyPrice = "Enter a price above 0, e.g. 120.00.";
    if (Object.keys(fields).length) return fail(fields);
    const body = { roomNumber: roomNumber.trim(), type: type.trim(), beds: Number(beds), occupancy: Number(occupancy), nightlyPrice: minor };
    const ok = await run(
      () =>
        room
          ? apiFetch(`/hotels/${hotelId}/rooms/${room.id}`, { method: "PATCH", body: JSON.stringify(body) })
          : apiFetch(`/hotels/${hotelId}/rooms`, { method: "POST", body: JSON.stringify(body) }),
      room ? "Room saved." : "Room added.",
    );
    if (ok && !room) {
      setRoomNumber("");
      setType("");
      setPrice("");
    }
    if (ok) onDone?.();
  }

  return (
    <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5" noValidate>
      <Field label="Room number" htmlFor={`r-num-${id}`} error={errors.fields.roomNumber}>
        <Input id={`r-num-${id}`} value={roomNumber} onChange={(e) => setRoomNumber(e.target.value)} aria-invalid={!!errors.fields.roomNumber} />
      </Field>
      <Field label="Type" htmlFor={`r-type-${id}`} error={errors.fields.type}>
        <Input id={`r-type-${id}`} value={type} onChange={(e) => setType(e.target.value)} aria-invalid={!!errors.fields.type} />
      </Field>
      <Field label="Beds" htmlFor={`r-beds-${id}`} error={errors.fields.beds}>
        <Input id={`r-beds-${id}`} inputMode="numeric" value={beds} onChange={(e) => setBeds(e.target.value)} aria-invalid={!!errors.fields.beds} />
      </Field>
      <Field label="Max guests" htmlFor={`r-occ-${id}`} error={errors.fields.occupancy}>
        <Input id={`r-occ-${id}`} inputMode="numeric" value={occupancy} onChange={(e) => setOccupancy(e.target.value)} aria-invalid={!!errors.fields.occupancy} />
      </Field>
      <Field label="Nightly price" htmlFor={`r-price-${id}`} error={errors.fields.nightlyPrice}>
        <Input id={`r-price-${id}`} inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} aria-invalid={!!errors.fields.nightlyPrice} />
      </Field>
      <div className="space-y-2 sm:col-span-2 lg:col-span-5">
        <FormStatus errors={errors} done={done} />
        <Button type="submit" disabled={busy}>{busy ? "Saving..." : room ? "Save room" : "Add room"}</Button>
      </div>
    </form>
  );
}

function RoomRow({ hotelId, room, currency }: { hotelId: string; room: Room; currency: string }) {
  const [editing, setEditing] = useState(false);
  const { busy, errors, run } = useAction();

  return (
    <li className="space-y-3 rounded-md border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-medium">
            Room {room.roomNumber} · <span className="capitalize">{room.type}</span>{" "}
            {!room.active && <Badge variant="outline">Inactive</Badge>}
          </p>
          <p className="text-sm text-muted-foreground">
            {room.beds} bed{room.beds === 1 ? "" : "s"} · up to {room.occupancy} guest{room.occupancy === 1 ? "" : "s"} · {formatMoney(room.nightlyPrice, currency)} / night
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={`/hotel/rooms/${room.id}`} className="inline-flex h-8 items-center rounded-lg border px-2.5 text-sm hover:bg-muted">Availability</Link>
          <Button type="button" size="sm" variant="outline" onClick={() => setEditing((v) => !v)}>{editing ? "Close" : "Edit"}</Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() =>
              void run(
                () => apiFetch(`/hotels/${hotelId}/rooms/${room.id}`, { method: "PATCH", body: JSON.stringify({ active: !room.active }) }),
                room.active ? "Room deactivated." : "Room activated.",
              )
            }
          >
            {room.active ? "Deactivate" : "Activate"}
          </Button>
          <ConfirmButton
            label="Delete"
            title={`Delete room ${room.roomNumber}?`}
            description="This permanently removes the room. Rooms that have ever been reserved cannot be deleted; deactivate them instead."
            confirmLabel="Delete room"
            onConfirm={() => run(() => apiFetch(`/hotels/${hotelId}/rooms/${room.id}`, { method: "DELETE" }), "Room deleted.")}
          />
        </div>
      </div>
      <FormStatus errors={errors} />
      {editing && <RoomForm hotelId={hotelId} room={room} onDone={() => setEditing(false)} />}
    </li>
  );
}

export function RoomsManager({ hotelId, currency, rooms }: { hotelId: string; currency: string; rooms: Room[] }) {
  const { rows, pager } = usePaged(rooms);
  return (
    <div className="space-y-6">
      <section className="space-y-3">
        <h2 className="text-lg font-medium">Add a room</h2>
        <p className="text-sm text-muted-foreground">Prices are in {currency}.</p>
        <RoomForm hotelId={hotelId} />
      </section>
      <section className="space-y-3 border-t pt-6">
        <h2 className="text-lg font-medium">Rooms ({rooms.length})</h2>
        {rooms.length === 0 ? (
          <EmptyState>No rooms yet. Add your first room above.</EmptyState>
        ) : (
          <>
            <ul className="space-y-3">
              {rows.map((room) => (
                <RoomRow key={room.id} hotelId={hotelId} room={room} currency={currency} />
              ))}
            </ul>
            {pager}
          </>
        )}
      </section>
    </div>
  );
}
