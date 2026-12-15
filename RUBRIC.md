# Archil Holiday Hackathon — Rubric & Track Lock

## Event Overview
- **Hackathon:** The Holiday Hackathon (`https://archil.com/holiday-hackathon`)
- **Host:** Archil (`@archildata`) — *"The serverless runtime for intelligence"* (durable POSIX shared disks + Firecracker microVM sandboxes + one-shot serverless `disk.exec()` / parallel `disk.grep()` + git-compatible branches/checkpoints).
- **Timeline:**
  - Opens: December 3, 2026
  - **Deadline:** December 14, 2026 at 11:59pm PT (**December 15, 2026 at 07:59 UTC / 14:59 WIB**)
  - Winners Announced: December 22, 2026 (via `@archildata` reply on X)
- **Format:** 100% online, free entry, solo or team.
- **Free Credits:** `$100` Archil credits (1 month) via `https://console.archil.com/redeem?code=HOLIDAYHACK&utm_source=holiday-hackathon` (no credit card required).

## Track Lock (EV Decision)
- **Tracks:** Single Open Track (*"Build whatever you like"* — prompt: *"Build an agent that does real work"*).
- **Sponsor Bounties:** None (no bounty stacking required).
- **EV Assessment:** **EXTREME HIGH EV.** 9 total prizes (1 Mac mini, 3 noise-cancelling headphones, 5 × $2,000 Archil credits) vs. only ~12 public submissions with ~24 hours remaining.
- **Decision:** **LOCKED — Open Track, targeting 1st Place (Mac mini).**

## Mandatory Eligibility Checklist ("The Nice List")
1. **Built on Archil:** Must genuinely use Archil (disks, sandboxes, serverless `exec`/`grep`, branches/checkpoints, or tool calls). Both `README.md` and demo video MUST clearly explain how Archil is used.
2. **Public GitHub Repo:** Open-source with clear `README.md` explaining what the project does and how to run it.
3. **Public YouTube Video:** Short working demo (public or unlisted) showing real execution. *"A clear demo video goes a long way."*
4. **Submission Post on X:** Link both GitHub repo and YouTube video, tag `@archildata`, and include `#ArchilHolidayHack`.

## Judging Criteria (Archil Engineering Team)
Reviewed directly by the Archil team on three pillars:
1. **Usefulness (Real Work):** Does the agent solve a painful, concrete, recurring engineering or operational problem — not a toy chat wrapper?
2. **Creativity (Archil-Native Leverage):** Does it showcase Archil's *unique* primitives in a way that would be painful or impossible on plain S3/Docker/Lambda? Specifically:
   - Shared durable POSIX disk + native SQLite / immutable append logs
   - **Branches & git-compatible Checkpoints / Checkpoint Diffing** (launched Dec 6, 2026 — brand-new flagship feature!)
   - **CoW Firecracker Sandbox Forking** + isolated egress firewall / credential brokering
   - **Serverless `disk.exec()`** (one-shot microVM execution) & **parallel `disk.grep()`** (~80ms search)
3. **Craftsmanship (Well Made):** Clean architecture, real reproducible execution (zero fake/mocked hashes or outputs), crisp anti-slop UI/UX, thorough README, and a crystal-clear, high-impact demo video.

## Technical Requirements & SDKs
- **TypeScript SDK:** `disk` / `archil` on npm (Node.js ≥ 22.19), `@archildata/ai-sdk` (`createDiskTools` for Vercel AI SDK), `@archildata/langchain`.
- **Python SDK:** `archil` on PyPI (Python ≥ 3.10, sync & async `.aio`).
- **Env Vars:** `ARCHIL_API_KEY`, `ARCHIL_REGION` (`aws-us-east-1`, `aws-us-west-2`, `aws-eu-west-1` support disks + sandboxes + serverless exec).
