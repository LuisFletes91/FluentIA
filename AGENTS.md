# FluentAI repository instructions
Read SPEC.md before changing code. Implement one milestone at a time, beginning M0. Keep TypeScript strict, validate API payloads, isolate providers, use migrations and RLS. No fabricated metrics, no pronunciation scores derived from text, no API secrets in browser or source control. Default mock mode for tests, clearly label mock UI. Verify current official provider docs and supported model IDs. Never make paid live calls without user approval. Run lint, typecheck and tests after changes; report failures and manual checks not executed. Keep README and .env.example current. Avoid broad refactors and commercial features. Ask before destructive operations or deployment. Use English UI and Spanish feedback. Do not claim C1 certification.

## Agent orchestration (token saving)
- Opus is the orchestrator of every session. It plans, reviews and is the only one that commits, pushes and opens PRs.
- Delegate reading of the repo, uploaded files (`/mnt/project-files/`) and context to the `explore` subagent (Haiku, read-only, `.claude/agents/explore.md`).
- Delegate non-trivial code writing to the `coder` subagent (Sonnet, `.claude/agents/coder.md`) with a brief: goal, files, acceptance criteria.
- Opus reviews every result from `explore` and `coder` before acting on it (reads the diff, re-runs checks if needed).
- Trivial changes (a few lines in files already read) are done by Opus directly, because delegating them costs more than doing them.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
