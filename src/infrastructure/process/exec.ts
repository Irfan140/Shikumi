import { type Options, execa } from "execa";
import { ShellError } from "../../errors/errors.ts";

export type ExecResult = {
  stdout: string;
  stderr: string;
  exitCode: number;
  durationMs: number;
  failed: boolean;
};

export async function execCommand(
  command: string,
  args: string[],
  opts: {
    signal?: AbortSignal;
    cwd?: string;
    timeout?: number;
    env?: Record<string, string>;
  } = {},
): Promise<ExecResult> {
  const start = Date.now();
  try {
    opts.signal?.throwIfAborted();
    // A shell may launch children. Give cancellable Unix commands their own
    // process group so stopping a run also stops pipelines and subshells.
    const grouped = !!opts.signal && process.platform !== "win32";
    const child = execa(command, args, {
      detached: grouped,
      cwd: opts.cwd,
      cancelSignal: opts.signal,
      forceKillAfterDelay: 1000,
      timeout: opts.timeout,
      env: opts.env,
      reject: false,
    } as Options);
    const pid = child.pid;
    const stopGroup = () => {
      if (!grouped || !pid) return;
      try {
        process.kill(-pid, "SIGTERM");
      } catch {
        // The group already exited, or the platform only supports child cancellation.
      }
    };
    opts.signal?.addEventListener("abort", stopGroup, { once: true });
    const result = await child.finally(() =>
      opts.signal?.removeEventListener("abort", stopGroup),
    );
    return {
      stdout: String(result.stdout ?? ""),
      stderr: String(result.stderr ?? ""),
      exitCode: result.exitCode ?? 0,
      durationMs: Date.now() - start,
      failed: Boolean(result.failed),
    };
  } catch (e) {
    throw new ShellError(`exec failed: ${command} ${args.join(" ")}`, e);
  }
}
