import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport, Transporter } from 'nodemailer';

/**
 * GEN-01-B: email over SMTP (SMTP_HOST/PORT/USER/PASS/FROM). With no SMTP_HOST
 * (e.g. unit tests) messages are only logged, via nodemailer's jsonTransport.
 * send() never throws, so a mail outage cannot break the request that triggered it.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly transporter: Transporter;
  private readonly from: string;
  readonly appUrl: string;

  constructor(config: ConfigService) {
    const host = config.get<string>('SMTP_HOST');
    const user = config.get<string>('SMTP_USER');
    this.from = config.get<string>('SMTP_FROM') ?? 'Travel Platform <no-reply@travel.local>';
    this.appUrl = (config.get<string>('APP_URL') ?? 'http://localhost:3000').replace(/\/$/, '');
    this.transporter = host
      ? createTransport({
          host,
          port: Number(config.get<string>('SMTP_PORT') ?? 587),
          auth: user ? { user, pass: config.get<string>('SMTP_PASS') } : undefined,
          connectionTimeout: 5000,
          greetingTimeout: 5000,
          socketTimeout: 10000,
        })
      : createTransport({ jsonTransport: true });
    if (!host) this.logger.warn('SMTP_HOST is not set: emails are logged, not sent');
  }

  async send(to: string, subject: string, text: string): Promise<boolean> {
    try {
      await this.transporter.sendMail({ from: this.from, to, subject, text });
      return true;
    } catch (err) {
      this.logger.error(`Email to ${to} failed: ${(err as Error).message}`);
      return false;
    }
  }
}
