"use client";

const button = "inline-flex min-h-10 items-center gap-2 rounded-lg border bg-card px-4 py-2 text-sm font-medium hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring";

export function ExportActions({ itineraryId }: { itineraryId: string }) {
  return <div className="flex flex-wrap gap-2 print:hidden">
    <a href={`/api/itineraries/${encodeURIComponent(itineraryId)}/pdf`} className={button} download>Export PDF</a>
    <button type="button" className={button} onClick={() => window.print()}>Print</button>
  </div>;
}
