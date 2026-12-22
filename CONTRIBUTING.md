# Contributing to Mimik

Mimik is for people who cannot use their hands. Every change should keep it usable with only the head and the face. Türkçe katkılar da memnuniyetle karşılanır.

## Ways to help

- **Try it and tell us what happened.** A report from a real user (or a carer, or a therapist) is worth more than code. Use the "Bug report" or "It is hard for me" issue forms.
- **Translations.** UI text lives in `src/i18n/en.ts` and `src/i18n/tr.ts`. A new language needs every key; the tests check that.
- **Code.** Small, focused pull requests are easiest to review.

## Setup

Requirements: Node.js 22+, Rust stable, Windows 10/11 and the Visual Studio C++ build tools.

```bash
npm install
npm run tauri dev
```

## Before you open a pull request

```bash
npm run typecheck
npm test
cd src-tauri && cargo fmt --check && cargo clippy --all-targets -- -D warnings && cargo test
```

CI runs the same checks. If you changed the Rust side or the build, also run `npm run tauri build` and then `npm run verify:bundle`.

## Rules that keep Mimik safe and usable

- **Never commit a face.** No photos, videos or screenshots that show a real face. README screenshots use the mesh-only view (`showVideo: false`).
- **Nothing leaves the computer.** No network calls, analytics or cloud APIs. Camera frames stay in memory.
- **Clicks and keys only while control is on.** `input.rs` refuses them otherwise; keep it that way.
- **Every UI string in TR and EN**, and no em or en dashes in UI copy (a test enforces both).
- **Per-frame drawing goes through `useFrame` and refs**, never React state.
- **Eye tracking:** ideas from WebGazer are welcome, its code is not (GPLv3). See [docs/MIMARI.md](docs/MIMARI.md).

## Commit messages

Short, in English, in the imperative ("fix: ...", "feat: ..."). Explain *why* in the body when it is not obvious.
