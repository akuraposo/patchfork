# PatchFork — Anti-Slop Design System (`design.md`)

## 1. Aesthetic Direction
**Tactical Systems Workbench** — inspired by Linear, Raycast, and Firecracker kernel telemetry consoles. High-contrast obsidian surfaces, hairline borders, razor-sharp monospace telemetry, zero decorative gradients, zero glowing neon blobs, zero generic SaaS marketing cards. Every pixel serves real Archil disk, checkpoint, branch, and diff telemetry.

## 2. Typography
- **UI Sans:** `Inter` (Regular `400`, Medium `500`, Semibold `600`) — clean geometric grotesk for labels, navigation, and prose.
- **Data / Code / Telemetry Mono:** `JetBrains Mono` (`400`, `500`) with `font-variant-numeric: tabular-nums` enforced on **all** millisecond latencies (`13ms`, `33ms`, `82ms`), test ratios (`38/38`), file counts, disk IDs (`dsk-9f2a...`), and checkpoint hashes.
- **Weight Discipline:** Never use heavy `700/800` bold on large hero numbers; use crisp `500` Medium numerals paired with `11px` uppercase tracked (`0.08em`) muted labels.
- **Scale:**
  - Page / Workspace Title: `18px` / `24px`, `500`
  - Section Header: `13px` / `18px`, `600`
  - Telemetry KPI Value: `20px` / `24px`, `500` Mono (`tabular-nums`)
  - Body / Log Line: `13px` / `20px`, `400`
  - Micro Label / Badge: `11px` / `16px`, `500`, uppercase tracking `0.06em`

## 3. Color System (Exact Hex Tokens)
- **Canvas (App Background):** `#09090B` (Obsidian)
- **Primary Surface (Panels / Lanes):** `#111114`
- **Elevated Surface (Headers / Code Well / Drawer):** `#18181B`
- **Subtle Track / Input Fill:** `#1F1F23`
- **Hairline Border (Default):** `#27272A` (`1px solid`)
- **Hairline Border (Active / Hover):** `#3F3F46`
- **Primary Ink:** `#FAFAFA`
- **Secondary Ink:** `#A1A1AA`
- **Muted / Disabled Ink:** `#71717A`
- **Semantic Status Accents (Used Sparingly — Never Decorative):**
  - **Phosphor Green (Verified Winner / Clean Pass):** `#10B981` (tinted fill `#10B98114`, border `#10B98140`)
  - **Signal Red (Breach / Unauthorized POSIX Write / Test Fail / Egress Blocked):** `#FF3B30` (tinted fill `#FF3B3014`, border `#FF3B3040`)
  - **Amber Warning (Blasted Footprint / Penalized Branch):** `#F59E0B` (tinted fill `#F59E0B14`, border `#F59E0B40`)
  - **Archil Ice / Info Accent (Active Execution / Branch Node / Selected Tab):** `#38BDF8` (tinted fill `#38BDF814`, border `#38BDF840`)

## 4. Spacing, Layout & Grid
- **Base Unit:** `4px`
- **Max Width:** `1440px` fluid container (`px-6` desktop, `px-4` at `1024px`)
- **App Shell:**
  - **Top Command Header (`52px`):** Brand mark (`PatchFork` + `ARCHIL` pill), Scenario Switcher pills (`acme-billing-api` / `webhook-worker` / `Custom Repo`), primary CTA (`Run Speculative Fork`), and Ledger / CLI view tabs.
  - **Archil Telemetry Strip (`48px`):** 5 compact hairline-separated cells showing live real-ms counters (`Disk ID`, `Checkpoint`, `disk.grep`, `3× CoW Fork`, `archil diff`).
  - **Main Workspace Grid:**
    - Top band: **Tactical Branch Graph** (`180px` height) — horizontal SVG DAG showing `hydrated-base` -> `ckpt` -> 3 parallel CoW branches (`minimal-shim`, `surgical-override`, `full-codemod`) with live state dots and latency edge labels.
    - Middle band: **3-Column Branch Execution Lanes** (`grid-cols-3` at `1440px`, responsive `grid-cols-1 lg:grid-cols-3` with `16px` gap) — each lane card shows strategy header, status pill, `tsc` + `vitest` pass meter, `archil diff` file count, and scrollable live microVM stdout well.
    - Bottom band: **Dual `archil diff` Forensic Inspector** (`2-tab` or split toggle: `Git Patch (-- src/)` vs `Full POSIX Blast Radius (--name-status)`) + **1-Click `.patch` Export Bar**.

## 5. Borders, Elevation & Radii
- **Flat-First Contrast:** Zero drop shadows (`shadow-none`), zero glassmorphism blur, zero neon outer glow. Hierarchy comes strictly from `#09090B` -> `#111114` -> `#18181B` surface stepping and `1px solid #27272A` hairlines.
- **Radius Tokens:**
  - Outer Panel / Card: `8px`
  - Inner Code Well / Log Box: `6px`
  - Buttons / Inputs: `6px`
  - Status Pills / Chips: `4px` (sharp technical pills, not bubbly `9999px` capsules)

## 6. Anti-Slop Guardrails
- Maximum **1** accent-bordered winner card per screen (`#10B98140` border on the promoted branch).
- Zero filler marketing hero banners, zero fake testimonials, zero circular progress rings, zero rainbow gradients.
- Every label must fit cleanly without `...` truncation at `1440px` and `1024px`.
- Monospace `tabular-nums` on every metric so live SSE updates never jitter horizontally.
