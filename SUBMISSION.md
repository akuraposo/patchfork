# PatchFork submission package (`#ArchilHolidayHack`)

- Event: [Archil Holiday Hackathon](https://archil.com/holiday-hackathon)
- Track: Open Track ("Build an agent that does real work")
- Deadline: December 14, 2026 at 11:59pm PT (`December 15, 2026 at 07:59 UTC / 14:59 WIB`)
- Winner announcement: December 22, 2026 via `@archildata` reply on X

## Link placeholders (fill before publishing)

| Deliverable | URL | Done |
| :--- | :--- | :---: |
| Public GitHub repository | https://github.com/akuraposo/patchfork | `[x]` |
| YouTube demo video (2:00, 1080p) | `[YOUTUBE_DEMO_URL_PLACEHOLDER]` | `[ ]` |
| Live Web Studio deployment | `[LIVE_DEMO_URL_PLACEHOLDER]` | `[ ]` |
| X submission post | `[X_POST_URL_PLACEHOLDER]` | `[ ]` |

## Eligibility checklist ("The Nice List")

- [ ] 1. Built on Archil
  - Uses `disk@1.20.0` (`Archil`, `createDisk`, `getDisk`, `createSandbox`, `putObject`, `grep`, `createBranch`, `exec`, `sandboxes.create`) and `@archildata/ai-sdk@0.0.37` (`createDiskTools`, `createArchilSandboxSession`).
  - Uses Archil checkpoints (`hydrated-base`, `pre-install`, `verified`), dual-mode checkpoint diffing (`archil diff --name-status` full POSIX audit paired with a `src/` / `tests/` / `package.json` unified Git patch), and an on-disk SQLite ledger (`.patchfork/runs.sqlite`).
  - Both `README.md` and the YouTube video show how each Archil primitive fits into the remediation pipeline.
- [ ] 2. Public GitHub repository
  - Repository visibility is set to Public.
  - `.env`, `.env.local`, `.patchfork/`, `*.sqlite`, and `*.patch` are excluded by `.gitignore`, with zero secrets tracked in Git.
  - `README.md` contains the architecture diagram, Archil primitive breakdown, `HOLIDAYHACK` `$100` credit link, and verified `npm run verify:archil`, `npm run dev`, and `npx patchfork fix` commands.
- [ ] 3. Public YouTube demo video
  - Uploaded at `1920x1080` (`2:00` runtime) as Public (or Unlisted and playable without sign-in).
  - Shows live `ARCHIL CLOUD` runs with `dsk-...` disk IDs, measured millisecond timings, `acme-billing-api` (`17/20` vs `20/20` penalized vs `20/20` winner), `webhook-worker` (`12/12` tests passing while quarantined by egress rules and `archil diff --name-status`), `.patchfork/runs.sqlite`, and `npx patchfork fix` in the terminal.
- [ ] 4. Submission post on X
  - Posted from a public X account before Dec 14, 2026 at 11:59pm PT.
  - Includes links to both the public GitHub repository and the YouTube demo video.
  - Mentions `@archildata` and `#ArchilHolidayHack`.

## Ready-to-post X copy

### Option A: Single post (fits within 280 characters including two links)

```text
Built PatchFork for #ArchilHolidayHack @archildata

Forks a hydrated repo into 3 CoW disk branches in 33ms, runs Vitest in Firecracker VMs, and uses archil diff --name-status to block rogue postinstall writes.

Demo: [YOUTUBE_DEMO_URL_PLACEHOLDER]
Code: https://github.com/akuraposo/patchfork
```

### Option B: Main post and technical reply

Post 1 (main submission):
```text
Built PatchFork for #ArchilHolidayHack with @archildata: a speculative dependency upgrade and CVE quarantine engine (Web Studio + npx patchfork fix).

Hydrates a repo once on an Archil POSIX disk, checkpoints in 13ms, greps callsites in ~80ms, forks 3 CoW branches in 33ms, runs tsc + Vitest in Firecracker microVMs, and exports verified.patch.

2-min demo: [YOUTUBE_DEMO_URL_PLACEHOLDER]
GitHub: https://github.com/akuraposo/patchfork
```

Post 2 (technical reply):
```text
Why git worktree breaks down on dependency upgrades:
1. Worktrees only branch git-tracked files, forcing repeat npm installs across branches. Archil CoW branches fork the full /mnt/archil mount (including node_modules) in 33ms with 0 bytes copied.
2. In our webhook-worker CVE fixture, all 12/12 Vitest tests pass and git status sees only 2 tracked files, while postinstall.mjs probes 1.1.1.1:443 and writes to .cache/ and node_modules/.bin/. Firecracker default-deny egress blocks the probe and full POSIX diffing catches both untracked writes.
3. Every run records disk IDs, checkpoints, and ms latencies in .patchfork/runs.sqlite.
```

## YouTube upload metadata

Title:
`PatchFork: Speculative Dependency & CVE Remediation on Archil (#ArchilHolidayHack)`

Description:
```text
PatchFork tests breaking dependency upgrades and untrusted CVE patches across parallel Copy-on-Write branches of an Archil POSIX disk. It combines durable disks (disk@1.20.0), 13ms checkpoints, ~80ms parallel disk.grep(), 33ms CoW branches, Firecracker microVM egress policies, concurrent tsc + Vitest execution, Dec 6 archil diff, and an on-disk SQLite audit ledger (.patchfork/runs.sqlite).

GitHub Repository: https://github.com/akuraposo/patchfork
Live Web Studio: [LIVE_DEMO_URL_PLACEHOLDER]
Archil Holiday Hackathon (@archildata): https://archil.com/holiday-hackathon

Chapters:
0:00 Why local dependency upgrades get messy (node_modules, untracked state, postinstall hooks)
0:18 Scenario 1: acme-billing-api 3-branch CoW upgrade race (stripe@14.2.0, 20 Vitest tests)
0:52 Scenario 2: webhook-worker CVE postinstall quarantine and dual archil diff (12 Vitest tests)
1:30 SQLite audit ledger (.patchfork/runs.sqlite) and npx patchfork CLI
1:50 Architecture recap and GitHub repository
```
