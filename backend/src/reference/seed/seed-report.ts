import type { Logger } from '@nestjs/common';
import type { StepResult } from './reference-seed.service';

/** Logs each step: skipped rows with their reasons, then the counts. */
export function report(results: StepResult[], log: Pick<Logger, 'log' | 'warn'>): void {
  for (const r of results) {
    if (!r.ran) {
      log.log(`${r.dataset}: ${r.message}`);
      continue;
    }
    for (const s of r.skipped) log.warn(`${r.dataset}: skipped line ${s.line}: ${s.reasons.join('; ')}`);
    log.log(
      `${r.dataset}: inserted ${r.inserted}, updated ${r.updated}, unchanged ${r.unchanged}, skipped ${r.skipped.length}`,
    );
  }
}
