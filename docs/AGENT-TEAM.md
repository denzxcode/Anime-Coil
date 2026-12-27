# Anime Coil specialist team

## Setup and invocation

The coordinator owns architecture, integration and final verification. Four roles are registered through `[agents.<role>]` descriptions/config_file layers, verified by installed Codex CLI 0.162.0-alpha.2. `[agents].max_concurrent_threads_per_session = 3` limits concurrent spawned threads excluding the primary. No model, reasoning, permission, plugin or global-setting overrides are introduced.

Start a fresh Codex session in the actual checkout or the selected pointer folder. Project config must be trusted/loaded; existing sessions do not prove a newly edited configuration was applied. Ask normally, for example:

- "Investigate this frame-time spike with Performance Engineering; have Simulation & QA independently check deterministic behavior. Keep investigation read-only."
- "Polish this attack with Visual & Environment. Have Performance Engineering review the cost and Simulation & QA check restoration. Assign file ownership before editing."
- "Fix Kairo's projectile bug using Gameplay & Combat, with independent Simulation & QA review. Preserve other characters."

Use at most three specialists at once; do not activate all four automatically. Trivial work needs only the coordinator. Medium work uses one or two; major work uses two or three. No nested delegation without explicit coordinator authorization. Reserve exclusive benchmark time. A task assignment states goal, exact writable files (or none), protected files, acceptance criteria and checks.

| Role | Responsibility |
|---|---|
| performance_engineering | Equivalent baselines; CPU/GPU, allocation/GC, submission/state changes, uploads/matrices, culling and spatial queries; ranked optimizations and retained regressions. |
| simulation_qa | Independent correctness/reproduction; fixed-step, RNG/replay parity, collision, projectile/actor lifecycle and focused tests. |
| visual_environment | Shibuya composition/materials, coherent art, shaders/VFX/animation and combat readability within existing budgets. |
| gameplay_combat | Explicitly delegated ability/AI/projectile/balance work; character identity, reversibility and deterministic validation. |

Every report contains Task, Findings, Changes, Verification, Risks and Recommendation. Checks not executed are labeled; observations and hypotheses remain distinct.

## Configuration files

Canonical: `AGENTS.md`, `.codex/config.toml`, and four `.codex/agents/<role>.toml` instruction layers. Portable relative registrations remain inside this repository. The pointer folder has its own short `AGENTS.md` and `.codex/config.toml` with absolute references to these same role files; moving the checkout requires updating pointer registrations.

This document is `docs/AGENT-TEAM.md`. Run `python scripts/validate-agent-team.py --native --pointer "C:/Users/denze/Documents/ChatGPT/Anime Coil" --out docs/codex-team-setup/validation.json` from the actual checkout. The validator needs Python 3.11+ (tomllib) and the installed Codex executable; pass `--codex` when it is not on PATH. `--preservation <baseline.json>` also verifies preexisting protected hashes. Reports are local evidence, not application runtime inputs.

## Verified project constraints

- `src/simulation.ts`: STEP=1/60; Arena accepts injected RNG and defaults to Math.random. `src/main.ts` ordinary startup uses Math.random and 20 bots plus the player on both profiles. Seeded benchmark/differential replay checks exist under tests; do not claim universal live-match replay guarantees.
- Character IDs remain ember/Kitsu, nova/Kairo, cloud/Pomu, eclipse/Shiro. Presentation changes do not authorize gameplay changes; current ultimates eliminate at 3.4s and finish at 5.6s.
- Historical 24/10 scenery actor targets are superseded in the review city. `src/worlds/shibuya-life-routes.ts` specifies 64 pedestrians + 8 vehicles desktop, 20 + 4 mobile, with 4/2 taxis. These are separate from the 21-snake fixture.
- `src/worlds/types.ts` and `src/shibuya-identity-assets.ts` define environment ceilings 120/80 draws and 150k/75k triangles. Material ceiling is 32; targets 60/44 draws, 120k/60k triangles, 24 materials. Do not enforce these as complete scene ceilings or claim camera-culled counts equal total asset complexity.
- Desktop CPU median below 10ms/p95 <=16.7ms remain goals. Rendering-only samples exclude simulation/DOM and do not certify whole-game or physical-phone performance. Retain matched unfavorable measurements and investigate repeatable >10% warnings.

## Capability audit and limitations

Official documentation: [subagents](https://learn.chatgpt.com/docs/agent-configuration/subagents). This installation accepts explicit config_file registrations and the three-thread cap; use that tested format rather than unverified APIs, an Agents SDK service or new feature flags. No configuration migration or Codex upgrade is required.

The current chat's collaboration spawn tool has no named-role selector. Its smoke tests therefore use the **instruction fallback**: coordinator reads canonical developer_instructions and supplies them explicitly to a named task. Registration/path resolution is native-config validation; fallback smoke success is not proof of native role dispatch. When a fresh session exposes native selection, use the registered role directly. Parent permission limits always apply.

Strict parsing of the real global config currently rejects an unrelated legacy `[mcp]` field. The validator tests project configuration with isolated CODEX_HOME and trusted project layers and never rewrites global settings. Effective config reads against the real home are attempted separately; permission/state initialization failures are reported, not treated as successful validation. The existing app may override the per-project cap; fresh-session effective configuration must be checked. No claim of a four-agent concurrency stress test is made.

This setup preserves source/assets/tests, current Shiro work and immutable checkpoints. It does not finish or promote that candidate. No game build/benchmark rerun is required for instruction-only changes. Physical-phone, audible-mix and production verification remain separate.
