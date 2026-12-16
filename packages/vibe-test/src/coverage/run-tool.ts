/**
 * Runs npm and npx without a shell, on every platform.
 *
 * On Windows `npm` and `npx` are `.cmd` files, which `execFile` cannot start.
 * There we run npm's own JS entry points with the current Node instead. No
 * shell means no quoting rules and no injection from a test command.
 */

import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';

const DEFAULT_TIMEOUT_MS = 5 * 60 * 1000;

export interface ToolRun {
  /** Exit code, or null when the process never started or was killed. */
  exitCode: number | null;
  stdout: string;
  stderr: string;
  /** Set when the process did not start or did not finish. */
  failure: string | null;
}

export interface ToolRunOptions {
  cwd: string;
  timeoutMs?: number;
}

export type ToolRunner = (
  command: string,
  args: string[],
  options: ToolRunOptions,
) => Promise<ToolRun>;

/** Find npm's bin folder on Windows: next to node first, then along PATH. */
export function findNpmBinDir(
  execPath: string = process.execPath,
  pathVar: string = process.env.PATH ?? '',
  exists: (path: string) => boolean = existsSync,
): string | null {
  for (const dir of [dirname(execPath), ...pathVar.split(delimiter)]) {
    if (!dir) continue;
    const bin = join(dir, 'node_modules', 'npm', 'bin');
    if (exists(join(bin, 'npx-cli.js'))) return bin;
  }
  return null;
}

/** Map `npm` / `npx` to something `execFile` can start on this platform. */
export function resolveTool(
  command: string,
  args: string[],
  platform: NodeJS.Platform = process.platform,
  npmBinDir: () => string | null = findNpmBinDir,
): { command: string; args: string[] } {
  if (platform !== 'win32' || (command !== 'npm' && command !== 'npx')) {
    return { command, args };
  }
  const bin = npmBinDir();
  if (!bin) return { command, args };
  return { command: process.execPath, args: [join(bin, `${command}-cli.js`), ...args] };
}

export const runTool: ToolRunner = (command, args, options) => {
  const tool = resolveTool(command, args);
  const timeout = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  return new Promise((done) => {
    execFile(
      tool.command,
      tool.args,
      {
        cwd: options.cwd,
        timeout,
        maxBuffer: 50 * 1024 * 1024,
        // Test runners start in watch mode outside CI. Nobody can quit it here.
        env: { ...process.env, CI: process.env.CI ?? 'true' },
      },
      (err, stdout, stderr) => {
        const base = { stdout: String(stdout ?? ''), stderr: String(stderr ?? '') };
        if (!err) return done({ ...base, exitCode: 0, failure: null });
        const code = (err as { code?: unknown }).code;
        if (typeof code === 'number') return done({ ...base, exitCode: code, failure: null });
        const failure = err.killed
          ? `\`${command}\` did not finish within ${Math.round(timeout / 1000)} seconds`
          : `could not start \`${command}\`: ${err.message}`;
        return done({ ...base, exitCode: null, failure });
      },
    );
  });
};

/**
 * Split a test command into words. Quotes group words. Shell operators throw,
 * because no shell runs the command: they would reach the tool as text.
 */
export function splitCommand(command: string): string[] {
  const words: string[] = [];
  let word = '';
  let inWord = false;
  let quote: string | null = null;
  for (const ch of command) {
    if (quote) {
      if (ch === quote) quote = null;
      else word += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
      inWord = true;
    } else if (/\s/.test(ch)) {
      if (inWord) words.push(word);
      word = '';
      inWord = false;
    } else if (/[&|;<>]/.test(ch)) {
      throw new Error(
        `the test command \`${command}\` uses a shell operator (\`${ch}\`). Put it in a package.json script and pass \`npm run <script>\`.`,
      );
    } else {
      word += ch;
      inWord = true;
    }
  }
  if (quote) throw new Error(`the test command \`${command}\` has an unclosed quote.`);
  if (inWord) words.push(word);
  return words;
}
