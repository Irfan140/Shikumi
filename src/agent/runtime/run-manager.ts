import { randomUUID } from "node:crypto";

const MAX_RETAINED_RUNS = 1000;

export type Run = {
  id: string;
  sessionId: string;
  createdAt: string;
  status: "running" | "completed" | "failed" | "cancelled";
};

export class RunManager {
  private runs = new Map<string, Run>();
  create(sessionId: string): Run {
    if (this.runs.size >= MAX_RETAINED_RUNS) {
      const oldestRunId = this.runs.keys().next().value;
      if (oldestRunId) this.runs.delete(oldestRunId);
    }

    const r: Run = {
      id: randomUUID(),
      sessionId,
      createdAt: new Date().toISOString(),
      status: "running",
    };
    this.runs.set(r.id, r);
    return r;
  }
  complete(runId: string) {
    const r = this.runs.get(runId);
    if (r) r.status = "completed";
  }
  cancel(runId: string) {
    const r = this.runs.get(runId);
    if (r) r.status = "cancelled";
  }
  fail(runId: string) {
    const r = this.runs.get(runId);
    if (r) r.status = "failed";
  }
}
