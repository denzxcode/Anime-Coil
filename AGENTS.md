# Anime Coil development team

The main agent is the coordinator and final integration authority. Use the smallest useful set of reusable specialists for the user's task; specialist definitions live in `.codex/agents/`, with usage and verified constraints in `docs/AGENT-TEAM.md`.

## Delegation

- Trivial change: coordinator only. Focused feature/fix: optional independent QA. Medium task: one or two relevant specialists. Major update/refactor/optimization: two or three specialists.
- Maximum **three concurrent subagents excluding the coordinator**. Keep all four roles reusable; queue a fourth. Never spawn all four together. Reuse suitable specialists where supported.
- Delegate independent investigation/review in parallel. Before implementation, assign exact, nonoverlapping file ownership, acceptance criteria, baseline and verification commands. Only the coordinator integrates shared runtime changes; never permit concurrent writers to a shared file. Use worktrees only when suitable and authorized; do not lose uncommitted work.
- Specialists may not delegate further without explicit coordinator authorization. Do not generate redundant reviews or automatic busywork.
- Inspect code and tests, delegate, collect six-section reports, resolve conflicts, integrate, verify relevant tests/performance/determinism, then inspect the final diff. The coordinator remains accountable.
- Select a native registered role when the tool supports it. If role selection is absent, read its TOML `developer_instructions` and include them explicitly in the spawn task, naming the role and disclosing this fallback. Do not assume a task name alone binds a native role.

## Preservation and evidence

- Preserve the current dirty checkout, source/assets/tests, approved roster, Shibuya structure, gameplay, saved-data contracts, development selectors, production defaults and file-backed checkpoints unless the user explicitly changes scope.
- Current local version is 1.7.8; do not increment, commit, push, publish or deploy without explicit authorization. Configuration setup does not authorize game refactoring or finishing unrelated candidate work.
- Architecture: `src/main.ts` owns startup/UI/loop; `src/simulation.ts` owns authoritative state; `src/renderer.ts` integrates rendering. Consult world builders, staging/effect modules, asset caches and relevant tests for the assigned subsystem. Preserve synchronous factories, shared immutable resource ownership and teardown-only disposal.
- Fixed simulation STEP is 1/60. Ordinary startup uses Math.random; deterministic tests inject seeded RNG. Preserve state, ordered events and RNG consumption in differential replay checks when simulation is affected.
- Standard matches start with 20 bots plus the player on both profiles; practice differs. Historical 24/10 limits were scenery actors. The review city has 64 pedestrians + 8 vehicles desktop / 20 + 4 mobile. These populations are not snake limits.
- Complete-environment ceilings: 120/80 draws, 150,000/75,000 triangles desktop/mobile; 32 materials. Optimization targets: 60/44 draws, 120k/60k triangles, 24 materials. Whole-scene counts include characters/food/effects and must be reported separately. Desktop CPU <10 ms median and <=16.7 ms p95 are goals, not achieved-result claims.
- Performance specialist takes baselines before edits. Preserve equivalent fixtures/cameras/profiles/stages and all unfavorable results. Major performance gates use three isolated ABBA series, 6s warmup / 12s samples; investigate repeated >10% increases before acceptance. Reserve one benchmark slot; no simultaneous tests, builds, recordings, renders or browser harnesses.
- Run focused checks appropriate to the change; game changes require npm test, npm run build and diff checks, plus relevant lifecycle/profile/comfort/resource tests. Configuration-only changes use the team validator, role smoke checks and preservation/diff audit; no need to rerun long game benchmarks.
- All reports distinguish observed facts, hypotheses and unperformed checks. Browser-width review is not physical-phone testing. Audio mix and production publication require separate verification.

## Specialist reporting

Every delegated task returns **Task, Findings, Changes, Verification, Risks, Recommendation**. Provide file/function references, exact reproduction steps where relevant, actual commands/outcomes and limitations. See `docs/AGENT-TEAM.md` for future-session examples and configuration limitations.
