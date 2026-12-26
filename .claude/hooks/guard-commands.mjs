// PreToolUse: refuses commands that lose work or bypass the project's tooling.
// Exit code 2 blocks the command and shows stderr to Claude.
import { json } from 'node:stream/consumers';

const rules = [
  [
    /\bgit\s+push\b.*(\s--force(?!-with-lease)\b|\s-[a-z]*f\b)/,
    'Force pushing can erase commits. Use --force-with-lease on your own branch.',
  ],
  [
    /\bgit\s+push\b.*\s(\S+:)?(refs\/heads\/)?main(\s|$)/,
    'main only changes through pull requests. Push a branch instead.',
  ],
  [
    /\bgit\s+(reset\s+--hard|clean\s+-[a-z]*f|checkout\s+(--\s+)?\.|restore\s+\.)/,
    'This discards uncommitted work. Ask the person first.',
  ],
  [
    /(^|[;&|]\s*)(npm|yarn)\s+(i|install|ci|add|remove|uninstall|run|test|publish)\b/,
    'This project uses pnpm.',
  ],
  [
    /\b(pnpm|npm|changeset)\s+publish\b/,
    'Releases are published by .github/workflows/push-release.yaml only.',
  ],
];

const { tool_input: input } = await json(process.stdin);
const reason = rules.find(([pattern]) => pattern.test(input?.command ?? ''));
if (reason) {
  console.error(reason[1]);
  process.exitCode = 2;
}
