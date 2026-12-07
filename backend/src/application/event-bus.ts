import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { DEFAULT_RUNS_ROOT } from "../config/paths";
import { RunStreamEventSchema, type EventBus, type RunStreamEvent, type SummaryEvent } from "../domain/types";

export { DEFAULT_RUNS_ROOT };

export class OrchestratorEventBus implements EventBus {
  private readonly runsRoot: string;
  private readonly runListeners = new Map<string, Set<(event: RunStreamEvent) => void>>();
  private readonly summaryListeners = new Set<(event: SummaryEvent) => void>();

  constructor(runsRoot: string = DEFAULT_RUNS_ROOT) {
    this.runsRoot = resolve(runsRoot);
  }

  emitRunEvent(event: RunStreamEvent): void {
    const runDir = join(this.runsRoot, event.runId);
    mkdirSync(runDir, { recursive: true });
    appendFileSync(join(runDir, 'trace.jsonl'), `${JSON.stringify(event)}\n`, 'utf8');

    const listeners = this.runListeners.get(event.runId);
    if (listeners) {
      for (const listener of listeners) {
        listener(event);
      }
    }
  }

  emitSummary(event: SummaryEvent): void {
    for (const listener of this.summaryListeners) {
      listener(event);
    }
  }

  subscribeRun(runId: string, listener: (event: RunStreamEvent) => void): () => void {
    let set = this.runListeners.get(runId);
    if (!set) {
      set = new Set();
      this.runListeners.set(runId, set);
    }
    set.add(listener);
    return () => {
      set?.delete(listener);
      if (set && set.size === 0) {
        this.runListeners.delete(runId);
      }
    };
  }

  subscribeSummary(listener: (event: SummaryEvent) => void): () => void {
    this.summaryListeners.add(listener);
    return () => {
      this.summaryListeners.delete(listener);
    };
  }
}

export function readTrace(
  runId: string,
  runsRoot: string = DEFAULT_RUNS_ROOT,
): RunStreamEvent[] {
  const tracePath = join(resolve(runsRoot), runId, 'trace.jsonl');
  if (!existsSync(tracePath)) return [];

  const raw = readFileSync(tracePath, 'utf8');
  const events: RunStreamEvent[] = [];
  for (const line of raw.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      const parsed = RunStreamEventSchema.safeParse(JSON.parse(trimmed));
      if (parsed.success) {
        events.push(parsed.data);
      }
    } catch {
      // skip malformed trailing line if process crashed mid-write
    }
  }
  return events;
}
