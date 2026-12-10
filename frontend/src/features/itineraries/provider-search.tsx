"use client";

import { useEffect, useState, type FormEvent } from "react";
import Image from "next/image";
import { ApiError } from "@/lib/api";
import { PlannerIcon, formatTripDate } from "./planner-ui";
import { money, toMinor, digits } from "./budget-model";

import { searchAirports, searchHotelsForTrip, searchFlightsForTrip, type Airport, type AirportPage, type HotelPage, type FlightPage, type FlightLeg, type FlightResult, type SearchParams } from "./provider-search-api";
import type { Itinerary, ItineraryDay } from "./types";
import type { City } from "./reference";

const flightCurrency = process.env.NEXT_PUBLIC_PLATFORM_CURRENCY || "USD";

const field = "h-10 w-full rounded-lg border border-input bg-background px-3 text-sm disabled:opacity-50";
const button = "inline-flex min-h-9 items-center justify-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium hover:bg-muted disabled:opacity-50";
const primary = "inline-flex min-h-10 items-center justify-center rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90 disabled:opacity-50";
const label = "space-y-1.5 text-sm font-medium";
function message(error: unknown) {
  return error instanceof ApiError && error.status === 401 ? "Your session expired. Sign in and try again." : error instanceof Error ? error.message : "Search failed. Please try again.";
}
function dateAt(itinerary: Itinerary, order: number) {
  const d = new Date(itinerary.startDate.slice(0, 10) + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + order - 1);
  return d.toISOString().slice(0, 10);
}
function PageControls({ page, totalPages, busy, onPage }: { page: number; totalPages: number; busy: boolean; onPage: (page: number) => void }) {
  if (totalPages <= 1) return null;
  return <div className="flex flex-wrap items-center justify-between gap-2 text-sm"><button type="button" className={button} disabled={busy || page <= 1} onClick={() => onPage(page - 1)}>Previous</button><span className="text-muted-foreground">Page {page} of {totalPages}</span><button type="button" className={button} disabled={busy || page >= totalPages} onClick={() => onPage(page + 1)}>Next</button></div>;
}
function Hotels({ itinerary, groups, cities }: { itinerary: Itinerary; groups: { cityId: string; days: ItineraryDay[] }[]; cities: City[] }) {
  const [dayId, setDayId] = useState(groups[0].days[0]._id);
  const [guests, setGuests] = useState("1");
  const [rooms, setRooms] = useState("1");
  const [sort, setSort] = useState("id");
  const [rating, setRating] = useState("");
  const [result, setResult] = useState<HotelPage | null>(null);
  const [submitted, setSubmitted] = useState<SearchParams | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const group = groups.find(g => g.days[0]._id === dayId) ?? groups[0];
  const start = dateAt(itinerary, group.days[0].order);
  const end = dateAt(itinerary, group.days[group.days.length - 1].order + 1);
  const cityName = (id: string) => cities.find(c => c.id === id)?.name ?? "Destination";
  async function run(params: SearchParams, page = 1) {
    if (busy) return;
    setBusy(true); setError(""); setResult(null); setSubmitted(params);
    try { setResult(await searchHotelsForTrip(itinerary._id, params, page)); }
    catch (err) { setError(message(err)); }
    finally { setBusy(false); }
  }
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (![Number(guests), Number(rooms)].every(n => Number.isSafeInteger(n) && n >= 1)) { setError("Enter positive guest and room counts."); return; }
    void run({ dayId, guests: Number(guests), roomCount: Number(rooms), sort, minRating: rating });
  }
  return <div className="space-y-5">
    <form onSubmit={submit} className="space-y-4"><fieldset disabled={busy} className="grid gap-3 sm:grid-cols-2">
      <label className={`${label} sm:col-span-2`}>City group<select className={field} value={dayId} onChange={e => setDayId(e.target.value)}>{groups.map(g => <option key={g.days[0]._id} value={g.days[0]._id}>{cityName(g.cityId)} · Day {g.days[0].order}{g.days.length > 1 ? `–${g.days[g.days.length - 1].order}` : ""}</option>)}</select></label>
      <div className="rounded-xl bg-muted/50 p-3 sm:col-span-2"><p className="text-xs text-muted-foreground">Stay dates derived from your itinerary</p><p className="mt-1 font-semibold">{formatTripDate(start)} → {formatTripDate(end)}</p></div>
      <label className={label}>Guests<input className={field} type="number" min="1" step="1" required value={guests} onChange={e => setGuests(e.target.value)}/></label>
      <label className={label}>Rooms<input className={field} type="number" min="1" step="1" required value={rooms} onChange={e => setRooms(e.target.value)}/></label>
      <label className={label}>Sort by<select className={field} value={sort} onChange={e => setSort(e.target.value)}><option value="id">Default</option><option value="priceAsc">Lowest price</option><option value="priceDesc">Highest price</option><option value="ratingDesc">Highest rating</option><option value="ratingAsc">Lowest rating</option></select></label>
      <label className={label}>Minimum review rating<select className={field} value={rating} onChange={e => setRating(e.target.value)}><option value="">Any rating</option>{[1,2,3,4,5].map(n => <option key={n} value={n}>{n}+</option>)}</select></label>
    </fieldset><button type="submit" className={primary} disabled={busy}>{busy ? "Searching…" : "Search hotels"}</button></form>
    {error && <p role="alert" className="rounded-lg bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}
    {busy && <p role="status" className="text-sm text-muted-foreground">Checking hotel availability…</p>}
    {result && <div className="space-y-3" aria-live="polite"><p className="text-sm text-muted-foreground">{result.total} matching hotels · {formatTripDate(result.checkIn)} – {formatTripDate(result.checkOut)}</p>
      {!result.items.length && <p className="rounded-xl border border-dashed p-5 text-sm text-muted-foreground">No hotels match this stay. Try another city group or guest and room counts.</p>}
      {result.items.map(row => <article key={row.hotel.id} className="space-y-3 rounded-xl border bg-card p-4"><div className="flex flex-wrap justify-between gap-3"><div><h4 className="font-semibold">{row.hotel.name}</h4><p className="text-sm text-muted-foreground">{row.hotel.address}</p><p className="mt-1 text-xs text-muted-foreground">{row.hotel.starClass} stars · {row.rating.average === null ? "Not yet rated" : `${row.rating.average}/5 (${row.rating.count} reviews)`}</p></div><div className="text-right"><p className="font-semibold">{money(row.matchingNightlyPrice, row.currency)}</p><p className="text-xs text-muted-foreground">Matching nightly price</p></div></div>
        {row.hotel.amenities.length > 0 && <p className="text-xs text-muted-foreground">{row.hotel.amenities.join(" · ")}</p>}
        {row.rooms.length > 0 && <details><summary className="cursor-pointer text-sm font-medium">Available room preview ({row.rooms.length})</summary><div className="mt-2 space-y-2">{row.rooms.map(room => <div key={room.id} className="flex flex-wrap justify-between gap-2 rounded-lg bg-muted/40 p-2 text-sm"><span>{room.type} · up to {room.occupancy} guests</span><span>{money(room.stayTotal ?? room.nightlyPrice, row.currency)} {room.stayTotal === undefined ? "/ night" : "for stay"}</span></div>)}</div></details>}
      </article>)}
      <PageControls page={result.page} totalPages={Math.ceil(result.total / result.limit)} busy={busy} onPage={p => { if (submitted) void run(submitted, p); }}/>
    </div>}
  </div>;
}
function OriginPicker({ value, onChange, disabled }: { value: Airport | null; onChange: (a: Airport) => void; disabled: boolean }) {
  const [text, setText] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const [state, setState] = useState<{ key: string; result?: AirportPage; error?: string } | null>(null);
  const key = JSON.stringify([query,page,retry]);
  useEffect(() => { let active = true; searchAirports(query, page).then(result => { if(active) setState({key,result}); }).catch(err => { if(active) setState({key,error:message(err)}); }); return () => { active = false; }; }, [query,page,key]);
  const current = state?.key === key ? state : null;
  return <div className="space-y-2 sm:col-span-2"><label htmlFor="trip-origin-query" className="text-sm font-medium">Find origin airport</label><div className="flex gap-2"><input id="trip-origin-query" className={field} maxLength={100} value={text} onChange={e=>setText(e.target.value)} placeholder="Airport code, name or city" disabled={disabled}/><button type="button" className={button} disabled={disabled} onClick={()=>{setQuery(text.trim());setPage(1);setRetry(n=>n+1);}}>Find</button></div>
    {!current && <p role="status" className="text-xs text-muted-foreground">Loading airports…</p>}
    {current?.error && <p role="alert" className="text-sm text-destructive">{current.error} <button type="button" className="underline" onClick={()=>setRetry(n=>n+1)}>Retry</button></p>}
    {current?.result && <><label className={label}>Origin airport<select className={field} value={value?.id ?? ""} required disabled={disabled} onChange={e=>{const found=current.result?.items.find(a=>a.id===e.target.value);if(found) onChange(found);}}><option value="">Select an airport</option>{value && !current.result.items.some(a=>a.id===value.id) && <option value={value.id}>{value.iataCode} · {value.name}</option>}{current.result.items.map(a=><option key={a.id} value={a.id}>{a.iataCode} · {a.name}{a.city ? ` (${a.city})` : ""}</option>)}</select></label>{!current.result.items.length && <p className="text-xs text-muted-foreground">No matching airports.</p>}<PageControls page={page} totalPages={current.result.meta.totalPages} busy={disabled} onPage={setPage}/></>}
  </div>;
}
function airlineLogoUrl(value?: string): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password ||
        ["example.com", "example.org", "example.net"].some(host => url.hostname === host || url.hostname.endsWith(`.${host}`))) return null;
    return url.href;
  } catch { return null; }
}

