import { describe, expect, it } from "vitest";
import { MetricsRegistry } from "./metrics.js";

describe("MetricsRegistry", () => {
  it("renders counters and cumulative histograms in Prometheus exposition format", () => {
    const metrics = new MetricsRegistry();
    metrics.incrementCounter("job_source_requests_total", { source: "remoteok", outcome: "success" });
    metrics.incrementCounter("job_source_requests_total", { source: "remoteok", outcome: "success" }, 2);
    metrics.observeHistogram("job_source_request_duration_ms", 120, [100, 250, 500], { source: "remoteok" });
    metrics.observeHistogram("job_source_request_duration_ms", 300, [100, 250, 500], { source: "remoteok" });
    const output = metrics.renderPrometheus();
    expect(output).toContain('job_source_requests_total{source="remoteok",outcome="success"} 3');
    expect(output).toContain('job_source_request_duration_ms_bucket{source="remoteok",le="100"} 0');
    expect(output).toContain('job_source_request_duration_ms_bucket{source="remoteok",le="250"} 1');
    expect(output).toContain('job_source_request_duration_ms_bucket{source="remoteok",le="+Inf"} 2');
    expect(output).toContain('job_source_request_duration_ms_sum{source="remoteok"} 420');
    expect(output).toContain('job_source_request_duration_ms_count{source="remoteok"} 2');
  });

  it("rejects invalid metric names and negative observations", () => {
    const metrics = new MetricsRegistry();
    expect(() => metrics.incrementCounter("bad metric")).toThrow("Invalid Prometheus metric name");
    expect(() => metrics.observeHistogram("latency_ms", -1, [10])).toThrow("non-negative");
  });
});
