import { describe, expect, it, vi } from "vitest";

import { runShutdown } from "./shutdown.js";
import { setTelemetryShutdown, shutdownTelemetry } from "./telemetry.js";

describe("runShutdown", () => {
  it("should run the steps in order", async () => {
    const order: string[] = [];
    const step = (name: string) => ({
      name,
      run: async (): Promise<void> => {
        order.push(name);
      },
    });
    const result = await runShutdown([step("a"), step("b"), step("c")], 1000);
    expect(order).toEqual(["a", "b", "c"]);
    expect(result.timedOut).toBe(false);
  });

  it("should keep going when a step throws", async () => {
    const later = vi.fn(async () => undefined);
    const result = await runShutdown(
      [
        {
          name: "bad",
          run: async () => {
            throw new Error("nope");
          },
        },
        { name: "later", run: later },
      ],
      1000,
    );
    expect(later).toHaveBeenCalledOnce();
    expect(result.timedOut).toBe(false);
  });

  it("should resolve with timedOut when a step hangs", async () => {
    const result = await runShutdown(
      [{ name: "hang", run: () => new Promise<void>(() => undefined) }],
      50,
    );
    expect(result.timedOut).toBe(true);
  });
});

describe("shutdownTelemetry", () => {
  it("should call the registered hook exactly once", async () => {
    const hook = vi.fn(async () => undefined);
    setTelemetryShutdown(hook);
    await shutdownTelemetry();
    await shutdownTelemetry();
    expect(hook).toHaveBeenCalledOnce();
  });
});
