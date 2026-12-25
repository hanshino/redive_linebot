import type * as Bot from "../../lib/bot";
import { DefaultLogger } from "../../util/Logger";
import { withTiming, wrapChain } from "../../util/timing";

// Use the real bot chain (setup.ts stubs it for other suites).
const { chain } = jest.requireActual<typeof Bot>("../../lib/bot");

const sleep = (ms: number): Promise<void> =>
  new Promise(resolve => {
    setTimeout(resolve, ms);
  });

interface Props {
  next?: unknown;
}

function makeContext() {
  return { event: { isText: true, text: "test" }, client: null };
}

// Faithful copy of the bot dialog driver loop. The bot's
// `chain()` is a builder, not a runner: it returns the first bound action,
// and run() unwraps the dialog chain. Tests must do the same.
async function runDialog(
  action: (context: ReturnType<typeof makeContext>, props: Props) => unknown,
  context: ReturnType<typeof makeContext>
): Promise<unknown> {
  let next = await action(context, {});
  while (typeof next === "function") {
    next = await next(context, {});
  }
  return next;
}

function getInfoLogs(): string[] {
  return jest.mocked(DefaultLogger.info).mock.calls.map(args => String(args[0]));
}

describe("timing middleware", () => {
  beforeEach(() => {
    jest.mocked(DefaultLogger.info).mockClear();
  });

  describe("wrapChain", () => {
    it("logs total= after the chain actually finishes (regression: chain is a builder, not a runner)", async () => {
      const ctx = makeContext();
      const wrapped = wrapChain(
        chain([
          withTiming("m1", async (_c: object, p: Props) => {
            await sleep(80);
            return p.next;
          }),
          withTiming("m2", async (_c: object, p: Props) => {
            await sleep(60);
            return p.next;
          }),
          () => null,
        ])
      );

      await runDialog(wrapped, ctx);

      const totalLog = getInfoLogs().find(l => l.startsWith("[timing] total="));
      expect(totalLog).toBeDefined();

      const total = Number(totalLog?.match(/total=(\d+)ms/)?.[1]);
      expect(total).toBeGreaterThanOrEqual(120);

      expect(totalLog).toMatch(/m1=\d+/);
      expect(totalLog).toMatch(/m2=\d+/);
    });

    it("propagates the chain's terminal value back to the caller", async () => {
      const ctx = makeContext();
      const sentinel = { done: true };
      const wrapped = wrapChain(
        chain([withTiming("only", (_c: object, p: Props) => p.next), () => sentinel])
      );

      const result = await runDialog(wrapped, ctx);
      expect(result).toBe(sentinel);
    });
  });

  describe("withTiming", () => {
    it("logs stage= when a stage exceeds the slow threshold", async () => {
      const ctx = makeContext();
      const slow = withTiming("slow-stage", async () => {
        await sleep(80);
      });

      await slow(ctx, {});

      expect(getInfoLogs().some(l => l.startsWith("[timing] stage=slow-stage"))).toBe(true);
    });
  });
});
