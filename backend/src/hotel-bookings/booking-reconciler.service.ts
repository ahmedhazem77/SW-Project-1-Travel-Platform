import { Injectable, Logger } from '@nestjs/common';
import type { OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { BookingLifecycleService } from './booking-lifecycle.service';
import { BookingActionsService } from './booking-actions.service';
@Injectable()
export class BookingReconcilerService implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  private running?: Promise<void>;
  private readonly logger = new Logger(BookingReconcilerService.name);
  constructor(private readonly lifecycle: BookingLifecycleService, private readonly actions: BookingActionsService) {}
  onModuleInit() { this.timer = setInterval(() => this.tick(), 30000); this.timer.unref(); this.tick(); }
  private tick() {
    if (this.running) return;
    this.running = this.lifecycle.reconcileDue().then(() => this.actions.dispatchDue(100)).catch(() => { this.logger.error('Hotel reconciliation failed; will retry'); }).finally(() => { this.running = undefined; });
  }
  async onModuleDestroy() { if (this.timer) clearInterval(this.timer); await this.running; }
}
