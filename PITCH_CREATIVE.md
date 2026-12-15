# PITCH_CREATIVE: RedBranch

## 1. Project Name
**RedBranch** — *Adversarial Red-vs-Blue Security Verification on Branched Archil Disks*

## 2. One-Liner
An autonomous Red-Team vs. Blue-Team security agent that forks your repo on Archil into parallel Firecracker universes, **proves** real exploits with 13ms filesystem checkpoint diffs, races competing AI patches against both the live exploit and your test suite, and promotes only the verified fix.

---

## 3. The Asymmetric Hook ("Prove It, Don't Lint It")
Static security scanners (Semgrep, Snyk, CodeQL) drown teams in 80% false positives and never prove an exploit actually works—or that an AI-generated patch doesn't break production. Meanwhile, every developer shipping AI-assisted code is deploying silent SQL injections, path traversals, and auth bypasses.

**The asymmetric twist:** Instead of one linear agent *guessing* about bugs, **RedBranch pits opposing autonomous agents against each other inside branched copies of the exact same Archil Disk**:
1. **Zero False Positives (Red Agents):** Every suspected attack surface gets its own 33ms CoW branch. A Red Agent boots the real app inside an egress-locked Firecracker sandbox and attempts to capture a real filesystem canary (`/var/canary.flag`) or corrupt/exfiltrate SQLite state. If the exploit doesn't produce a verified **Archil Checkpoint Diff**, the finding is discarded.
2. **Zero Broken Fixes (Blue Agents):** For every *proven* breach, RedBranch forks from the exact pre-attack checkpoint into 3 competing Blue-Team patch branches. Each Blue Agent writes a different fix, then Archil's serverless `disk.exec()` runs **both** the Red Agent's exact saved exploit script (must now **FAIL**) and the repository's real test suite (must **PASS 100%**).
3. **Cryptographic Filesystem Forensics:** Judges and engineers don't trust an LLM saying *"I fixed it."* They see the literal **Archil Checkpoint Diff** before/after detonation (proving the breach) and before/after patching (proving a minimal, side-effect-free fix).

**Why judges stop scrolling X:** Every top technical competitor is a terminal-only dev utility. RedBranch opens with a high-contrast, real-time **Tactical Branch Graph** where a repo splits into 4 parallel Red-Team detonation timelines, lights up **Signal Red** on proven breaches with live checkpoint diffs, then fans out 3 Blue-Team patch branches racing to turn **Phosphor Green**.

---

## 4. Why Only Archil Can Do This
Building RedBranch on plain AWS Lambda, S3, or Docker/GitHub Actions breaks immediately:
- **S3 + Lambda:** No shared POSIX filesystem, no native SQLite state, no live local app servers, and no sub-second copy-on-write disk branching.
- **Docker / GitHub Actions:** Cloning and installing `node_modules` / Python venvs + seeding SQLite across 7+ isolated attack/patch branches takes minutes and gigabytes of duplicated layers, lacks hardware kernel isolation when detonating untrusted exploits, and has no filesystem-level checkpoint diffing to catch hidden side-effects.

**RedBranch natively fuses ALL FIVE of Archil's flagship primitives into one inseparable loop:**
1. **Durable Shared POSIX Disk + Native SQLite:** Holds the target repo, pre-installed dependencies, seeded SQLite database, canary traps, and a shared `redbranch.db` telemetry store.
2. **Parallel `disk.grep()` (~80ms):** Instant repo-wide attack-surface recon (SQL sinks, `fs.readFile`, `child_process`, auth middleware, `.env` access) across ephemeral microVMs before booting a single server.
3. **33ms Copy-on-Write Disk Branches:** Instant, zero-copy fan-out into `N` Red-Team detonation branches and `M` Blue-Team patch-race branches—each inheriting the exact `node_modules` and SQLite state in milliseconds.
4. **Egress-Locked Firecracker Sandboxes + Serverless `disk.exec()`:** Hardware-isolated microVMs safely boot the target app, detonate live exploit payloads without host/network escape risk, and deterministically run exploit replay + `npm test`/`pytest`.
5. **13ms Checkpoints & Git-Compatible Checkpoint Diffing (Dec 6 Launch Feature):** Captures `pre-attack`, `post-attack`, and `post-patch` checkpoints to prove exact filesystem mutations (exfiltrated canary, modified DB rows, dropped payloads) and audit the minimal winning patch.

---

## 5. Architecture & Real Archil API Calls

