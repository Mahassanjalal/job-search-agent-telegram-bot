import type { ILogger } from "@job-search-bot/core";
import type { SalaryRange } from "@job-search-bot/core";

export interface SalaryToolDependencies {
  readonly logger: ILogger;
}

export class SalaryTool {
  private readonly deps: SalaryToolDependencies;

  constructor(deps: SalaryToolDependencies) {
    this.deps = deps;
  }

  /**
   * Calculates the overlap ratio between two salary ranges.
   */
  public calculateOverlap(jobSalary: SalaryRange, preferredSalary: SalaryRange): number {
    this.deps.logger.debug(
      { jobSalary, preferredSalary },
      "SalaryTool.calculateOverlap",
    );

    const overlapMin = Math.max(jobSalary.min, preferredSalary.min);
    const overlapMax = Math.min(jobSalary.max, preferredSalary.max);

    if (overlapMin > overlapMax) return 0;

    const jobRange = jobSalary.max - jobSalary.min;
    if (jobRange === 0) {
      return preferredSalary.min <= jobSalary.min && preferredSalary.max >= jobSalary.max ? 1 : 0;
    }

    return (overlapMax - overlapMin) / jobRange;
  }

  /**
   * Normalizes a salary to USD for comparison.
   */
  public normalizeToUsd(amount: number, fromCurrency: string): number {
    this.deps.logger.debug({ amount, fromCurrency }, "SalaryTool.normalizeToUsd");

    const rates: Record<string, number> = {
      USD: 1,
      EUR: 1.08,
      GBP: 1.27,
      CAD: 0.74,
      AUD: 0.66,
      JPY: 0.0069,
    };

    const rate = rates[fromCurrency];
    if (rate === undefined) {
      this.deps.logger.warn({ fromCurrency }, "SalaryTool: unknown currency, assuming USD");
      return amount;
    }

    return amount * rate;
  }
}
