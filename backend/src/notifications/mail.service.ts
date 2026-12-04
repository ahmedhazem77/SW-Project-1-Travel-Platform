import { Injectable, Logger } from '@nestjs/common';
import { createTransport } from 'nodemailer';

interface MailTransport {
  sendMail(options: {
    from: string;
    to: string;
    subject: string;
    text: string;
  }): Promise<unknown>;
}

/**
 * Sends plain-text email through SMTP (GEN-01-B).
 * Never throws: with SMTP_HOST unset it logs and skips, and a failed send is logged.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transport: MailTransport | null;
  private readonly from: string;

  constructor() {
    const host = process.env.SMTP_HOST;
    this.from = process.env.SMTP_FROM || 'no-reply@travel-platform.local';
    this.transport = host ? this.buildTransport(host) : null;
  }

  protected buildTransport(host: string): MailTransport {
    const user = process.env.SMTP_USER;
    const port = Number(process.env.SMTP_PORT) || 587;
    return createTransport({
      host,
      port,
      secure: port === 465,
      auth: user ? { user, pass: process.env.SMTP_PASS } : undefined,
    });
  }

  async send(to: string, subject: string, text: string): Promise<void> {
    if (!this.transport) {
      this.logger.log('SMTP not configured; email skipped');
      return;
    }
    try {
      await this.transport.sendMail({ from: this.from, to, subject, text });
    } catch (err) {
      this.logger.error(`Email send failed: ${(err as Error).message}`);
    }
  }
}
