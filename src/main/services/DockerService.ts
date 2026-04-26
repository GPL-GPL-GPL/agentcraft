import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import type { ChildProcessWithoutNullStreams } from "node:child_process";
import { CommandRunner } from "./CommandRunner";

export interface DockerStatus {
  installed: boolean;
  daemonAvailable: boolean;
  detail: string;
  version?: string;
}

export interface DockerRuntimeSession {
  missionId: string;
  runtimeCommand: string;
  runtimeArgs: string[];
  worktreePath: string;
  onStdout(chunk: string): void;
  onStderr(chunk: string): void;
  onExit(code: number | null): void;
  onError(error: Error): void;
}

export interface DockerAgentProcess {
  missionId: string;
  child: ChildProcessWithoutNullStreams;
  stop(): void;
  sendPrompt(prompt: string): void;
}

export class DockerService {
  private readonly imageName = "agentcraft-agent:latest";

  constructor(
    private readonly runner = new CommandRunner(),
    private readonly dockerContextPath = process.cwd(),
  ) {}

  async status(): Promise<DockerStatus> {
    const version = await this.runner.run("docker", ["--version"], { timeoutMs: 5_000 });
    if (version.code !== 0) {
      return {
        installed: false,
        daemonAvailable: false,
        detail: version.stderr.trim() || "Docker CLI was not found.",
      };
    }

    const info = await this.runner.run("docker", ["info", "--format", "{{json .ServerVersion}}"], {
      timeoutMs: 8_000,
    });
    if (info.code !== 0) {
      return {
        installed: true,
        daemonAvailable: false,
        version: version.stdout.trim(),
        detail: info.stderr.trim() || "Docker daemon is not reachable.",
      };
    }

    return {
      installed: true,
      daemonAvailable: true,
      version: info.stdout.trim().replaceAll("\"", "") || version.stdout.trim(),
      detail: "Docker daemon is available.",
    };
  }

  async ensureAgentImage(onOutput?: (chunk: string) => void): Promise<boolean> {
    const inspect = await this.runner.run("docker", ["image", "inspect", this.imageName], {
      timeoutMs: 8_000,
    });
    if (inspect.code === 0) {
      return true;
    }

    onOutput?.(`Building ${this.imageName}. This can take a few minutes the first time.`);
    const dockerfile = join(this.dockerContextPath, "docker", "agent-runner.Dockerfile");
    const child = this.runner.spawn(
      "docker",
      ["build", "-f", dockerfile, "-t", this.imageName, this.dockerContextPath],
      {
        onStdout: (chunk) => onOutput?.(chunk.trim()),
        onStderr: (chunk) => onOutput?.(chunk.trim()),
      },
    );

    return new Promise((resolve) => {
      child.on("close", (code) => resolve(code === 0));
      child.on("error", () => resolve(false));
    });
  }

  async verifyRuntime(command: string): Promise<boolean> {
    const result = await this.runner.run("docker", ["run", "--rm", this.imageName, command, "--version"], {
      timeoutMs: 20_000,
    });
    return result.code === 0;
  }

  spawnRuntime(session: DockerRuntimeSession): DockerAgentProcess {
    const containerName = `agentcraft-${session.missionId.replace(/[^a-zA-Z0-9_.-]/g, "").slice(0, 42)}`;
    const child = this.runner.spawn(
      "docker",
      [
        "run",
        "--rm",
        "--name",
        containerName,
        "-w",
        "/workspace",
        "-v",
        `${toDockerMountPath(session.worktreePath)}:/workspace`,
        ...this.authMountArgs(),
        ...this.envArgs(),
        this.imageName,
        session.runtimeCommand,
        ...session.runtimeArgs,
      ],
      {
        onStdout: session.onStdout,
        onStderr: session.onStderr,
      },
    );
    child.on("close", session.onExit);
    child.on("error", session.onError);

    return {
      missionId: session.missionId,
      child,
      stop: () => {
        if (!child.killed) {
          child.kill();
        }
        void this.runner.run("docker", ["rm", "-f", containerName], { timeoutMs: 8_000 });
      },
      sendPrompt: (prompt: string) => {
        if (child.stdin.writable) {
          child.stdin.write(`\n${prompt}\n`);
        }
      },
    };
  }

  private authMountArgs(): string[] {
    const home = homedir();
    const mounts: string[] = [];
    const codex = join(home, ".codex");
    const claude = join(home, ".claude");
    const gitconfig = join(home, ".gitconfig");

    if (existsSync(codex)) {
      mounts.push("-v", `${toDockerMountPath(codex)}:/root/.codex`);
    }
    if (existsSync(claude)) {
      mounts.push("-v", `${toDockerMountPath(claude)}:/root/.claude`);
    }
    if (existsSync(gitconfig)) {
      mounts.push("-v", `${toDockerMountPath(gitconfig)}:/root/.gitconfig:ro`);
    }

    return mounts;
  }

  private envArgs(): string[] {
    const env: string[] = ["-e", "HOME=/root", "-e", "TERM=xterm-256color", "-e", "NO_COLOR=1"];
    for (const key of ["OPENAI_API_KEY", "ANTHROPIC_API_KEY"]) {
      if (process.env[key]) {
        env.push("-e", key);
      }
    }
    return env;
  }
}

function toDockerMountPath(path: string): string {
  return process.platform === "win32" ? path.replaceAll("\\", "/") : path;
}
