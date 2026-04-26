import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";

export interface CommandResult {
  code: number | null;
  stdout: string;
  stderr: string;
}

export interface RunCommandOptions {
  cwd?: string;
  env?: NodeJS.ProcessEnv;
  timeoutMs?: number;
}

export interface SpawnCommandOptions extends RunCommandOptions {
  onStdout?: (chunk: string) => void;
  onStderr?: (chunk: string) => void;
}

export class CommandRunner {
  run(command: string, args: string[] = [], options: RunCommandOptions = {}): Promise<CommandResult> {
    return new Promise((resolve) => {
      const child = spawn(command, args, {
        cwd: options.cwd,
        env: options.env,
        shell: false,
        windowsHide: true,
      });
      let stdout = "";
      let stderr = "";
      let settled = false;
      const timeout =
        options.timeoutMs === undefined
          ? undefined
          : setTimeout(() => {
              if (settled) {
                return;
              }
              settled = true;
              child.kill();
              resolve({ code: -1, stdout, stderr: `${stderr}\nCommand timed out`.trim() });
            }, options.timeoutMs);

      child.stdout.on("data", (chunk: Buffer) => {
        stdout += chunk.toString();
      });
      child.stderr.on("data", (chunk: Buffer) => {
        stderr += chunk.toString();
      });
      child.on("error", (error) => {
        if (settled) {
          return;
        }
        settled = true;
        if (timeout) {
          clearTimeout(timeout);
        }
        resolve({ code: -1, stdout, stderr: error.message });
      });
      child.on("close", (code) => {
        if (settled) {
          return;
        }
        settled = true;
        if (timeout) {
          clearTimeout(timeout);
        }
        resolve({ code, stdout, stderr });
      });
    });
  }

  spawn(
    command: string,
    args: string[] = [],
    options: SpawnCommandOptions = {},
  ): ChildProcessWithoutNullStreams {
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: options.env,
      shell: false,
      windowsHide: true,
    });
    child.stdout.on("data", (chunk: Buffer) => options.onStdout?.(chunk.toString()));
    child.stderr.on("data", (chunk: Buffer) => options.onStderr?.(chunk.toString()));
    return child;
  }
}
