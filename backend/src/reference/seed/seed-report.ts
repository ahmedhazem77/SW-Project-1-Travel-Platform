import type { Logger } from '@nestjs/common';
import type { StepResult } from './reference-seed.service';

/** Logs each step: skipped rows with their reasons, warnings, then the counts. */
export function report(results: StepResult[], log: Pick<Logger, 'log' | 'warn'>): void {
  for (const r of results) {
    for (const s of r.skipped) log.warn(`${r.dataset}: skipped line ${s.line}: ${s.reasons.join('; ')}`);
    for (const w of r.warnings) log.warn(`${r.dataset}: warning: ${w}`);
    log.log(
      `${r.dataset}: inserted ${r.inserted}, updated ${r.updated}, unchanged ${r.unchanged}, skipped ${r.skipped.length}`,
    );
  }
}
