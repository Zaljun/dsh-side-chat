# SideChat Release Checklist (@j3s5i3/dsh-side-chat)

[English](RELEASE.en.md) · [中文](RELEASE.md)

Status (2026-12-28): **2.7.2 published**.
`package.json` is `@j3s5i3/dsh-side-chat@2.7.2`; `engines.dsh` stays
`">=0.2.2-rc.2 <0.3.0-0 || ^0.3.0-rc.1 || ^0.4.0-alpha.1"`, which already covers
`0.4.0-rc.1` while keeping compatibility with `0.4.0-alpha.1`, `0.4.0-alpha.2`, `0.3.x`, and `0.2.2`, with the
`localStorage['dsh.side-discussion.v1.children']` schema unchanged.

## 2.7.2 Release Gates (2026-12-28)

| Check | Result |
|---|---|
| `node --check index.js client.js tools/prune-sidechats.cjs` | Passed |
| 8 smoke suites (including new `0.4.0-alpha.2` stop/deleted events, `reserveDeletion`, `QuoteSummary`/fence-safe clipping, `/status`, and `team_task_*` isolation tests) | All green |
| `node tools/release-check.cjs` / `check-public-docs.cjs` | OK (20 files, 2.7.2) / OK (14/14) |
| `npm pack` | `j3s5i3-dsh-side-chat-2.7.2.tgz` (21 files, 2,189,042 B, 2,820,224 B unpacked; shasum `f80bcd13…`) |
| Live DSH `0.4.0-rc.1` GUI `sidechat.e2e` (44 checks, isolated profile linked to the working tree) | **44/44** |
| DSH `0.4.0-rc.1` `sidechat.e2e` after installing the tarball into a clean isolated profile | **44/44** (installed version 2.7.2, `engines.dsh` unchanged) |
| DSH `0.4.0-rc.1` feature probes | model selector 10/10, applied model route 7/7, cold recovery 4/4, read-only/editable 7/7, display audit 11/11 |
| DSH `0.4.0-rc.1` targeted regressions | `/status` + `QuoteSummary`/draft/reload/send + fence/math safe clipping 17/17; running side-chat stop release 9/9 (38ms); boot persistence reclamation 7/7 + 7/7; permanent deletion and `workspace/session-deleted` cleanup 8/8 |
| Record | [tests/RESULTS-2.7.2.md](tests/RESULTS-2.7.2.md) |

The previous 2.7.2 round (2026-12-26) also passed the 44-check GUI suite, the 39 feature-probe
checks and the targeted regressions on DSH `0.4.0-alpha.2`; its evidence remains in `.tmp/dual/0402`
and in the same results record.

Previous candidate (2026-12-24): 2.7.1 passed the 44/44 GUI suite and feature probes on
`0.4.0-alpha.1`, `0.3.0-rc.4`, `0.3.0-rc.2`, and `0.2.2-rc.2`. Evidence: [tests/RESULTS-2.7.1.md](tests/RESULTS-2.7.1.md).

**Published (2026-12-28)**:

- Git: commit `02f0b8b589d1b77581d827cdebc8542c681fc2f1`; annotated tag `v2.7.2`;
  `main` and the tag have been pushed to `origin`.
- npm: `@j3s5i3/dsh-side-chat@2.7.2` is public with `dist-tags.latest = 2.7.2`;
  `gitHead = 02f0b8b…`, `dist.shasum = f80bcd13…`, and
  `dist.integrity = sha512-pDMIu5InK4pp+…LMl1CwjZ3fQHg==`. The tarball fetched again from
  the registry is 21 files / 2,189,042 B with SHA-256
  `19C60D771B06BF79454A1543E6ECAEEECB099343ED4A0B904F5EC9038857B75B`, matching the locally
  tested package; installing it into a temporary directory confirms version 2.7.2 and all entry files.
