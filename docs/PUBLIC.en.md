# Public / Internal Documentation Boundary

[English](PUBLIC.en.md) · [中文](PUBLIC.md)

> Maintainer documentation. Goal: the repository can be public, but the **files shipped
> with npm** and the **public repository documentation** contain only user-facing content;
> internal plans, designs and test records neither enter the release artifacts nor are
> linked from public documentation.

## 1. Layers

| Layer | Location | Shipped with npm | Description |
| --- | --- | --- | --- |
| User documentation | `README.md`, `DESIGN.md`, `CHANGELOG.md`, `docs/DETAIL*.md`, `docs/preview.svg`, `docs/preview.zh.svg`, `docs/diagrams/*.png`, `locale/*.json` | Yes | Describes only delivered / frozen behavior |
| Bilingual docs | `README.zh.md`, `DESIGN.en.md`, `CHANGELOG.en.md`, `RELEASE.en.md`, `docs/PUBLIC.en.md`, `docs/guide/`, `docs/DETAIL.zh.md` | No (repository); the Chinese README/DESIGN/CHANGELOG originals ship with npm | Every public document has an English/Chinese counterpart, with a language switcher under the title |
| Repository guide | `docs/guide/GUIDE.en.md`, `docs/guide/GUIDE.zh.md`, `docs/assets/en/`, `docs/assets/zh/` | No (repository) | Long guides and illustrations; images are referenced by repository-relative paths |
| Marketplace assets | `screenshots.json`, `screenshots.{a,b,c}.json`, `docs/assets/market/` (including `variants/`), `docs/assets/icon-180.png` | No (repository) | The registry nightly task reads the root manifest; the icon is used by the market yml; A/B/C are gallery alternatives |
| Runtime | `index.js`, `client.js`, `cordis.patch.yml`, `icon.svg`, `tools/prune-sidechats.cjs` | Yes | As defined by `files` in `package.json` |
| Marketplace materials | `market/*.yml`, `market/PR-BODY.md` | No (for the marketplace repository) | Aimed at marketplace reviewers, still needs sanitizing |
| Internal plans | `PLAN.md`, `PLAN-2.6.md`, `PRODUCT.zh.md` | No | Evolution, trade-offs, open items |
| Maintainer design | `design/2.6/` | No | Per-slice plans, reviews and test plans |
| Test records | `tests/RESULTS-*.md`, `tests/SCENARIOS-HANDOFF.md` | No | Automated / manual evidence |
| Local archive | `project/` | No | Session archives and compatibility reports, **not committed** |

## 2. Rules

1. Public documentation describes only user-visible behavior; no internal slice numbers, decision numbers, task numbers, session ids or temporary paths.
2. Public documentation does not link to internal documents (`design/2.6/`, `PLAN*.md`, `project/`, `tests/RESULTS-*`).
3. Internal documents may reference public documents; the reverse is not allowed.
4. `files` in `package.json` lists only release layers; when adding a release file, update `docs/PUBLIC.md` and the packaging checks at the same time. Note that npm additionally auto-includes `README.zh.md`, which is not counted in the `files` list.
5. Version numbers, CHANGELOG and marketplace materials are updated together after all release checks pass; a `-dev` tag may be kept temporarily before release and must be removed after the version bump.
6. This file, together with `tools/check-public-docs.cjs`, forms the gate; it must be run in CI or before release.
7. Every public document has an English/Chinese counterpart with a language switcher under the title; changing one side requires updating the other. Internal plans, designs and test records do not need translations.

## 3. Forbidden Terms (Public Layer)

| Category | Examples |
| --- | --- |
| Internal runtime codenames | `Plan A` / `Plan B` / `Plan C` |
| Roles and numbers | `agent-2`, `lead`, `D-01`, `R-18`, `S7`, `m00123` |
| Sessions and paths | `session-<uuid>`, `.tmp/`, `.work/`, `.e2e/`, `project/`, `design/2.6/` |
| Conversation traces | `本会话`, `你让我`, `跑一轮`, `用户实测…` (verification diary) |

## 4. Gate Usage

```bash
node tools/check-public-docs.cjs
npm pack --dry-run
SIDECHAT_ALLOW_DEV=1 node tools/release-check.cjs   # 2.6.0 before release (dev tag)
node tools/release-check.cjs                         # after bumping to 2.6.0
```

`check-public-docs` scans README, DESIGN, CHANGELOG, `docs/`, `locale/` and `market/` (including
the English/Chinese counterparts and guides);
a hit fails the check and prints line numbers. `npm pack --dry-run` confirms that the release
artifact contains the 20 files listed in `files`; npm also auto-includes `README.zh.md`, so the
actual tarball has 21 files. `SIDECHAT_ALLOW_DEV=1` only relaxes the
`-dev` tag matching for DESIGN/CHANGELOG; 2.6.0 has already been version-bumped, so the release
gate should no longer carry that variable.