```text
[Target GitHub Repo / Local Path]
        │
        ▼  1. Ingest onto Durable Archil Disk (`main`) + Seed Canary Trap
[Archil Disk: redbranch-workspace]  (POSIX FS + SQLite + node_modules)
        │
        ├─► 2. RECON: parallel `disk.grep()` (~80ms)
        │      Finds candidate sinks -> Gemini ranks top 4 attack surfaces
        │
        ├─► 3. RED DETONATION (4x Parallel 33ms CoW Branches)
        │      ├── branch("red/sqli")           ─► ckpt("pre") ─► disk.exec(boot + exploit) ─► ckpt("post") ─► diff()
        │      ├── branch("red/path-traversal") ─► ckpt("pre") ─► disk.exec(boot + exploit) ─► ckpt("post") ─► diff()
        │      ├── branch("red/auth-bypass")    ─► ckpt("pre") ─► disk.exec(boot + exploit) ─► ckpt("post") ─► diff()
        │      └── branch("red/decoy-safe")     ─► ckpt("pre") ─► disk.exec(boot + exploit) ─► [NO BREACH -> DISCARD]
        │
        ├─► 4. BLUE PATCH RACE (3x Parallel CoW Branches per Proven Breach)
        │      Forked from exact `ckpt("pre")` so no exploit artifacts pollute the fix:
        │      ├── branch("blue/minimal-fix")   ─► patch ─► disk.exec(red-exploit + npm test) ─► [PASS + BLOCKED ✅]
        │      ├── branch("blue/strict-schema") ─► patch ─► disk.exec(red-exploit + npm test) ─► [TEST REGRESSION ❌]
        │      └── branch("blue/middleware")    ─► patch ─► disk.exec(red-exploit + npm test) ─► [EXPLOIT SUCCEEDS ❌]
        │
        └─► 5. AUDIT & PROMOTE
               Archil Checkpoint Diff (`ckpt("pre")` vs winning `ckpt("patched")`)
               ─► Exports verified `.patch` + reproducible Exploit-to-Fix Proof Bundle
```

### Concrete Archil SDK Touchpoints (TypeScript `archil` / `disk` SDK)
- **Disk Provisioning & Seeding:** Create/mount workspace disk, clone target repo, install deps once on `main`, write canary trap file (`/workspace/.canary_secret`), and record baseline checkpoint `cp_base`.
- **Fast Attack-Surface Recon:** `await disk.grep({ pattern: "(SELECT|INSERT|readFile|exec|jwt\\.decode|req\\.params)", path: "/workspace/src" })` — runs in ~80ms across the disk and returns exact file/line hits.
- **Zero-Copy Red Branch Fan-Out:** `Promise.all(targets.map(t => disk.branch.create({ name: "red/" + t.id, from: cp_base })))` — 33ms CoW forks.
- **Isolated Detonation via `disk.exec()`:** On each Red branch, run the app server + Red Agent's generated exploit script inside an egress-restricted Firecracker microVM, capturing stdout/stderr, HTTP status, and exit code.
- **Forensic Checkpoint & Diff:** Capture `cp_red_after` in ~13ms; run Archil checkpoint diff (`cp_base..cp_red_after`) to verify unauthorized file creation/modification or canary exfiltration.
- **Speculative Blue Patch Race:** Fork 3 Blue branches from `cp_base`, apply 3 distinct LLM-generated patch strategies, run `disk.exec("node exploit.js && npm test")` on all 3 in parallel, diff the winning branch against `cp_base`, and emit a clean unified patch + verification receipt.

---

## 6. Visual Demo Storyboard (2-Minute YouTube Video)

| Time | Visual on Screen | Real Proof Shown |
| :--- | :--- | :--- |
| **0:00–0:15** | **The Hook:** Dark-mode, anti-slop **RedBranch Mission Control** UI. Paste a real repo (`vault-api`, an Express + SQLite SaaS backend) and click **Detonate & Verify**. | Live `disk.grep()` completes in **~80ms**, highlighting 4 candidate attack surfaces (including 1 safe decoy). |
| **0:15–0:50** | **Parallel Red-Team Detonation:** The DAG visually splits into 4 live CoW branches (`33ms fork` badges). Live Firecracker terminal chips stream real HTTP/exploit output. 1 decoy branch grays out (*False Positive Eliminated*). 2 branches flash **Signal Red** (*PROVEN BREACH: SQLi + Path Traversal*). | Click a red branch to open **Archil's native Checkpoint Diff**—showing the exact exfiltrated canary secret and mutated SQLite bytes captured in a **13ms checkpoint**. |
| **0:50–1:30** | **Parallel Blue-Team Patch Race:** From the clean `pre-attack` checkpoint, 3 Blue branches fan out simultaneously for each breach. Each writes a competing patch and runs **both** the Red exploit and the repo's 15-test suite via `disk.exec()`. Two branches fail (one breaks tests, one still leaks); the winner turns **Phosphor Green**. | Live test runner output (`15/15 tests passed`) + exploit replay output (`403 Blocked — Canary Intact`) + minimal **Archil Checkpoint Diff**. |
| **1:30–1:50** | **Under the Hood (Archil Telemetry Drawer):** Toggle the Archil Inspector showing real Disk IDs, real Branch IDs, real Checkpoint hashes, real latency metrics (`grep`, `branch`, `checkpoint`, `exec`), and CLI parity (`npx redbranch run`). | 100% live execution proof—zero mocks, zero canned JSON. |
| **1:50–2:00** | **Export & Closer:** Click **Download Verified PR Patch** (clean `.diff` + proof bundle). End card: *"Static scanners guess. RedBranch forks reality, proves the exploit, races the fix, and diffs the checkpoint—built natively on Archil."* | Clear GitHub + Archil architecture callout. |