function AirlineMark({ airline }: { airline: FlightResult["airline"] }) {
  const url = airlineLogoUrl(airline.logoUrl ?? undefined);
  const [failedUrl, setFailedUrl] = useState<string | null>(null);
  return <div className="flex size-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border bg-background text-xs font-semibold text-primary" aria-hidden="true">
    {url && failedUrl !== url ? <Image src={url} alt="" width={36} height={36} unoptimized referrerPolicy="no-referrer" className="size-9 object-contain" onError={() => setFailedUrl(url)} /> : airline.code}
  </div>;
}

// These timestamps already contain airport-local wall-clock times. Do not
// parse them into the viewer's timezone when displaying departure/arrival.
function localFlightTime(value: string) {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})(?::\d{2}(?:\.\d+)?)?(Z|[+-]\d{2}:\d{2})?$/.exec(value);
  if (!match) return { date: "Date unavailable", time: "--:--", zone: "Local time" };
  return { date: formatTripDate(match[1]), time: match[2], zone: match[3] === "Z" ? "UTC" : match[3] ? `UTC${match[3]}` : "Local time" };
}

function FlightEndpoint({ airport, timestamp, arrival = false }: { airport: Airport; timestamp: string; arrival?: boolean }) {
  const local = localFlightTime(timestamp);
  return <div className={`min-w-0 ${arrival ? "text-right" : "text-left"}`}>
    <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{arrival ? "Arrival" : "Departure"}</p>
    <p className="mt-1 text-2xl font-semibold tabular-nums sm:text-3xl">{local.time}</p>
    <p className="mt-1 font-semibold">{airport.iataCode}</p>
    <p className="break-words text-xs text-muted-foreground">{airport.name}</p>
    <p className="mt-2 text-xs text-muted-foreground">{local.date}</p>
    <p className="text-xs text-muted-foreground">{local.zone}</p>
  </div>;
}

