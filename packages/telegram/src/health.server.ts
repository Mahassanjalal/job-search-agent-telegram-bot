import { createServer, type Server } from "node:http";
import type { ILogger } from "@job-search-bot/core";
import { getPrismaClient } from "@job-search-bot/infrastructure";
import { runtimeMetrics } from "@job-search-bot/application";

export interface HealthServerDependencies {
  readonly port: number;
  readonly serviceName: string;
  readonly logger: ILogger;
  readonly host?: string;
}

export async function startHealthServer(deps: HealthServerDependencies): Promise<Server> {
  const server = createServer((request, response) => {
    const method = request.method ?? "GET";
    const path = new URL(request.url ?? "/", "http://localhost").pathname;
    if (method !== "GET") {
      response.writeHead(405, { Allow: "GET" }).end();
      return;
    }
    if (path === "/health/live") {
      response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({
        status: "ok",
        service: deps.serviceName,
        uptimeSeconds: Math.floor(process.uptime()),
      }));
      return;
    }
    if (path === "/metrics") {
      response.writeHead(200, { "content-type": "text/plain; version=0.0.4; charset=utf-8" });
      response.end(runtimeMetrics.renderPrometheus());
      return;
    }
    if (path === "/health/ready") {
      void getPrismaClient().$queryRawUnsafe("SELECT 1").then(() => {
        if (response.writableEnded) return;
        response.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({
          status: "ready",
          service: deps.serviceName,
        }));
      }).catch((error: unknown) => {
        deps.logger.warn({ service: deps.serviceName, error: error instanceof Error ? error.message : String(error) }, "Readiness check failed");
        if (response.writableEnded) return;
        response.writeHead(503, { "content-type": "application/json" }).end(JSON.stringify({
          status: "not_ready",
          service: deps.serviceName,
        }));
      });
      return;
    }
    response.writeHead(404, { "content-type": "application/json" }).end(JSON.stringify({ error: "not_found" }));
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(deps.port, deps.host ?? "0.0.0.0", () => {
      server.off("error", reject);
      resolve();
    });
  });
  deps.logger.info({ service: deps.serviceName, port: deps.port }, "Health and metrics server started");
  return server;
}

export async function stopHealthServer(server: Server): Promise<void> {
  if (!server.listening) return;
  await new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
    server.closeIdleConnections();
  });
}
