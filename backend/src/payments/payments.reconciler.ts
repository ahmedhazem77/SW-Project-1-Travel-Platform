import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PaymentsService } from './payments.service';
import { RefundsService } from '../refunds/refunds.service';

/**
 * Background safety net (same simple setInterval style Members 2 and 3 use).
 * Every minute it finishes payments and refunds that got stuck, e.g.:
 *  - the booking module was down when Stripe's webhook arrived
 *  - the webhook never arrived
 *  - the server crashed in the middle of a payment or refund
 * Set PAYMENTS_RECONCILE_MS=0 in .env to turn it off (e.g. in tests).
 */
@Injectable()
export class PaymentsReconciler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PaymentsReconciler.name);
  private timer?: ReturnType<typeof setInterval>;
  private running = false;

  constructor(
    private readonly payments: PaymentsService,
    private readonly refunds: RefundsService,
    private readonly config: ConfigService,
  ) {}

  onModuleInit() {
    const every = Number(
      this.config.get<string>('PAYMENTS_RECONCILE_MS') ?? 60_000,
    );
    if (!every || process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.run(), every);
    this.timer.unref(); // never keeps the process alive by itself
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  /** One round. Skipped if the previous round is still running. */
  async run(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.payments.reconcileStuckPayments();
      await this.refunds.reconcilePendingRefunds();
    } catch (err) {
      this.logger.error(`Reconcile round failed: ${(err as Error).message}`);
    } finally {
      this.running = false;
    }
  }
}
