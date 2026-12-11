import PDFDocument from 'pdfkit';

export interface ItineraryPdfData {
  title: string;
  startDate: string;
  authorName?: string;
  days: Array<{
    order: number;
    date: string;
    city: string;
    notes: string;
    activities: Array<{
      time?: string;
      title: string;
      description?: string;
      cost?: string;
    }>;
    bookings: Array<{ kind: string; label: string; price: string }>;
  }>;
  budget: {
    lines: string[];
    total?: string;
    note?: string;
  };
}

// pdfkit's built-in Helvetica covers Latin-1 only.
const latin = (text: string): string =>
  text.replace(/[^\x20-\x7E\u00A0-\u00FF]/g, '?');

export function formatMoney(amountMinor: number, currency: string): string {
  let digits = 2;
  try {
    digits =
      new Intl.NumberFormat('en', { style: 'currency', currency })
        .resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    // unknown currency code: keep two decimals
  }
  return `${(amountMinor / 10 ** digits).toFixed(digits)} ${currency}`;
}

export function renderItineraryPdf(data: ItineraryPdfData): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 50,
      info: { Title: latin(data.title), Subject: 'Travel itinerary' },
    });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.font('Helvetica-Bold').fontSize(22).text(latin(data.title));
    doc.font('Helvetica').fontSize(11).fillColor('#444444');
    doc.text(`Starts ${data.startDate}`);
    if (data.authorName) doc.text(`By ${latin(data.authorName)}`);
    doc.fillColor('black');

    for (const day of data.days) {
      doc.moveDown();
      doc
        .font('Helvetica-Bold')
        .fontSize(14)
        .text(`Day ${day.order}, ${day.date}: ${latin(day.city)}`);
      doc.font('Helvetica').fontSize(11);
      if (day.notes) doc.text(latin(day.notes));
      for (const activity of day.activities) {
        const head = [activity.time, activity.title].filter(Boolean).join(' ');
        doc.text(
          `- ${latin(head)}${activity.cost ? ` (${activity.cost})` : ''}`,
        );
        if (activity.description) {
          doc.fillColor('#444444').text(`    ${latin(activity.description)}`);
          doc.fillColor('black');
        }
      }
      for (const booking of day.bookings) {
        doc.text(`* ${booking.kind}: ${latin(booking.label)} (${booking.price})`);
      }
    }

    doc.moveDown();
    doc.font('Helvetica-Bold').fontSize(14).text('Budget');
    doc.font('Helvetica').fontSize(11);
    for (const line of data.budget.lines) doc.text(latin(line));
    if (data.budget.total) {
      doc.font('Helvetica-Bold').text(`Total: ${data.budget.total}`);
      doc.font('Helvetica');
    }
    if (data.budget.note) {
      doc.fontSize(9).fillColor('gray').text(latin(data.budget.note));
    }
    doc.end();
  });
}
