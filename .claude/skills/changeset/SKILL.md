---
name: changeset
description: Write the changeset for the current branch, or decide that it needs none. Use before opening a pull request, or when asked to add a changeset or changelog entry.
---

# Write a changeset

1. Read what changed: `git diff origin/main...HEAD` plus uncommitted changes. Look at `.changeset/*.md` for one this branch already has, and update it instead of adding a second.
2. Decide whether someone using the published package would notice. Only `src/`, `README.md` and the published fields of `package.json` can matter to them. If they wouldn't notice, say so and stop.
3. Pick the bump from their side: `patch` for a fix, `minor` for something new. A breaking change is `major`, or `minor` while the version is below 1.0.
4. Write `.changeset/<two-or-three-words>.md`:

   ```md
   ---
   "redstring": patch
   ---

   The label stays inside the view on small screens.
   ```

   Say what is different for them and, if it breaks something, what to change in their code. Leave out file names and internals.
5. Run `pnpm changeset status` to check that it parses.
