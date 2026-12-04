import { Injectable } from '@nestjs/common';
import PDFDocument from 'pdfkit';

import { ItinerariesService } from './itineraries.service';

/** ITN-28: renders an owned itinerary as an A4 PDF. */
@Injectable()
export class ItineraryPdfService {
  constructor(private readonly itineraries: ItinerariesService) {}

  async render(itineraryId: string, userId: string): Promise<Buffer> {
    const it = await this.itineraries.findOne(itineraryId, userId);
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
        doc.moveDown();
        doc.font('Helvetica-Bold').fontSize(14).text(`Day ${day.order}`);
        doc.font('Helvetica').fontSize(11);
        if (day.notes) doc.text(t(day.notes));
        if (!day.activities.length) doc.text('No activities planned.');
        for (const a of day.activities) {
          doc.text(`- ${a.time ? `${a.time} ` : ''}${t(a.title)}`);
          if (a.description) doc.text(`    ${t(a.description)}`);
        }
        for (const b of day.budgets) {
          doc.text(
            `Budget: ${t(b.category)} ${(b.amountMinor / 100).toFixed(2)} ${t(b.currency)}`,
          );
        }
      }
      doc.end();
    });
  }
}
