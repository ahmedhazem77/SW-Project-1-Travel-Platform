import { jest } from '@jest/globals';
import { BookingReconcilerService } from './booking-reconciler.service';
it('continues expiry sweeps while an integration delivery is still pending', async () => {
  jest.useFakeTimers();
  let sweeps = 0,
    release!: () => void;
  const blocked = new Promise<void>((resolve) => {
    release = resolve;
  });
  const worker = new BookingReconcilerService(
    {
      reconcileDue: async () => {
        sweeps++;
      },
    } as never,
    { dispatchDue: () => blocked, stop: () => release() } as never,
  );
  try {
    worker.onModuleInit();
    await jest.advanceTimersByTimeAsync(0);
    await jest.advanceTimersByTimeAsync(30000);
    expect(sweeps).toBe(2);
  } finally {
    release();
    await worker.onModuleDestroy();
    jest.useRealTimers();
  }
});