function LegResults({ leg, title }: { leg: FlightLeg; title: string }) {
  return <div className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h4 className="text-base font-semibold">{title}</h4>
      <span className="rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground">{leg.meta.total} {leg.meta.total === 1 ? "flight" : "flights"}</span>
    </div>
    {!leg.items.length && <p className="rounded-xl border border-dashed p-5 text-sm text-muted-foreground">No available flights for this page and date.</p>}
    {leg.items.map(f => <article key={f.flightId} className="overflow-hidden rounded-2xl border bg-card shadow-sm">
      <header className="flex items-center gap-3 border-b px-4 py-3 sm:px-5">
        <AirlineMark airline={f.airline} />
        <div className="min-w-0"><h5 className="break-words font-semibold">{f.airline.name}</h5><p className="text-xs text-muted-foreground">Flight {f.flightNumber}</p></div>
        <span className="ml-auto shrink-0 rounded-full bg-muted px-2.5 py-1 text-xs font-medium">Direct</span>
      </header>
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(50px,0.65fr)_minmax(0,1fr)] items-start gap-2 p-4 sm:gap-4 sm:p-5">
        <FlightEndpoint airport={f.origin} timestamp={f.departureLocal} />
        <div className="pt-6 text-center text-xs text-muted-foreground">
          <p className="whitespace-nowrap font-medium tabular-nums">{Math.floor(f.durationMinutes / 60)}h {f.durationMinutes % 60}m</p>
          <div className="my-2 flex items-center gap-1" aria-hidden="true"><span className="size-1.5 rounded-full border border-current"/><span className="h-px flex-1 bg-border"/><span className="text-primary">&rarr;</span><span className="h-px flex-1 bg-border"/><span className="size-1.5 rounded-full bg-current"/></div>
          <p>Local times</p>
        </div>
        <FlightEndpoint airport={f.destination} timestamp={f.arrivalLocal} arrival />
      </div>
      <div className="space-y-2 border-t bg-muted/25 p-4 sm:p-5">
        {f.cabins.map(c => <div key={c.cabinClass} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-background px-4 py-3 text-sm">
          <div className="min-w-0 space-y-1">
            <p className="font-semibold capitalize">{c.cabinClass.replaceAll("_", " ")}</p>
            <p className="text-xs text-muted-foreground">{c.availableSeats} available {c.availableSeats === 1 ? "seat" : "seats"}</p>
            <p className="text-xs text-muted-foreground">{c.freeBags} free {c.freeBags === 1 ? "bag" : "bags"}{c.freeBags > 0 ? ` · ${c.maxBagKg} kg per bag` : ""}</p>
          </div>
          <div className="ml-auto text-right"><p className="text-lg font-semibold tabular-nums text-primary">{money(c.totalPriceMinor, flightCurrency)}</p><p className="text-xs text-muted-foreground">Total fare · platform currency</p></div>
        </div>)}
      </div>
    </article>)}
  </div>;
}
function Flights({ itinerary, days, firstCity }: { itinerary: Itinerary; days: ItineraryDay[]; firstCity: City | undefined }) {
  const [origin, setOrigin] = useState<Airport | null>(null);
  const [destination, setDestination] = useState("");
  const [airportState, setAirportState] = useState<{ key: string; rows?: Airport[]; error?: string } | null>(null);
  const [retry, setRetry] = useState(0);
  const [tripType, setTripType] = useState<"one_way" | "round_trip">("one_way");
  const [departure, setDeparture] = useState(dateAt(itinerary, days[0].order));
  const [returnDate, setReturnDate] = useState(dateAt(itinerary, days[days.length - 1].order));
  const [adults, setAdults] = useState("1"); const [children, setChildren] = useState("0"); const [infants, setInfants] = useState("0");
  const [cabin, setCabin] = useState(""); const [sort, setSort] = useState("price"); const [order, setOrder] = useState("asc");
  const [minPrice,setMinPrice]=useState(""); const [maxPrice,setMaxPrice]=useState("");
  const [result, setResult] = useState<FlightPage | null>(null); const [submitted, setSubmitted] = useState<SearchParams | null>(null);
  const [busy,setBusy] = useState(false); const [error,setError] = useState("");
  const cityName = firstCity?.name ?? ""; const cityCode = firstCity?.code ?? ""; const airportKey = JSON.stringify([cityName,cityCode,retry]);
  useEffect(()=>{let active=true; if (!cityName) return; async function load(){try{const rows:Airport[]=[];for(const term of [...new Set([cityName,cityCode].filter(Boolean))]){let page=1;let count=1;do{const res=await searchAirports(term,page);rows.push(...res.items);count=res.meta.totalPages;page++;}while(page<=count && active);}const names=new Set([cityName,cityCode].map(s=>s.trim().toLowerCase()));const unique=[...new Map(rows.filter(a=>a.city && names.has(a.city.trim().toLowerCase())).map(a=>[a.id,a])).values()];if(active)setAirportState({key:airportKey,rows:unique});}catch(err){if(active)setAirportState({key:airportKey,error:message(err)});}}void load();return()=>{active=false;};},[cityName,cityCode,airportKey]);
  const airportResult=airportState?.key===airportKey?airportState:null;
  const options=airportResult?.rows ?? [];
  const selectedDestination=options.some(a=>a.id===destination)?destination:options.length===1?options[0].id:"";
  async function run(params: SearchParams,page=1){if(busy)return;setBusy(true);setError("");setResult(null);setSubmitted(params);try{setResult(await searchFlightsForTrip(itinerary._id,params,page));}catch(err){setError(message(err));}finally{setBusy(false);}}
  function submit(e:FormEvent<HTMLFormElement>){e.preventDefault();if(!origin || !selectedDestination){setError("Select an origin and destination airport.");return;}if(origin.id===selectedDestination){setError("Choose a different origin airport.");return;}if(![Number(adults),Number(children),Number(infants)].every(n=>Number.isInteger(n)&&n>=0&&n<=100)||Number(adults)<1||Number(infants)>Number(adults)){setError("At least one adult is required; infants cannot outnumber adults.");return;}if(!departure || (tripType==="round_trip" && (!returnDate || returnDate<departure))){setError("Choose valid departure and return dates.");return;}const low=minPrice.trim()?toMinor(minPrice,flightCurrency):undefined; const high=maxPrice.trim()?toMinor(maxPrice,flightCurrency):undefined; if((low!==undefined&&(!Number.isSafeInteger(low)||low<0))||(high!==undefined&&(!Number.isSafeInteger(high)||high<0))||(low!==undefined&&high!==undefined&&low>high)){setError("Enter a valid price range.");return;} void run({origin:origin.id,destination:selectedDestination,tripType,departureDate:departure,returnDate:tripType==="round_trip"?returnDate:"",adults:Number(adults),children:Number(children),infants:Number(infants),cabinClass:cabin,sortBy:sort,sortOrder:order,minPrice:low??"",maxPrice:high??""});}
  return <div className="space-y-5"><form className="space-y-4" onSubmit={submit}><fieldset className="grid gap-3 sm:grid-cols-2" disabled={busy}>
    <OriginPicker value={origin} onChange={setOrigin} disabled={busy}/>
    <label className={`${label} sm:col-span-2`}>Destination airport · {cityName || "first itinerary city"}<select className={field} required value={selectedDestination} disabled={!options.length} onChange={e=>setDestination(e.target.value)}><option value="">Select destination airport</option>{options.map(a=><option key={a.id} value={a.id}>{a.iataCode} · {a.name}</option>)}</select><span className="block text-xs font-normal text-muted-foreground">Destination airports are limited to the city of your first itinerary day. To change that city, edit or reorder your trip days.</span></label>
    {!firstCity && <p className="text-xs text-muted-foreground sm:col-span-2">Waiting for destination reference data.</p>}{firstCity && !airportResult && <p role="status" className="text-xs text-muted-foreground sm:col-span-2">Finding airports for the first city…</p>}{airportResult?.error && <p role="alert" className="text-sm text-destructive sm:col-span-2">{airportResult.error} <button type="button" className="underline" onClick={()=>setRetry(n=>n+1)}>Retry</button></p>}{airportResult?.rows?.length===0 && <p className="text-sm text-muted-foreground sm:col-span-2">No airport is mapped to this city.</p>}
    <label className={`${label} sm:col-span-2`}>Trip type<select className={field} value={tripType} onChange={e=>setTripType(e.target.value as typeof tripType)}><option value="one_way">One way</option><option value="round_trip">Round trip</option></select></label>
    <label className={label}>Departure date<input className={field} type="date" required value={departure} onChange={e=>setDeparture(e.target.value)}/></label>{tripType==="round_trip" && <label className={label}>Return date<input className={field} type="date" required min={departure} value={returnDate} onChange={e=>setReturnDate(e.target.value)}/></label>}
    <p className="text-xs text-muted-foreground sm:col-span-2">Dates default to the first and last itinerary days. You may change them for your search.</p>
    {([{name:"Adults (12+)",value:adults,set:setAdults,min:1},{name:"Children (2–11)",value:children,set:setChildren,min:0},{name:"Infants (under 2)",value:infants,set:setInfants,min:0}]).map(p=><label key={p.name} className={label}>{p.name}<input className={field} type="number" required min={p.min} max="100" step="1" value={p.value} onChange={e=>p.set(e.target.value)}/></label>)}
    <label className={label}>Cabin<select className={field} value={cabin} onChange={e=>setCabin(e.target.value)}><option value="">Any cabin</option>{["economy","premium_economy","business","first"].map(c=><option key={c} value={c}>{c.replaceAll("_"," ")}</option>)}</select></label>
    <label className={label}>Minimum total fare ({flightCurrency})<input type="number" min="0" step={digits(flightCurrency)?"0.01":"1"} className={field} value={minPrice} onChange={e=>setMinPrice(e.target.value)} /></label><label className={label}>Maximum total fare ({flightCurrency})<input type="number" min="0" step={digits(flightCurrency)?"0.01":"1"} className={field} value={maxPrice} onChange={e=>setMaxPrice(e.target.value)} /></label>
    <label className={label}>Sort by<select className={field} value={sort} onChange={e=>setSort(e.target.value)}><option value="price">Price</option><option value="duration">Duration</option><option value="departure_time">Departure time</option></select></label><label className={label}>Order<select className={field} value={order} onChange={e=>setOrder(e.target.value)}><option value="asc">Ascending</option><option value="desc">Descending</option></select></label>
  </fieldset><button type="submit" className={primary} disabled={busy || !origin || !selectedDestination}>{busy?"Searching…":"Search flights"}</button></form>
  {error && <p role="alert" className="rounded-lg bg-destructive/5 p-3 text-sm text-destructive">{error}</p>}{busy && <p role="status" className="text-sm text-muted-foreground">Checking flight availability…</p>}{result && <div className="space-y-5" aria-live="polite"><LegResults leg={result.outbound} title="Outbound flights"/>{result.inbound && <LegResults leg={result.inbound} title="Return flights"/>}<PageControls page={result.outbound.meta.page} totalPages={Math.max(result.outbound.meta.totalPages,result.inbound?.meta.totalPages ?? 0)} busy={busy} onPage={p=>{if(submitted)void run(submitted,p);}}/></div>}</div>;
}
export function ProviderSearch({ itinerary, cities }: { itinerary: Itinerary; cities: City[] }) {
  const [tab,setTab]=useState<"hotels"|"flights">("hotels");
  const days=[...itinerary.days].sort((a,b)=>a.order-b.order);
  const groups:{cityId:string;days:ItineraryDay[]}[]=[];
  for(const day of days){const last=groups[groups.length-1];if(last?.cityId===day.cityId)last.days.push(day);else groups.push({cityId:day.cityId,days:[day]});}
  const key=JSON.stringify([itinerary._id,itinerary.startDate,days.map(d=>[d._id,d.order,d.cityId])]);
  return <section className="rounded-2xl border bg-card p-5 shadow-sm sm:p-6" aria-label="Hotel and flight search"><details><summary className="cursor-pointer"><span className="inline-flex items-center gap-2 font-semibold"><PlannerIcon name="pin"/> Find hotels &amp; flights</span></summary><p className="mt-2 text-sm text-muted-foreground">Search real availability using your itinerary destinations and dates. Searching does not create a booking or change your budget.</p>{!days.length?<p className="mt-4 text-sm text-muted-foreground">Add a trip day to start searching.</p>:<><div className="my-5 flex gap-2" aria-label="Search type"><button type="button" aria-pressed={tab==="hotels"} className={tab==="hotels"?primary:button} onClick={()=>setTab("hotels")}>Hotels</button><button type="button" aria-pressed={tab==="flights"} className={tab==="flights"?primary:button} onClick={()=>setTab("flights")}>Flights</button></div>{tab==="hotels"?<Hotels key={key} itinerary={itinerary} groups={groups} cities={cities}/>:<Flights key={key} itinerary={itinerary} days={days} firstCity={cities.find(c=>c.id===days[0].cityId)}/>}</>}</details></section>;
}
