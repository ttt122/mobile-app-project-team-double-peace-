# CODEX PROMPT — LIFE BANK Demo Reproduction (React Native / Expo)

Copy everything below the line into Codex as the task instruction. Attach or place the full `life-bank-handoff/` folder in the repository so Codex can read it.

---

## 1. Project Purpose

You are implementing **LIFE BANK** (working title) for the team **Dabble Peace** (2 developers).

Concept: "Turn life's effort into assets." A user sets a life goal; the app breaks it down into tiny actions (quests); completing a quest in the real world deposits virtual currency into a fictional bank account. Success is measured by real-world action and goal progress, **not** by time spent in the app. The virtual currency can never be exchanged for real money. There are no gacha mechanics, no random rewards, and no penalties (no asset confiscation, no loss for skipping or resting).

**Your task is a reproduction, not a new design.** A working reference demo (a hosted web app) already exists and its behavior has been measured and documented. Reproduce that demo's experience, numbers, wording, and behavior as a real iOS/Android app in the existing Expo / React Native / TypeScript project. Do not invent new features, do not "improve" the reward amounts, and do not redesign the UI.

## 2. Repository and Environment Investigation (Do This First)

Target repository: `https://github.com/ttt122/mobile-app-project-team-dabble-peace-` — the app lives in `mobile/` (Expo, React Native, TypeScript, Expo Router).

Before writing any code:

1. Inspect the actual repository: the real file layout under `mobile/`, `package.json` (dependencies and versions), existing screens, and existing config files.
2. The handoff documents do **not** contain verified version numbers or a verified file layout for this repository. Where the documents and the actual environment disagree, the actual environment is authoritative for environment facts (versions, existing files, existing tooling).
3. **Never overwrite existing files or settings without having inspected them first.** Prefer additive changes.
4. Verify the app starts with Expo Go before making changes.
5. Create a development branch (e.g. `feature/life-bank-demo`) and work there.

## 3. Source of Truth and Reading Order

Read the handoff documents in this order. If documents conflict, the earlier item wins; if a document conflicts with the measured reference analysis, the analysis wins.

1. `reference/original-demo/ANALYSIS.md` — measured analysis of the reference demo. This is the single source of truth for behavior, numbers, and wording.
2. `docs/01-product-requirements.md` — product requirements (PRD).
3. `docs/02-feature-specifications.md` — feature specifications.
4. `docs/03-screen-specifications.md` — per-screen specifications.
5. `docs/04-design-system.md` and `reference/design-tokens.json` — design system and tokens.
6. `docs/05-user-flows.md` — screen transitions and user flows (Mermaid).
7. `docs/06-system-architecture.md` — architecture for the React Native implementation.
8. `docs/07-data-model.md` — data model (TypeScript types, constraints, sample data).
9. `docs/08-goal-decomposition-engine.md` — template-based goal decomposition (no real AI API).
10. `docs/09-reward-engine.md` — reward rules (fixed-amount tables).
11. `docs/10-wallet-system.md` — ledger-based wallet and idempotency.
12. `docs/11-health-integration.md` — simulated health integration.
13. `docs/12-demo-scope.md` — demo scope (P0–P3) and what is real vs. simulated.
14. `docs/13-implementation-plan.md` — implementation order and phase completion conditions.
15. `docs/14-test-plan.md` — test plan (test IDs T-01…T-32).
16. `docs/15-acceptance-criteria.md` — completion gate and UI checklists.
17. `docs/16-known-issues.md` — known divergences between spec and the reference demo, and how to treat each during reproduction.
18. `samples/*.json` — machine-readable sample data (goals, quests, reward rules, wallet transactions, health activities).
19. `AGENTS.md` — standing rules for this repository. Follow them at all times.

## 4. What to Implement

Reproduce the reference demo: 6 tab screens plus 2 overlays.

- **Passbook (home)**: gradient passbook card with large balance, today's completions, total earned; overlapping white sheet with 3 stat boxes (today's income / total earned / today's completions); energy-mode selector; Next Action (single item); today's quests preview (first 3) with "+ Add task"; per-goal account cards with progress.
- **Quests**: quest rows (thumbnail, minutes/skill/kind, title, goal name, +reward) with Start / Open timer / Complete / 2-minute buttons; per-row skip ("skip today, no penalty"); custom quest form (name, minutes, reward, goal); simulated healthcare section; unlimited "+ Add task" (there is **no daily cap**).
- **Bank account**: category donut chart with total assets in the center; 2×2 aggregates (today / week / month / year); total earned, store spending, best single day; asset history bars (last 14 days, cumulative); earnings by category and by goal; transaction history (newest first).
- **Skills**: goal selector; vertical linear skill tree with status badges; the 10-level breakdown cards; ability note display.
- **Store**: 8 virtual items, balance pill, purchase with insufficient-balance error, owned ×N display, owned items list. No gacha, no randomness.
- **Settings**: profile form (name, ability note, daily available minutes); new goal form (title, category, optional deadline); sample data loader (only when there are 0 goals); goal management (mark done / archive / restore / delete with 2-step confirmation); full reset with 2-step confirmation.
- **Focus timer (modal)**: starts immediately on open, MM:SS countdown, progress bar, pause/resume, "Complete and receive reward" disabled until the timer finishes. Closing discards progress.
- **Deposit toast**: shown once per deposit, auto-dismisses.

