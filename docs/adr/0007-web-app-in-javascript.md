# 0007 · The web app is a JavaScript PWA, not a Compose web target

- **Status:** accepted · 2027-01-01

## Context
Apple devices need a way in without the App Store: there is no Apple Developer account and no Mac, so the iOS app cannot be installed. A web app opened in Safari and added to the Home Screen covers iPhone, iPad and Mac. The site already has a guest web (`/g/{code}`) that signs in, reads a group and writes the apps' documents, with the ledger ported to JavaScript and checked against fixtures generated from Kotlin ([design](../designs/2026-10-16-web-guests.md)).

Two options were compared:

| | A · Grow the JavaScript web into a PWA | B · Compose Multiplatform web (Kotlin/Wasm) |
|---|---|---|
| Maturity | HTML and the Firebase JS SDK | Compose web is [Beta](https://kotlinlang.org/docs/multiplatform/supported-platforms.html); needs WasmGC (Safari 18.2+) |
| Dependencies | None new | GitLive has Wasm only from 3.0 (the apps use 2.8); DataStore and `SecureStorage` need web replacements |
| Local database | Firestore's own cache | SQLDelight on the web is asynchronous (`generateAsync`), which changes every query the Android app runs |
| iPhone | Native text fields, autofill, VoiceOver, text size, small download | Canvas rendering: text input and accessibility are emulated, and the runtime is a download of several MB |
| Code shared | Money rules ported (one copy, fixture-checked) | Everything |

## Decision
**A.** The web app is plain ES modules served by Firebase Hosting at `/app`, with no build step, reusing `money.js` and `payloads.js` from the guest web. The money rules keep exactly one JavaScript port, shared by both web pages and verified against `firebase/rules-test/fixtures/ledger.json`.

## Consequences
- Screens and strings are written twice (Compose and web). A feature added to the apps does not reach the web by itself.
- The web is online-first: it reads from Firestore's persistent cache when offline and writes only when online. It has no outbox and no conflict resolution ([design](../designs/2027-01-01-web-app.md)).
- The document format now has a second full writer. A Kotlin test decodes the documents the web builds with the apps' DTOs, so a format change on either side fails in CI.

## Rejected alternatives
- **Compose web**: worth revisiting when it is Stable and the apps move to GitLive 3; it would have meant reworking the released Android app's data layer to get a first web version.
- **Kotlin/JS with shared domain modules and an HTML UI**: one copy of the money rules, but a new toolchain, a large bundle and the same data-layer rework for the repositories.