---

## 7. 12-Hour Build Scope (Shippable, Zero Fluff)
- **Hours 0–2 (Archil Core & Target App):**
  - Verify `ARCHIL_API_KEY` + TypeScript SDK (`disk`, `exec`, `grep`, `branch`, `checkpoint`, `diff`).
  - Build/seed a realistic, clean target repo (`vault-api`: Express + SQLite + 15 real unit tests + 3 real subtle bugs: SQLi, Path Traversal, Broken Auth + 1 safe decoy route) AND allow pasting any public Node/Express GitHub repo URL.
- **Hours 2–6 (RedBranch Engine & Agent Loop):**
  - Implement `ReconAgent` (`disk.grep()` + Gemini structured triage).
  - Implement `RedAgent` (parallel CoW branches + Firecracker `disk.exec()` exploit runner + 13ms checkpoint + checkpoint diff forensic verifier).
  - Implement `BlueAgent` (3x parallel speculative patch branches from `cp_base` + dual verification: Red exploit must fail AND `npm test` must pass).
  - Persist all runs, branch metadata, and checkpoint diffs in SQLite + expose SSE event stream and CLI (`npx redbranch`).
- **Hours 6–9 (Anti-Slop Mission Control UI):**
  - Build crisp dark tactical UI (Obsidian `#09090B`, Signal Red `#FF3B30`, Phosphor Green `#10B981`, Monospace JetBrains Mono telemetry) with:
    1. Live interactive Branch DAG (Main -> Red Fan-out -> Checkpoints -> Blue Race -> Winner).
    2. Native Checkpoint Diff Viewer (filesystem + code diff tabs).
    3. Live Firecracker Execution Log Drawer + Verified PR Patch Export.
- **Hours 9–11 (Hardening & Browser QA):**
  - Run end-to-end live runs against real Archil infrastructure; verify zero console errors, zero mock fallbacks, crisp responsive layout, and deterministic demo repeatability.
- **Hours 11–12 (Demo Video, README & Submission):**
  - Record crisp 1080p 2-minute YouTube demo, polish `README.md` with clear Archil architecture diagram & reproducible setup, push public GitHub repo, and post on X tagging `@archildata` + `#ArchilHolidayHack`.

---

## 8. Why It Beats `interleave`, `ctrlz`, and `VeriFork`

| Competitor | Their Strength | Their Blind Spot | How **RedBranch** Beats Them |
| :--- | :--- | :--- | :--- |
| **`interleave`** (`@kimteyley`) | Slick RAM+SQLite fork for race-condition debugging. | Terminal-only; only *detects* a narrow concurrency bug; doesn't fix or verify patches. | RedBranch **proves** high-impact security exploits AND **races/verifies fixes** end-to-end with a standout visual Mission Control UI. |
| **`ctrlz`** (`@mnafees`) | Clean Postgres undo/time-travel via forks. | Single-primitive CLI utility; DB-only rollback, not an autonomous agent doing real work. | RedBranch is a genuine multi-agent workflow combining **5 Archil primitives** (`disk`, `grep`, `branch`, `checkpoint/diff`, `exec`) for real security engineering. |
| **`VeriFork`** (`@IdontCareglgn`) | Clever CoW evolutionary eval & anti-cheat harness. | Narrow benchmark/eval niche; CLI-heavy; hard for general devs to feel "I need this tomorrow." | RedBranch targets a universal, urgent pain (shipping secure code fast without linter noise) and showcases Archil's **brand-new Dec 6 Checkpoint Diffing** as the star of the show. |
