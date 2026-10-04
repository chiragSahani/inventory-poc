import { logger } from "./logger.js";

export interface ShutdownStep {
  name: string;
  run: () => Promise<void>;
}

export interface ShutdownResult {
  timedOut: boolean;
}

async function runSteps(steps: ShutdownStep[]): Promise<void> {
  for (const step of steps) {
    try {
      await step.run();
    } catch (err) {
      logger.error({ err, step: step.name }, "shutdown step failed");
    }
  }
}

export async function runShutdown(
  steps: ShutdownStep[],
  timeoutMs: number,
): Promise<ShutdownResult> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<ShutdownResult>((resolve) => {
    timer = setTimeout(() => resolve({ timedOut: true }), timeoutMs);
  });
  const done = runSteps(steps).then<ShutdownResult>(() => ({
    timedOut: false,
  }));
  try {
    return await Promise.race([done, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