- GitHub Release: [v2.7.2](https://github.com/Zaljun/dsh-side-chat/releases/tag/v2.7.2) is created
  and set as Latest, with the `j3s5i3-dsh-side-chat-2.7.2.tgz` asset uploaded; the downloaded
  SHA-256 matches the local tarball.
- Marketplace: the existing entry ([#22829](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/22829))
  is merged; its description is generic and has no version field, so no update was needed this round.
- npm publish normalized `bin.dsh-side-chat-prune` to `./tools/prune-sidechats.cjs`; the
  installed registry package has a valid `bin` and the script is present.

## 2.7.1 Release Gates (2026-12-24)

| Check | Result |
|---|---|
| DSH 0.4.0-alpha.1 `sidechat.e2e` (link and tarball) | **44/44** each |
| DSH 0.4.0-alpha.1 feature probes | selector 10/10, applied 7/7, cold 4/4, read-only+editable 7/7, display audit 11/11 |
| DSH 0.3.0-rc.4 / 0.3.0-rc.2 / 0.2.2-rc.2 `sidechat.e2e` | **44/44** each |
| 8 smoke suites | All green (`smoke-client` adds 11 ChatSnapshot assertions) |
| `node tools/release-check.cjs` / `check-public-docs.cjs` | OK (20 files, 2.7.1) / OK (14/14) |
| `npm pack` | `j3s5i3-dsh-side-chat-2.7.1.tgz` (21 files, 2,180,524 B); 44/44 after clean 0.4-profile install |
| Record | [tests/RESULTS-2.7.1.md](tests/RESULTS-2.7.1.md) |

**Publish steps (not executed)**: commit and tag `v2.7.1` → `npm publish --access public` →
GitHub Release → update the market listing description if needed. No npm publish, tag or
Release was created in this round.

Previous status: 2026-12-14, **2.7.0 is released**: npm `@j3s5i3/dsh-side-chat@2.7.0` (`latest`, dual
`engines.dsh`, `dist.integrity` matching the local tarball); GitHub tag `v2.7.0` = `39945ed`;
Release [v2.7.0](https://github.com/Zaljun/dsh-side-chat/releases/tag/v2.7.0) created with
`j3s5i3-dsh-side-chat-2.7.0.tgz` (2,178,579 B); market PR
[#22829](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/22829) submitted. The
previous 2.6.0 shipped on 2026-12-11; its gates all passed: npm `@j3s5i3/dsh-side-chat@2.6.0` (latest); GitHub tag
`v2.6.0` = `7c69e33` (matching the npm `gitHead`), and `main` contains the release commit plus the
release record. The previous version 2.5.2 has been released. All 2.6.0 gates have passed: 7 smoke tests, dual-host GUI e2e 44/44 each, injection
scenarios 11/11 each, manual 24 scenarios with no issues, public documentation gate 14/14,
`npm pack` 21 files (20 in the `files` list + auto-included README.zh; including four diagrams and two detail images).

## 2.7.0 Release Gates (2026-12-13 gates, published 2026-12-14)

Dual-compatibility release: one package serves the DSH **0.2.2 line** (`>=0.2.2-rc.2`, `<0.3.0`) and **0.3.x**;
`engines.dsh` is `">=0.2.2-rc.2 <0.3.0-0 || ^0.3.0-rc.1"`.
(`0.2.3-alpha.x` falls inside `<0.3.0-0` only when the host gate matches with
`includePrerelease`; DSH does, and 0.2.3-alpha.4 was verified locally.)

| Check | Result |
|---|---|
| Version gate | 0.2.2-rc.2, 0.2.2-rc.5 and 0.2.3-alpha.4 start from their cached hosts with an empty stderr; on 0.3.0-rc.1 `plugin_manager` reports `include:side-discussion` as `fiberPhase=active` |
| Smoke (routes / client / save / models / handoff-queue / archive / resources) | All green; the `smoke-storage` CLI child-process case cannot finish under the sandbox |
| `sidechat.e2e` 0.2.2-rc.2 | **44/44** (`.tmp/dual-e2e-rc2/`) |
| `sidechat.e2e` 0.2.2-rc.5 | **44/44** (`.tmp/dual-e2e-rc5b/`) |
| `sidechat.e2e` 0.2.3-alpha.4 | **44/44** (`.tmp/dual-e2e-a4/`) |
| `sidechat.e2e` 0.3.0-rc.1 | **44/44** (`.tmp/dual-e2e-030/`) |
| Feature probes | 0.2.2-rc.5: selector 10/10, applied 7/7, cold 4/4, read-only+editable 7/7, display audit 11/11; 0.2.3-alpha.4 and 0.3.0-rc.1: selector 10/10 each |
| `node tools/check-public-docs.cjs` | PUBLIC DOCS OK (14/14) |
| `node tools/release-check.cjs` | RELEASE CHECK OK (files list 20, 2.7.0) |
| Record | [tests/RESULTS-2.7.0.md](tests/RESULTS-2.7.0.md) |

Behavior difference: on 0.2.x the seed includes the in-progress turn (frozen as `interrupted`); from
0.3 the host cuts the prefix at `turn/end`, so only **completed turns** are inherited. The "save as a
top-level session" path is identical on both.

**Transition plan**: the 2.7.x line (including the 2.7.1 patch) is the last to support 0.2.x. When 2.8.0 (0.3-only) ships:

1. move `latest` to 2.8.0;
2. run `npm dist-tag add @j3s5i3/dsh-side-chat@2.7.0 legacy`;
3. keep "0.2.x stays on 2.7.x" in the README and the market description;
4. 2.8.0 may drop the provider's `prepareContinuable()`, the `modelCatalog` fallback, the 0.2 copy and
   the 0.2 e2e matrix; **keep** `buildSeed`/`openTurnClosers` (save path) and the plugin-created
   child's Agent seam.

**Publish steps** (after the branch is merged into `main`):

1. `git tag -a v2.7.0 -m "Side chat 2.7.0"` and `git push origin main --tags`;
2. `npm publish --access public` (`latest`; `npm publish --dry-run` passed locally with `latest`+public and 21 files);
3. `gh release create v2.7.0 --title "Side chat 2.7.0 — Bridge release" --notes-file market/GITHUB-RELEASE-2.7.0.md`;
4. Market: submit the body in `market/PR-BODY-2.7.0.md` (only the two description lines of
   `data/plugins/Zaljun__dsh-side-chat.yml` change);
5. When 2.8.0 ships, run the transition plan above (`latest` move + `legacy` tag).

**Release assets** (ready):

| Asset | Location | State |
|---|---|---|
| npm tarball | `npm pack` → `j3s5i3-dsh-side-chat-2.7.0.tgz` (21 files; 2,178,579 B, 2,791,367 B unpacked; shasum `13f67d3a…`) | `npm publish --dry-run` passes; a clean-directory install resolves 2.7.0 with the `engines`, entry files, `bin` and repo hashes matching |
| GitHub Release body | [market/GITHUB-RELEASE-2.7.0.md](market/GITHUB-RELEASE-2.7.0.md) (EN + ZH) | Paste at publish time |
| Market PR | [market/PR-BODY-2.7.0.md](market/PR-BODY-2.7.0.md) + [market/Zaljun__dsh-side-chat.yml](market/Zaljun__dsh-side-chat.yml) | Ready to submit (two description lines only) |
| Version metadata | `package.json` (2.7.0 / dual `engines` / `files` list) | Aligned |
| Docs | README / CHANGELOG / DESIGN / RELEASE / `tests/RESULTS-2.7.0.md` | Aligned |
| Image assets | six `screenshots.json` images + `icon.svg` + four diagrams + two preview SVGs | All present |

**Published (2026-12-14)**: npm `2.7.0` (`latest`), tag `v2.7.0`, the GitHub Release (with the
tarball asset) and market PR #22829 are in place; `compat/2.7.0-dsh-0.3` was fast-forwarded into
`main` and pushed.

## Release Parameters

- npm: `@j3s5i3/dsh-side-chat` (the bare name `dsh-side-chat` is taken by another project and cannot be used)
- GitHub: `Zaljun/dsh-side-chat` (public; `main` and `v2.7.2` pushed)
- License: MIT, attribution Zaljun
- Version: **2.7.2** (published; package.json / README / DESIGN / CHANGELOG / RELEASE aligned; npm `latest = 2.7.2`)
- UI title stays "侧边对话 / Side chat"
- Marketplace entry: `data/plugins/Zaljun__dsh-side-chat.yml`, name `Zaljun/dsh-side-chat`, category `session`

## 2.6.0 Release Gates (2026-12-11)

| Check | Result |
|---|---|
| `node --check index.js/client.js/tools/*.cjs` | Passed |
| 7 smoke tests (client / save / routes / handoff-queue / resources / storage / archive) | All green |
| Dual-host `sidechat.e2e` (0.2.2-rc.5 / 0.2.3-alpha.4) | 44/44 each |
| `handoff-injection.e2e` (SC-01 / SC-11 / SC-14) | 11/11 each |
| Manual `SCENARIOS-HANDOFF` 24 scenarios | Executed by the user, no issues |
| `node tools/check-public-docs.cjs` | 14/14, PUBLIC DOCS OK |
| `node tools/release-check.cjs` | RELEASE CHECK OK (20 manifest files, 2.6.0) |
| `npm pack --dry-run` | 21 files (20 + README.zh; including docs/diagrams and preview*.svg), no internal docs/design/tests |
| Tarball re-run on both hosts in isolation (fresh `DSH_HOME`, ports 9765/9766) | `sidechat.e2e` 44/44 each, `handoff-injection` 11/11 each, boundary probes 22/22 each |

**Executed (2026-12-11)**: `feat/2.6.0` was fast-forwarded into `main`; tag `v2.6.0` and `main`
were pushed. Raw checks return 200: `docs/assets/icon-180.png`, the root `screenshots.json`
(scheme A, six images), `docs/assets/market/00-storyboard-zh.png`, `docs/preview.svg`.
`npm publish` completed and was approved: `dist-tags.latest = 2.6.0`, and the published tarball's
`gitHead` is `7c69e33`.

**Marketplace PR**: opened [awesome-dsh-plugin#22427](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/22427) (updates the existing entry description and icon, +3/-2, one file) and is waiting for a maintainer to merge. **GitHub Release**: created [v2.6.0](https://github.com/Zaljun/dsh-side-chat/releases/tag/v2.6.0) with the npm tarball attached.

## Completed (Local)

- [x] 1 Metadata: added `license`/`author`/`repository`/`homepage`/`bugs`/`keywords`/`publishConfig.access` to `package.json`; top-level `engines.dsh: ">=0.2.2-rc.2 <0.3.0-0"`; removed `private`; kept `dsh.bundle`/`dsh.client`/`files`.
- [x] 2 Rename: `cordis.patch.yml:3`, `client.js:19` and `:30`; `KIND`, `STORAGE_KEY`, `HANDOFF_SOURCE_KIND='plugin:dsh-side-discussion'` keep their original values to preserve existing data and handoff ownership.
- [x] LICENSE: MIT, Copyright (c) 2026 Zaljun.
- [x] 3 Documentation: README gains Install/License sections; CHANGELOG gets "Public Release" at the top; the source-machine path in `DESIGN.md:5` is replaced with the repository URL.
- [x] 4 2.3.3 fix: when both the live child and the in-memory mirror are missing, `save` reads the persistent log with `sessionPersistence.open(childId, 'read')` (`readStoredChild` in `index.js`); CHANGELOG/DESIGN/README updated.
- [x] 5 Test baseline (2026-12-07, 2.5.2):
  - `node --check` all green (index.js / client.js / tools/*.cjs);
  - `node tools/smoke-client.cjs` → `SMOKE OK (activation)` (80 items, including draft / inline quote editor / chip atomicity assertions);
  - `node tools/smoke-save.cjs` → `SMOKE OK (save fallback)` (37 items, including the F4 empty-thread case);
  - `node tools/smoke-routes.cjs` → `SMOKE OK (route boundary)` (56 items, including 9 root-guard allowlist items and 14 ownership assertions);
  - `node tools/smoke-handoff-queue.cjs` → `SMOKE OK (handoff queue)` (62 items, 2.5.2 queued handoff / in-flight continue);
  - `node tools/release-check.cjs` → `RELEASE CHECK OK` (15 files, 2.5.2);
  - `npm pack` → 15 files, tarball 94.2 kB / unpacked 311.9 kB; after unpacking, `node --check` and the ESM import pass.
- [x] 6 Profile reinstall: dependencies and bundles switched to `@j3s5i3/dsh-side-chat`; the old `@local` junction has been cleaned up; `POST /side-discussion/api/nope` → 403.
- [x] Local commit `8c80a8c`, tag `v2.3.2`, remote `origin` configured (2.3.2 history).
- [x] Marketplace entry draft: `market/Zaljun__dsh-side-chat.yml`.
- [x] 2.3.4 local commit `9eecfcc` (includes `tests/`, `tools/smoke-routes.cjs`, `tools/release-check.cjs`, and the four items: allowlist / drag / control unification / dark-theme text color).
- [x] 2.3.5 composer draft: `client.js` draft storage/debounce/LRU/quota fallback + attachment memory stash; docs and `tests/RESULTS-2.3.5.md` synced; `node --check`, the three smokes, and release-check all green.
- [x] 2.3.5 local commit `92e1e8e` (docs `4758f5c`, L6 record `9920627`).
- [x] Local tag `v2.3.5` (2026-12-06, tagged after L6 passed; push pending GCM login).
- [x] 2.4.0 selection quote: `client.js` gains a per-session temporary takeover of `inputActions.insertQuote`, turning the selection into a `> ` quote block inserted into the draft; docs and `tests/RESULTS-2.4.0.md` synced;
  `node --check`, the three smokes, and release-check all green.
- [x] 2.4.1 quote card: the `insertQuote` takeover is changed to write a quote card at the top of the input area
  (`MAX_QUOTES=8`, `MAX_QUOTE_CHARS=8000`, in-memory stash, `×` delete), serialized into a `> ` block on send; README/DESIGN/CHANGELOG/PLAN and `tests/RESULTS-2.4.1.md`
  synced; `node --check` 15 files, smoke-client (65 items), smoke-save (29),
  smoke-routes (42), release-check (15 files, 2.4.1) all green.
- [x] 2.5.0 inline quote editor (Plan A): `client.js` switched to contenteditable,
  quote chips inserted at the caret and mixed with the body, segments draft (v2) with migration from the old plain text,
  host-isomorphic serialization; README/DESIGN/CHANGELOG/PLAN and `tests/RESULTS-2.5.0.md`
  synced; `node --check` 15 files, smoke-client (76 items), smoke-save (29),
  smoke-routes (42), release-check (15 files, 2.5.0) all green.
- [x] 2.5.1 chip atomicity fix: `contenteditable="false"` + `quoteChipOf` guards for selection /
  insertion / Backspace; `tests/RESULTS-2.5.1.md`; smoke-client 78 items; the other gates
  same as 2.5.0; local commit `bd83e1c`, tag `v2.5.1` (docs `10e98b7`).
- [x] 2.5.1 F4 fix: saving an empty thread no longer creates an empty top-level session. `hasConversation` counts only
  the child's own messages after `session/end-seed` (inherited parent history does not count), otherwise 409
  `child-empty`; the client shows "No history to save"; smoke-save 37 items. Commit
  `c852ef7`, tag `v2.5.1` re-tagged to that commit; user re-test PASS on 2026-12-07 02:34.
- [x] 2.5.1 B5 fix: registered a title slot for the host `subagentchat` tab, reading the live
  session title from `sessions.list` (falling back to `Side chat`), with the title following after the first question; the host was not modified. e2e
  `tests/e2e/sidechat.e2e.cjs` 9/9 (including the title updating after the first question). Commits `1c466e9` /
  `a8da591`, tag `v2.5.1` finally points to the release commit (including that e2e assertion).
- [x] 2.5.2 G2 fix: the queued inform handoff is changed to use `setImmediate` to escape the host
  `Session.commit()` publish window before appending, and re-checks `agentIsRunning` before the append (if a new
  turn has already started, wait for the next `turn/end`); failures are retried a limited number of times (3 × 60ms), and if it still fails, warn + write
  `stage:'append', ok:false` audit; no more appends after unload. Added
  `tools/smoke-handoff-queue.cjs` (62 items) + mutation check (2/2 detected).
- [x] 2.5.2 G7 fix: the Host records the in-flight continue by `parentSessionId + handoffId`,
  and a second continue during queueing returns 409 `already-active` (log-scan takeover, followup error cleanup,
  10-minute fallback); the client treats `already-active` as "already continued", and the card goes straight to completed.
- [x] 2.5.2 gates: `node --check` all green; smoke-client 80, smoke-save 37,
  smoke-routes 56, smoke-handoff-queue 62, release-check 31 (15 files, 2.5.2).
- [x] 2.5.2 GUI re-test (isolated instance 9604, 2026-12-07 17:39–17:47): G2 PASS (within 30s after the turn ends,
  a handoff card appears in the main session; audit `stage:'append' ok:true`); G7 PASS (replaying the same
  `handoffId` returns 409 `already-active`, once while idle and once while running). Record in
  `tests/RESULTS-2.5.2.md`; evidence `.e2e/G2fix.png`, `.e2e/G7api.png`.
- [x] 2.5.2 J group (upgrade/rollback, isolated instance 9606, 2026-12-07 18:05–18:25): J1 (2.3.2 → 2.5.2)
  PASS, J2 (link ↔ tarball) PASS, J3 (rollback to 2.3.2) PASS; record in
  `tests/RESULTS-2.5.2.md` §4.
- [x] Pre-release hardening (2026-12-08): routes gained session ownership checks — `prompt` / `stop` /
  `set-editable` / `select-model` / `save` / `handoff` accept only side chats created by this plugin whose
  `parentSession` matches, otherwise 403 `not-a-side-chat`; `create` rejects starting from
  another side chat (409 `nested-side-chat`). `smoke-routes` grew to 56 items
  (+14); the fake children in `smoke-save` / `smoke-handoff-queue` now provide header and
  descriptor.
- [x] Local tag `v2.5.2` (tagged on the release commit on 2026-12-07; re-tagged on 2026-12-08 to the hardening commit
  HEAD, no further change needed before pushing).

## Release Results (2026-12-08)

- [x] GitHub push: remote `main` and `v2.5.2` both point to `bac83e5` (verified on 2026-12-08).
- [x] npm publish: `@j3s5i3/dsh-side-chat@2.5.2`, `dist-tags.latest = 2.5.2`,
  public time 2026-12-07T17:33:04Z; the package page has 15 files and `gitHead` is `bac83e5`.
- [x] Release verification: the published tarball is downloadable (sha512 matches the local pack, 15 files);
  `npm i @j3s5i3/dsh-side-chat@2.5.2` succeeded in a clean `.tmp/install-check` directory,
  with `index.js` / `client.js` both present.

**Release process note (npm staged publishing)**: since 2026, npm stages a version first by default;
a successful `npm publish` only means staging is complete, and the package must be approved (with 2FA)
in npmjs.com → **Staged Packages** before it becomes public. Before approval, `npm view` returns 404 and a repeated `npm publish` reports
`E409 Cannot publish over previously staged version`; background/scripted processes cannot perform this step.
After the first publish, the registry leaves a `0.0.0-stage` placeholder version (described as
"Temporary package placeholder for staged publishing"), which is a normal artifact and does not affect installation.

## 2.6.0 Release Result (2026-12-11)

- [x] GitHub push: remote tag `v2.6.0` = release commit `7c69e33` (matching the npm `gitHead`); `main` is pushed with the release record commit.
- [x] Raw checks: icon / `screenshots.json` / marketplace first image / `docs/preview.svg` all return 200.
- [x] npm publish: `@j3s5i3/dsh-side-chat@2.6.0`, `dist-tags.latest = 2.6.0`, `gitHead = 7c69e33`;
  tarball 21 files, `shasum = cf7ce2dab5264247a84925cc03959307a8d2162d` (matches the local pack),
  `unpackedSize = 2779167`; a clean-directory install resolves the version, engines, entry files and
  the `require` exports.
- [x] Marketplace PR: opened as [#22427](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/22427) (2026-12-11), waiting to be merged.
- [x] GitHub Release `v2.6.0`: created with the npm tarball attached.

## Pending (Marketplace PR merge)

- **Marketplace PR**

- **Marketplace PR**: opened as [#22427](https://github.com/awesome-dsh-plugin/awesome-dsh-plugin/pull/22427) (2026-12-11), waiting for a maintainer to merge; they may ask for description or icon changes. Original process note (the repository only qualifies 1 day after 2026-12-02 12:02 +08):
  fork `awesome-dsh-plugin/awesome-dsh-plugin`, put `market/Zaljun__dsh-side-chat.yml`
  at `data/plugins/Zaljun__dsh-side-chat.yml`, and in the registry repository run
  `npm ci && node scripts/generate-readme.mjs` as a self-check, then open a PR with the
  `pr-body.md` template checked off. At most 3 entries per PR; if `held: author`, push to the same branch + one comment explaining.
- Icon (GitHub-hosted 180x180 PNG) and the root `screenshots.json` are in place: scheme A, six Chinese captioned images (1600x1000 / 1600x1160); `description.en` / `description.zh` are kept.

## After Release

- [x] npm verification (2026-12-08): `dist-tags.latest === 2.5.2`, tarball downloadable (15 files),
  clean-directory install succeeded; `@j3s5i3/dsh-side-chat` can now be installed from the DSH plugin page.
- [ ] GitHub Release `v2.5.2` (optionally with the tarball asset).
- [ ] After the marketplace entry is merged, search "Side chat" in the plugin marketplace to confirm the card, version and install button.
- [ ] Maintain the CHANGELOG per semver going forward.

## Risks and Mitigations

- **The npm scope is not yours**: `@j3s5i3` must belong to your npm account or organization; otherwise change the package name (e.g. `@zaljun/dsh-side-chat`) and re-run stages 1–2.
- **Missed renames**: `cordis.patch.yml:3`, the profile dependency, and both ids in client.js are all required, otherwise the plugin does not load or the button does not appear.
- **Marketplace repository PR credentials**: forking and opening a PR require a GitHub login; GCM can already push `Zaljun/dsh-side-chat`,
  but forking `awesome-dsh-plugin/awesome-dsh-plugin` still requires that account's permission (or you open the PR manually).
- **Marketplace repository age**: created on 2026-12-01, more than 1 day old after 2026-12-02 12:02, so the threshold is currently met; the gate re-runs automatically, no need to resubmit.
- **Overstated description / wrong category**: maintainers may ask for changes; the current description matches the code, and the category is `session`.
- **Rollback source**: `SideChat-2.3.2.zip` and the local archive `dist/SideChat-2.3.2/`.