Core loop that must work end to end: create goal → template decomposition → today's quests generated → start quest → complete quest → reward deposited to the ledger → history recorded → goal progress updated → data survives app restart.

## 5. What NOT to Implement

- No real AI/LLM API calls. Decomposition is a deterministic, category-based template system (see doc 08).
- No real HealthKit / Health Connect integration. Health is simulated by manual input only, and the UI must keep stating that it is simulated data, not connected to a real health app.
- No user authentication, no server sync, no external database. Local on-device storage only.
- No friend/social features, no push notifications, no store submission, no production deployment.
- No gacha, no random rewards, no penalties, no streak-loss mechanics, no asset confiscation.
- No farming-prevention redesign (no reward decay, no caps) — the reference demo does not have these for custom quests; if you think they are needed, propose them in your report instead of implementing them.
- Do not change reward amounts, do not convert the fixed reward tables into formulas, and do not "balance" the numbers.

## 6. Recommended File Structure

Adapt to the existing repository layout if it differs; report any deviation and why.

```text
mobile/
├── app/                  # Expo Router screens (passbook, quests, bank, skills, store, more)
├── components/           # shared UI (PassbookCard, QuestRow, ProgressBar, FocusTimerModal, DepositToast, DonutChart, AssetBars)
├── services/             # UI-independent business logic (goal, decomposition, quest, reward, wallet, health, seed)
├── data/                 # local DB schema + repositories (UI/data-access separation for future migration)
├── constants/            # plans (templates + reward tables), store items, energy modes
├── theme/                # design tokens (must match reference/design-tokens.json)
├── utils/                # date helpers
└── __tests__/            # unit + integration tests
```

## 7. UI Reproduction Standards

- `reference/design-tokens.json` is authoritative for colors, font sizes, radii, and animation values (measured from the reference demo: e.g. gold `#9a8a56`, gold-soft `#efead6`, olive gradient `#d9cea4 → #a99b6b → #857748`, background `#efeee8`, surface `#ffffff`, base radius `20px`, white-sheet top radius `24px`, balance displayed large at ~42px equivalent).
- Single-column smartphone layout. Bottom navigation is a floating pill-shaped bar with 6 tabs; only the active tab is highlighted.
- Use the acceptance checklists in `docs/15-acceptance-criteria.md` (screens, tokens, wording, button behavior, numeric consistency) as the definition of "matches the reference demo".
- Keep all user-facing wording identical to the reference demo (Japanese UI strings as documented), including the simulated-health disclaimer and the insufficient-balance error format: "残高不足です（あと ¥X 必要です）".

## 8. Data Structures

Follow `docs/07-data-model.md`. The essential model (from the reference demo):

- `profile` (single row: name, ability_note, daily_minutes)
- `goals` (title, category, deadline, status: active|done|archived, breakdown as JSON: levels[10] + skills[5, linear chain] + abilityNote + generatedBy)
- `quests` (goal_id nullable, title, detail, skill, minutes, reward, kind: normal|micro|start2|health|rest, energy, target_km nullable, status: todo|active|done|skipped, quest_date)
- `transactions` (the ledger: ref_key UNIQUE, type: deposit|purchase, amount signed, label, category)
- `purchases` (item_key, name, price)
- `health_sim` (single row: steps, run_km, sleep_hours, sim_date)

**Ledger rule (non-negotiable):** the balance is never a stored column that gets incremented. Balance = sum of `transactions.amount`; total earned = sum of positive amounts; total spent = sum of absolute negative amounts. Every deposit/purchase goes through the ledger.

**Idempotency rule (non-negotiable):** `ref_key` is unique. Quest completion uses `quest:{questId}:complete`; purchases use `purchase:{purchaseId}`. Completing an already-completed quest must return "already completed" with no new ledger entry and no error screen — including after an app restart in between.

## 9. Reward Rules

- Rewards are a **fixed-amount table per category** (6 categories). The full table is in `samples/reward-rules.json` and doc 09. Copy the amounts exactly, including outliers (e.g. a 60-minute mock exam = ¥3,000). Do not smooth or normalize them.
- Only three exceptions use formulas/inputs:
  - Health quests: `reward = Math.round(targetKm × 500)` (¥500 per km); `minutes = max(5, Math.round(targetKm × 10))`; targetKm input range 0.1–50.
  - 2-minute start quests: fixed ¥30, minutes = 2, kind = `start2`, title = `2分スタート:{original title}`.
  - Custom quests: user input, validated to minutes 1–480 and reward 10–100,000.
