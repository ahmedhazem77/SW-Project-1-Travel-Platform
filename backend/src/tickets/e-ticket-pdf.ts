import PDFDocument from 'pdfkit';
import { ETicketDto } from './dto/e-ticket.dto';

/**
 * Renders the e-ticket (FLT-23) as an A4 PDF: one document per booking with
 * every passenger and every flight leg. Times are each airport's LOCAL time.
 * Note: pdfkit's built-in Helvetica covers Latin text only; non-Latin names
 * would need an embedded font (not required for Milestone 1).
 */
export function renderETicketPdf(ticket: ETicketDto): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 50,
      info: { Title: `E-ticket ${ticket.reference}`, Subject: 'Flight e-ticket' },
    });
    const chunks: Buffer[] = [];
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);

    doc.font('Helvetica-Bold').fontSize(22).text('Electronic Ticket');
    doc.moveDown(0.5);
    doc.font('Helvetica').fontSize(11);
    doc.text(`Booking reference: ${ticket.reference}`);
    doc.text(`Status: ${ticket.status.toUpperCase()}`);
    doc.text(`Issued: ${ticket.issuedAt.slice(0, 10)} (UTC)`);

    doc.moveDown();
    doc.font('Helvetica-Bold').fontSize(14).text('Passengers');
    doc.font('Helvetica').fontSize(11);
    ticket.passengers.forEach((p, i) => doc.text(`${i + 1}. ${p.name} (${p.type})`));

    for (const s of ticket.segments) {
      doc.moveDown();
      doc
        .font('Helvetica-Bold')
        .fontSize(14)
        .text(`Flight ${s.number} of ${ticket.segments.length}: ${s.flightNumber}, ${s.airline.name} (${s.airline.iataCode})`);
      doc.font('Helvetica').fontSize(11);
      doc.text(`Departure: ${s.departure.name} (${s.departure.iataCode})`);
      doc.text(`    ${s.departure.display}`);
      doc.text(`Arrival:   ${s.arrival.name} (${s.arrival.iataCode})`);
      doc.text(`    ${s.arrival.display}`);
      doc.text(`Cabin class: ${s.cabinClass}`);
      doc.text(`Baggage: ${s.baggage}`);
    }

    doc.moveDown(2);
    doc
      .fontSize(9)
      .fillColor('gray')
      .text('All times are local to each airport, with the UTC offset shown.');
    doc.end();
  });
}
