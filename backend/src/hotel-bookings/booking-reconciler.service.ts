import { Injectable, Logger } from '@nestjs/common';
import type { OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { BookingLifecycleService } from './booking-lifecycle.service';
import { BookingActionsService } from './booking-actions.service';
@Injectable()
export class BookingReconcilerService implements OnModuleInit, OnModuleDestroy {
  private timer?: ReturnType<typeof setInterval>;
  private running?: Promise<void>;
  private delivery?: Promise<void>;
  private stopping = false;
  private readonly logger = new Logger(BookingReconcilerService.name);
  constructor(
    private readonly lifecycle: BookingLifecycleService,
    private readonly actions: BookingActionsService,
  ) {}
  onModuleInit() {
    this.timer = setInterval(() => this.tick(), 30000);
    this.timer.unref();
    this.tick();
  }
  private tick() {
    if (this.running || this.stopping) return;
    this.running = this.lifecycle
      .reconcileDue()
      .then(() => {
        if (!this.delivery && !this.stopping)
          this.delivery = this.actions
            .dispatchDue(100)
            .catch(() => {
              this.logger.error('Hotel action delivery failed; will retry');
            })
            .finally(() => {
              this.delivery = undefined;
            });
      })
      .catch(() => {
        this.logger.error('Hotel reconciliation failed; will retry');
      })
      .finally(() => {
        this.running = undefined;
      });
  }
  async onModuleDestroy() {
    this.stopping = true;
    if (this.timer) clearInterval(this.timer);
    this.actions.stop();
    await this.running;
    await this.delivery;
  }
}