- Quest generation: at most 4 quests per goal per batch; budget = `max(10, dailyMinutes)` minutes; templates rotate by a day/offset shift and are packed greedily within budget; a micro quest is inserted at the front if none is present. "Add task" (force) always appends another rotated batch — no daily limit.
- Goal progress: computed over **all dates** (not reset daily): % = done/total quests for the goal; earned = sum of rewards of done quests.
- Energy modes: low / normal / high / focus (focus behaves exactly as high) / rest (rest generates exactly 2 fixed quests, ¥50 and ¥30, regardless of category). Switching modes must never delete today's existing quests.

## 10. Implementation Order

Follow `docs/13-implementation-plan.md`:

- Phase 0: investigate the existing environment; report conflicts (see §13 below).
- Phase 1: design tokens + local data layer (schema, repositories, ledger foundation).
- Phase 2: the core loop (goal → decomposition → quests → complete → deposit → history → progress).
- Phase 3: focus timer, 2-minute start, energy modes.
- Phase 4: bank aggregates, skills, store.
- Phase 5: simulated health.
- Phase 6: polish (sample data, reset, empty/error states), full test pass, acceptance gate.

Do not start a later phase's features before the earlier phase's completion conditions pass, except for trivial scaffolding.

## 11. Test Requirements

Implement and run the tests in `docs/14-test-plan.md`, and report results by test ID (T-01…T-32). Automated tests are mandatory for: the reward table (all categories, exact amounts), the health/start2 formulas, ledger idempotency (no double deposit, including across restart), balance/history consistency, progress calculation, and quest generation (budget, max 4 per batch, rotation, force-add). The core loop must also pass as an integration test. Manual checks cover navigation, layout on iOS and Android, and visual states.

Non-negotiable test cases:

- Completing the same quest twice deposits exactly once (T-16).
- Balance always equals the sum of ledger entries (T-17); sample check: ¥10 + ¥50 + ¥200 + ¥500 = ¥760 (see `samples/wallet-transactions.json`).
- Data survives a full app restart (T-29).
- Simulated health: runKm reaching targetKm completes the health quest and deposits ¥500 per km; below target does nothing; re-submitting does not deposit twice; steps and sleep never affect judgment (T-23…T-25).
- Invalid inputs are rejected with errors and never saved (T-26).
- TypeScript type check passes with zero errors (T-31).

## 12. Acceptance Criteria

The demo is complete only when the final gate in `docs/15-acceptance-criteria.md` passes: the 10-step core loop works end to end, double-deposit prevention holds, and the screen/token/wording/behavior/numeric checklists have no failures. Report each checklist section as pass/fail with evidence.

## 13. When Documents Conflict with the Existing Environment

1. Identify the conflict concretely (file, document section, actual environment state).
2. For environment facts (versions, existing files, tooling), the actual environment wins — adapt the implementation, do not force the documents onto it.
3. For product invariants (ledger method, ref_key idempotency, fixed reward amounts, simulated-feature disclaimers, no penalties), the documents win — if the existing environment cannot support them, stop and report instead of silently changing the product behavior.
4. Choose the safer option (avoid overwriting or deleting existing work; prefer additive changes).
5. Record every conflict and the decision you took in your completion report. Never silently resolve a conflict by guessing.

## 14. Security and Privacy Requirements

- Do not collect, store, or transmit any real personal information or real health data. All health data in this demo is manually entered simulation data.
- Do not embed API keys, tokens, or secrets in code or in committed files. This demo needs no API keys at all.
- Do not present the virtual currency as real money or as exchangeable; do not imply any connection to a real financial institution.
- Keep the simulated-health disclaimer visible wherever simulated health data is used.

## 15. Cost Limits

- Do not use any paid API or paid service (including AI APIs). Do not sign up for anything.
- Prefer libraries already present in the repository. For any new library, report: reason, alternatives considered, Expo Go compatibility, and cost (must be free). Avoid unnecessary libraries and over-engineered infrastructure.

## 16. Git Rules

- Work on a development branch (e.g. `feature/life-bank-demo`). Do not commit directly to `main`.
- Do not push automatically and do not merge into `main`. Pushing happens only when a developer explicitly asks.
- Keep commits scoped and descriptive so the 2-person team can review them.

## 17. Completion Report Format

When you finish (or stop), report:

1. Files changed/created, with a one-line summary each.
2. Features implemented, and features intentionally not implemented (with reasons).
3. Test results mapped to test IDs from `docs/14-test-plan.md` (pass/fail per ID), plus the acceptance-gate verdict from `docs/15-acceptance-criteria.md`.
4. Every conflict found between the documents and the existing environment, and the decision taken.
5. Open questions and anything that needs a developer decision — do not guess on product-defining matters (reward amounts, ledger method, simulated-feature labeling, no-penalty rules); implement the documented behavior and flag the question instead.

---

End of prompt.
