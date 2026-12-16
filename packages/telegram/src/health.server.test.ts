import { afterEach, describe, expect, it } from "vitest";
import type { AddressInfo } from "node:net";
import { startHealthServer, stopHealthServer } from "./health.server.js";
import { runtimeMetrics } from "@job-search-bot/application";

describe("health server", () => {
  let server: Awaited<ReturnType<typeof startHealthServer>> | undefined;
  afterEach(async () => { if (server) await stopHealthServer(server); server = undefined; });

  it("serves liveness and Prometheus metrics without leaking application data", async () => {
    const logger = { info: () => undefined, warn: () => undefined, error: () => undefined, debug: () => undefined };
    server = await startHealthServer({ port: 0, host: "127.0.0.1", serviceName: "test", logger: logger as never });
    const address = server.address() as AddressInfo;
    const base = `http://127.0.0.1:${address.port}`;
    const live = await fetch(base + "/health/live");
    expect(live.status).toBe(200);
    expect(await live.json()).toMatchObject({ status: "ok", service: "test" });

    runtimeMetrics.incrementCounter("health_test_requests_total", { outcome: "ok" });
    const metrics = await fetch(base + "/metrics");
    expect(metrics.headers.get("content-type")).toContain("text/plain");
    expect(await metrics.text()).toContain('health_test_requests_total{outcome="ok"} 1');

    expect((await fetch(base + "/missing")).status).toBe(404);
    expect((await fetch(base + "/health/live", { method: "POST" })).status).toBe(405);
  });
});
