// PostToolUse: formats the file Claude just edited, then lints it.
// Exit code 2 hands what is left to fix back to Claude.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { json } from 'node:stream/consumers';

const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
const { tool_input: input } = await json(process.stdin);
const file = relative(root, input?.file_path ?? '');

const run = (tool, ...args) =>
  spawnSync(
    process.execPath,
    [join(root, 'node_modules', tool, 'bin', tool), ...args, file],
    { cwd: root, encoding: 'utf8' },
  );

const checked = /\.(ts|mjs|js)$/.test(file) && !file.startsWith('..');
if (checked && existsSync(join(root, 'node_modules', 'oxfmt'))) {
  run('oxfmt', '--write');
  const lint = run('oxlint', '--deny-warnings');
  if (lint.status !== 0) {
    console.error(lint.stdout + lint.stderr);
    process.exitCode = 2;
  }
}
