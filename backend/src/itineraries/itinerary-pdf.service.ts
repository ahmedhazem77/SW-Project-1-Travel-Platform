import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';

import { ReferenceLookupService } from '../reference/reference-lookup.service';
import { currencyDecimals, ItinerariesService } from './itineraries.service';

function money(amountMinor: number, currency: string): string {
  let digits = 2;
  try {
    digits = currencyDecimals(currency);
  } catch {
    // unknown code: fall back to two decimals
  }
  return `${(amountMinor / 10 ** digits).toFixed(digits)} ${currency}`;
}

/** ITN-28: renders an owned itinerary as an A4 PDF. */
@Injectable()
export class ItineraryPdfService {
  constructor(
    private readonly itineraries: ItinerariesService,
    private readonly reference: ReferenceLookupService,
  ) {}

  async render(itineraryId: string, userId: string): Promise<Buffer> {
    const it = await this.itineraries.findOne(itineraryId, userId);
    const budget = await this.itineraries.calculateBudget(itineraryId, userId);
    const cityNames = new Map<string, string>();
    const cityIds = new Set<string>([
      ...it.days.map((d) => String(d.cityId)),
      ...it.transportCosts.flatMap((tc) => [String(tc.fromCityId), String(tc.toCityId)]),
    ]);
    for (const cityId of cityIds) {
      const city = await this.reference.findCity(cityId);
      cityNames.set(cityId, city?.name ?? 'Unknown city');
    }
    const cityName = (id: unknown) => cityNames.get(String(id)) ?? 'Unknown city';
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({
        size: 'A4',
        margin: 50,
        info: { Title: it.title },
      });
      const chunks: Buffer[] = [];
      doc.on('data', (c: Buffer) => chunks.push(c));
      doc.on('end', () => resolve(Buffer.concat(chunks)));
      doc.on('error', reject);

      // Built-in Helvetica covers Latin text only; other characters are dropped.
      const t = (s: unknown) =>
        String(s ?? '').replace(/[^\x20-\x7E\u00A0-\u00FF]/g, '?');
      doc.font('Helvetica-Bold').fontSize(22).text(t(it.title));
      doc.font('Helvetica').fontSize(11);
      doc.text(`Starts: ${it.startDate.toISOString().slice(0, 10)}`);
      for (const day of it.days) {
        const dayId = String((day as typeof day & { _id: unknown })._id);
        const date = new Date(it.startDate);
        date.setUTCDate(date.getUTCDate() + day.order - 1);
        doc.moveDown();
        doc
          .font('Helvetica-Bold')
          .fontSize(14)
          .text(
            `Day ${day.order} - ${date.toISOString().slice(0, 10)} - ${t(cityName(day.cityId))}`,
          );
        doc.font('Helvetica').fontSize(11);
        if (day.notes) doc.text(t(day.notes));
        if (!day.activities.length) doc.text('No activities planned.');
        for (const a of day.activities) {
          const cost =
            a.costMinor !== undefined && a.costMinor !== null && a.costCurrency
              ? ` (${money(a.costMinor, t(a.costCurrency))})`
              : '';
          doc.text(`- ${a.time ? `${a.time} ` : ''}${t(a.title)}${cost}`);
          if (a.description) doc.text(`    ${t(a.description)}`);
        }
        for (const b of day.budgets) {
          doc.text(
            `Budget: ${t(b.category)} ${money(b.amountMinor, t(b.currency))}`,
          );
        }
        for (const tc of it.transportCosts) {
          if (String(tc.dayId) !== dayId) continue;
          doc.text(
            `Transport: ${t(cityName(tc.fromCityId))} to ${t(cityName(tc.toCityId))} by ${t(tc.mode)} ${money(tc.amountMinor, t(tc.currency))}`,
          );
        }
      }
      doc.moveDown();
      doc.font('Helvetica-Bold').fontSize(14).text('Budget summary');
      doc.font('Helvetica').fontSize(11);
      if (!budget.currencies.length) doc.text('No costs recorded.');
      for (const c of budget.currencies) {
        const cur = t(c.currency);
        doc.text(`${cur}:`);
        doc.text(`    Food: ${money(c.foodMinor, cur)}`);
        doc.text(`    Accommodation: ${money(c.accommodationMinor, cur)}`);
        doc.text(`    Local transportation: ${money(c.localTransportationMinor, cur)}`);
        doc.text(`    Activities: ${money(c.activitiesMinor, cur)}`);
        doc.text(`    Intercity transportation: ${money(c.intercityTransportationMinor, cur)}`);
        doc.font('Helvetica-Bold').text(`    Total: ${money(c.totalMinor, cur)}`);
        doc.font('Helvetica');
      }
      doc.end();
    });
  }
}
