type Labels = Readonly<Record<string, string>>;
interface CounterSample { readonly name: string; readonly labels: Labels; value: number; }
interface HistogramSample { readonly name: string; readonly labels: Labels; readonly buckets: number[]; readonly counts: number[]; count: number; sum: number; }

function labelKey(labels: Labels): string {
  return Object.entries(labels).sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => `${k}=${v}`).join("|");
}
function escapeLabel(value: string): string { return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n"); }
function renderLabels(labels: Labels, extra?: [string, string]): string {
  const all = { ...labels, ...(extra ? { [extra[0]]: extra[1] } : {}) };
  const entries = Object.entries(all);
  return entries.length ? `{${entries.map(([k, v]) => `${k}="${escapeLabel(v)}"`).join(",")}}` : "";
}
function validName(name: string): void {
  if (!/^[a-zA-Z_:][a-zA-Z0-9_:]*$/.test(name)) throw new Error("Invalid Prometheus metric name.");
}

export class MetricsRegistry {
  private readonly counters = new Map<string, CounterSample>();
  private readonly histograms = new Map<string, HistogramSample>();

  incrementCounter(name: string, labels: Labels = {}, amount = 1): void {
    validName(name);
    if (!Number.isFinite(amount) || amount < 0) throw new Error("Counter increments must be finite and non-negative.");
    const key = `${name}|${labelKey(labels)}`;
    const sample = this.counters.get(key);
    if (sample) sample.value += amount;
    else this.counters.set(key, { name, labels: { ...labels }, value: amount });
  }

  observeHistogram(name: string, value: number, buckets: readonly number[], labels: Labels = {}): void {
    validName(name);
    if (!Number.isFinite(value) || value < 0) throw new Error("Histogram observations must be finite and non-negative.");
    const sorted = [...new Set(buckets)].sort((a, b) => a - b);
    if (!sorted.length || sorted.some((n) => !Number.isFinite(n) || n <= 0)) throw new Error("Histogram buckets must be positive finite numbers.");
    const key = `${name}|${labelKey(labels)}`;
    let sample = this.histograms.get(key);
    if (!sample) {
      sample = { name, labels: { ...labels }, buckets: sorted, counts: sorted.map(() => 0), count: 0, sum: 0 };
      this.histograms.set(key, sample);
    } else if (sample.buckets.join(",") !== sorted.join(",")) {
      throw new Error(`Histogram ${name} was registered with inconsistent buckets.`);
    }
    sample.count++;
    sample.sum += value;
    for (let index = 0; index < sorted.length; index++) {
      const bucket = sorted[index]!;
      if (value <= bucket) {
        const current = sample.counts[index] ?? 0;
        sample.counts.splice(index, 1, current + 1);
      }
    }
  }

  renderPrometheus(): string {
    const lines: string[] = [];
    const counterNames = [...new Set([...this.counters.values()].map((s) => s.name))].sort();
    for (const name of counterNames) {
      lines.push(`# TYPE ${name} counter`);
      for (const sample of this.counters.values()) if (sample.name === name) {
        lines.push(`${name}${renderLabels(sample.labels)} ${sample.value}`);
      }
    }
    const histogramNames = [...new Set([...this.histograms.values()].map((s) => s.name))].sort();
    for (const name of histogramNames) {
      lines.push(`# TYPE ${name} histogram`);
      for (const sample of this.histograms.values()) if (sample.name === name) {
        sample.buckets.forEach((bucket, index) => lines.push(`${name}_bucket${renderLabels(sample.labels, ["le", String(bucket)])} ${sample.counts[index]}`));
        lines.push(`${name}_bucket${renderLabels(sample.labels, ["le", "+Inf"])} ${sample.count}`);
        lines.push(`${name}_sum${renderLabels(sample.labels)} ${sample.sum}`);
        lines.push(`${name}_count${renderLabels(sample.labels)} ${sample.count}`);
      }
    }
    return lines.join("\n") + (lines.length ? "\n" : "");
  }
}

export const runtimeMetrics = new MetricsRegistry();
