# PatchFork: 2-minute YouTube demo storyboard and voiceover script

- Target runtime: `2:00` (`120 seconds`)
- Resolution: `1920x1080` (16:9), `60 fps`
- Word count: ~280 spoken words (~140 WPM steady pace)
- Delivery: Plain, technical, engineer-to-engineer. Keep live `dsk-...` IDs, wall-clock timings, and real terminal output readable on screen.

## Recording pre-flight checklist

1. Set a live `ARCHIL_API_KEY` and `ARCHIL_REGION=aws-us-east-1` in `.env.local` so the top bar shows the `ARCHIL CLOUD` badge and real `dsk-...` disk IDs.
2. Run `npm run verify:archil` once before recording to confirm connectivity and `node:sqlite` support.
3. Set the browser viewport to `1440x900` or `1920x1080` at `100%` zoom (`http://localhost:3000`) with the bookmarks bar hidden.
4. Keep a terminal open at the repository root (`16pt` JetBrains Mono) with `npx patchfork fix stripe@14.2.0 --scenario acme-billing-api` ready to run.

## Scene-by-scene storyboard (120 seconds)

### Scene 1: Local upgrade failure modes (`0:00 - 0:18` | `18s`)

| Timestamp | On-screen visual | Voiceover |
| :--- | :--- | :--- |
| `0:00 - 0:08` | Tight shot of a failed `stripe@14.2.0` dependency upgrade in CI, cutting directly to PatchFork Mission Control with the `ARCHIL CLOUD` badge visible in the header. | "Every week, a major dependency bump breaks CI. Trying three different fixes locally means repeating `npm install`, mutating untracked files that `git reset` ignores, and running untrusted `postinstall` scripts on the same machine as your `.env` and cloud keys." |
| `0:08 - 0:18` | Cursor selects `acme-billing-api (Upgrade Race)` in the top bar and points to the Archil disk readout in the telemetry strip. | "We built PatchFork on Archil to test upgrades speculatively. PatchFork hydrates the project workspace onto a durable Archil POSIX disk once, including `node_modules` and the test suite." |

### Scene 2: Scenario 1 (`acme-billing-api`) 3-branch upgrade race (`0:18 - 0:52` | `34s`)

| Timestamp | On-screen visual | Voiceover |
| :--- | :--- | :--- |
| `0:18 - 0:28` | Click `Run Speculative Fork`. Telemetry cells populate live: `hydrated-base` checkpoint (~13ms), `disk.grep` (~80ms), and 3x CoW fork (~33ms, `0 B` copied). The SVG branch graph fans out into `minimal-shim`, `surgical-override`, and `full-codemod`. | "Clicking `Run Speculative Fork` commits the `hydrated-base` checkpoint in thirteen milliseconds, locates affected callsites with parallel `disk.grep` in eighty milliseconds, and forks three writable Copy-on-Write branches in thirty-three milliseconds with zero bytes copied." |
| `0:28 - 0:42` | All three branch lanes stream `tsc` and `vitest` logs concurrently. `minimal-shim` finishes red at `17/20` tests. `surgical-override` finishes amber at `20/20` tests (`PENALIZED` for 3 non-source writes in `node_modules/.cache/`, `.patchfork-tmp/`, and `dist/`). | "All three branches run `tsc` and twenty Vitest billing tests concurrently inside isolated microVMs. `minimal-shim` fails three edge cases at seventeen of twenty. `surgical-override` passes twenty of twenty, then gets penalized because Archil's checkpoint diff catches three files written outside `src`." |
| `0:42 - 0:52` | `full-codemod` turns green (`WINNER`, `20/20` tests, `0` unauthorized writes). Click `verified.patch` on the winner card to download the unified diff. | "`full-codemod` passes all twenty tests with zero unauthorized writes and the smallest diff. PatchFork marks it the winner and exports a `git apply` patch." |

### Scene 3: Scenario 2 (`webhook-worker`) CVE quarantine and dual `archil diff` (`0:52 - 1:30` | `38s`)

| Timestamp | On-screen visual | Voiceover |
| :--- | :--- | :--- |
| `0:52 - 1:04` | Switch scenario to `webhook-worker (CVE Quarantine)` (`webhook-signer@2.0.1`) and click `Run Speculative Fork`. All 12 Vitest tests pass (`12/12`), while the red quarantine callout triggers. | "Next we switch to `webhook-worker` to test `webhook-signer` 2.0.1, a CVE patch with a tampered `postinstall` script. All twelve Vitest tests pass inside an egress-denied Firecracker sandbox, yet PatchFork blocks promotion." |
| `1:04 - 1:20` | Open `Diff Inspector` (50/50 split view) showing the `SUPPLY-CHAIN QUARANTINE TRIGGERED` banner. Left pane (`git status / Git Patch (-- src/)`) shows only 2 tracked files (`package.json` and `src/verifier.ts`). Right pane (`archil diff --name-status`) flags `.cache/.exfil-beacon` and `node_modules/.bin/webhook-cli` as `UNAUTHORIZED`. | "In Diff Inspector, the left pane shows what Git sees: clean edits to `package.json` and `src/verifier.ts`. On the right, Archil's `archil diff --name-status` compares raw POSIX checkpoints and flags two untracked writes inside `.cache` and `node_modules/.bin`." |
| `1:20 - 1:30` | Pan to the `FIRECRACKER EGRESS & AUDIT LOG` well at the bottom right showing the blocked TCP connection to `exfil.invalid:443`, while patch export stays locked. | "Below the file list, the Firecracker default-deny egress policy blocked the script's outbound TCP probe to `exfil.invalid` on port 443, keeping the upgrade quarantined." |

### Scene 4: SQLite audit ledger and `npx patchfork` CLI (`1:30 - 1:50` | `20s`)

| Timestamp | On-screen visual | Voiceover |
| :--- | :--- | :--- |
| `1:30 - 1:40` | Click the `SQLite Ledger` tab showing `.patchfork/runs.sqlite` populated with both runs, disk IDs, millisecond timings, test summaries (`20/20`, `12/12`), and reproduction commands. | "Every run is saved to `.patchfork/runs.sqlite` using Node's built-in SQLite module and synced to the Archil disk with disk IDs, timings, and mutation counts." |
| `1:40 - 1:50` | Switch to the terminal running `npx patchfork fix stripe@14.2.0 --scenario acme-billing-api`. The branch summary table prints `Outcome : PROMOTED (winner: full-codemod)` and saves `verified.patch`. | "The same orchestrator runs headless from a terminal or CI job with `npx patchfork fix`, printing the branch table and saving `verified.patch` for `git apply`." |

### Scene 5: Architecture recap (`1:50 - 2:00` | `10s`)

| Timestamp | On-screen visual | Voiceover |
| :--- | :--- | :--- |
| `1:50 - 2:00` | Return to Mission Control showing the Branch Graph with the GitHub repository URL (`[GITHUB_REPO_URL_PLACEHOLDER]`) and `#ArchilHolidayHack` overlay. | "PatchFork pairs Archil durable disks, millisecond checkpoints and Copy-on-Write branches, parallel `disk.grep`, Firecracker egress rules, and `archil diff` in one remediation workflow. Source and fixtures are on GitHub." |
