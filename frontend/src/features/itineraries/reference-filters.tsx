"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { getReferenceList, type Country, type City } from "./reference";

const inputClass = "h-11 w-full rounded-lg border border-input bg-background px-3 text-sm";

export function ReferenceFilters({ initialCountryId, initialCityId, initialCityQuery }: {
  initialCountryId: string;
  initialCityId: string;
  initialCityQuery: string;
}) {
  const [countries, setCountries] = useState<Country[]>([]);
  const [countriesStatus, setCountriesStatus] = useState<"loading" | "ready" | "error">("loading");
  const [countryId, setCountryId] = useState(initialCountryId);
  const [cityId, setCityId] = useState(initialCityId);
  const [cityQuery, setCityQuery] = useState(initialCityQuery);
  const [cityResult, setCityResult] = useState<{ key: string; data: City[]; error?: boolean } | null>(null);
  const countryCode = countries.find((country) => country.id === countryId)?.code ?? "";
  const keyword = cityQuery.trim();
  const canSearch = (!countryId || Boolean(countryCode)) && (Boolean(countryCode) || keyword.length >= 2);
  const key = `${countryCode}:${keyword}`;
  const cities = canSearch && cityResult?.key === key ? cityResult.data : [];

  useEffect(() => {
    let active = true;
    getReferenceList<Country>(apiFetch, "/countries").then((data) => {
      if (active) { setCountries(data); setCountriesStatus("ready"); }
    }).catch(() => { if (active) setCountriesStatus("error"); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!canSearch) return;
    let active = true;
    const timer = setTimeout(() => {
      const filters: Record<string, string> = {};
      if (countryCode) filters.country = countryCode;
      if (keyword) filters.q = keyword;
      getReferenceList<City>(apiFetch, "/cities", filters).then((data) => {
        if (active) setCityResult({ key, data });
      }).catch(() => { if (active) setCityResult({ key, data: [], error: true }); });
    }, 250);
    return () => { active = false; clearTimeout(timer); };
  }, [canSearch, countryCode, keyword, key]);

  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-2">
        <label htmlFor="countryId" className="text-sm font-medium">Country</label>
        <select id="countryId" name="countryId" value={countryId} className={inputClass}
          onChange={(event) => { setCountryId(event.target.value); setCityId(""); setCityQuery(""); }}>
          <option value="">All countries</option>
          {countryId && !countries.some((country) => country.id === countryId) && <option value={countryId}>Selected country</option>}
          {countries.map((country) => <option key={country.id} value={country.id}>{country.name}</option>)}
        </select>
        {countriesStatus === "loading" && <p className="text-xs text-muted-foreground">Loading countries...</p>}
        {countriesStatus === "error" && <p role="alert" className="text-xs text-destructive">Unable to load countries. Refresh to retry.</p>}
      </div>
      <div className="space-y-2">
        <label htmlFor="cityQuery" className="text-sm font-medium">City</label>
        <input id="cityQuery" name="cityQuery" value={cityQuery} maxLength={100} className={inputClass}
          placeholder="Search for a city"
          onChange={(event) => { setCityQuery(event.target.value); setCityId(""); }} />
        <select aria-label="Select city" name="cityId" value={cityId} className={inputClass}
          onChange={(event) => setCityId(event.target.value)}>
          <option value="">All cities</option>
          {cityId && !cities.some((city) => city.id === cityId) && <option value={cityId}>Selected city</option>}
          {cities.map((city) => <option key={city.id} value={city.id}>{city.name} ({city.country.code})</option>)}
        </select>
        {!canSearch && <p className="text-xs text-muted-foreground">Select a country or type at least two letters to find cities.</p>}
        {canSearch && cityResult?.key !== key && <p className="text-xs text-muted-foreground">Loading cities...</p>}
        {canSearch && cityResult?.key === key && cityResult.error && <p role="alert" className="text-xs text-destructive">Unable to load cities. Change the search to retry.</p>}
      </div>
    </div>
  );
}