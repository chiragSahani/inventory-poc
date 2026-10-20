import type { Server } from "node:http";

import { app } from "./app.js";
import { connect, disconnect } from "./lib/db.js";
import { config } from "./lib/env.js";
import { logger } from "./lib/logger.js";
import { startAlertJob } from "./services/alert-job.service.js";
import { startInsightJob, type InsightJob } from "./services/insight-job.service.js";
import { repairOnHand } from "./services/stock.service.js";
import { startMetricsServer } from "./lib/metrics-server.js";
import { startDefaultMetrics } from "./lib/metrics.js";
import { runShutdown, type ShutdownStep } from "./lib/shutdown.js";
import { shutdownTelemetry } from "./lib/telemetry.js";

const SHUTDOWN_TIMEOUT_MS = 10_000;

function closeServer(server: Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.close((err) => (err ? reject(err) : resolve()));
  });
}

function shutdownSteps(server: Server, metrics: Server | undefined, job: InsightJob): ShutdownStep[] {
  const steps: ShutdownStep[] = [
    { name: "insights", run: () => Promise.resolve(job.stop()) },
    { name: "http", run: () => closeServer(server) },
  ];
  if (metrics) steps.push({ name: "metrics", run: () => closeServer(metrics) });
  steps.push({ name: "database", run: disconnect });
  steps.push({ name: "telemetry", run: shutdownTelemetry });
  return steps;
}

function installShutdown(server: Server, metrics: Server | undefined, job: InsightJob): void {
  let started = false;
  const handle = (signal: string): void => {
    if (started) return;
    started = true;
    logger.info({ signal }, "shutting down");
    void runShutdown(shutdownSteps(server, metrics, job), SHUTDOWN_TIMEOUT_MS).then(
      ({ timedOut }) => {
        if (!timedOut) process.exit(0);
        logger.error("shutdown timed out");
        server.closeAllConnections();
        process.exit(1);
      },
    );
  };
  process.on("SIGTERM", () => handle("SIGTERM"));
  process.on("SIGINT", () => handle("SIGINT"));
}

function installFatalHandlers(): void {
  const fatal = (err: unknown, message: string): void => {
    logger.fatal({ err }, message);
    process.exit(1);
  };
  process.on("unhandledRejection", (err) => fatal(err, "unhandled rejection"));
  process.on("uncaughtException", (err) => fatal(err, "uncaught exception"));
}

function listen(): Promise<Server> {
  return new Promise((resolve) => {
    const server = app.listen(config.PORT, () => resolve(server));
  });
}

async function main(): Promise<void> {
  installFatalHandlers();
  await connect();
  await repairOnHand();
  let metrics: Server | undefined;
  if (config.METRICS_PORT !== undefined) {
    startDefaultMetrics();
    metrics = await startMetricsServer(
      config.METRICS_HOST,
      config.METRICS_PORT,
      config.METRICS_TOKEN,
    );
    logger.info({ port: config.METRICS_PORT }, "metrics server listening");
  }
  const server = await listen();
  const insights = startInsightJob(config.INSIGHT_HOUR);
  const alerts = startAlertJob(config.PO_OVERDUE_HOUR);
  installShutdown(server, metrics, {
    stop: () => {
      insights.stop();
      alerts.stop();
    },
  });
  logger.info({ port: config.PORT }, "server listening");
}

main().catch((err: unknown) => {
  logger.fatal({ err }, "failed to start server");
  process.exit(1);
});
