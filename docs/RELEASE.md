# Distribution

Everything is distributed through **Firebase App Distribution** (project `owlsplit`, group `testers`), always the same app: `es.sebas1705.owlsplit`, signed with the release key. There are two moments:

| When | What testers get | Workflow |
|---|---|---|
| Every merge to `main` that changes the app | Build `main-<n>` | `.github/workflows/distribute.yml` |
| A `vX.Y.Z` tag | Version `X.Y.Z`, plus a GitHub Release with APK, AAB, SHA-256 and notes | `.github/workflows/release.yml` |

`versionCode` is the number of commits on `main`: it always grows, so each build installs over the previous one, whether it comes from `main` or from a tag.

Testers get an App Distribution email with the download link (the first time they accept the invitation and install the APK from the browser or with the *Firebase App Tester* app). Adding testers: `node scripts/setup-ci-access.mjs correo@…` (it also rotates the CI key) or the App Distribution console.

Debug builds (`es.sebas1705.owlsplit.debug`, `./gradlew :composeApp:installDebug`) are for local development only: they install alongside the testers' build and use the same project.

## Publishing a version

```bash
git tag v1.0.0 && git push origin v1.0.0
```

It can also be triggered manually from Actions with the version (`X.Y.Z-beta.1` creates a prerelease). The AAB goes to Google Play's `PLAY_TRACK` channel (see [the Play Console guide](play/PLAY-CONSOLE-GUIDE.md)).

**Release notes** are written once: GitHub generates them from the merged PRs, and `scripts/release-notes.mjs` turns the user-facing ones (`feat`/`fix`/`perf` titles, prefix removed; `docs`/`ci`/`chore`/… left out) into the short en-US and es-ES notes that App Distribution and Google Play show (500 characters each). So **PR titles are the changelog**: write them for users. When a version needs hand-written notes instead (1.0.0 does), put them in `fastlane/release-notes/<version>/{en-US,es-ES}.txt`: the script uses them as they are, and CI (`node scripts/release-notes.mjs --check`) keeps them, and the store listing, within Play's limits. What users get in each stable version is in [CHANGELOG.md](../CHANGELOG.md).

The first stable version has its own checklist, from the tag to the production rollout and rollback: [RELEASE-1.0.0.md](RELEASE-1.0.0.md).

When the Release finishes, `deploy-firebase.yml` redeploys Hosting with that version's APK. That way **[owlsplit.web.app](https://owlsplit.web.app)** always offers the latest download, betas included:

- `owlsplit.web.app/apk` redirects to the APK of the latest GitHub Release (the repo is public, so it downloads without an account);
- `/download/latest.json` gives the version, link, size, SHA-256 and date.

The APK is not uploaded to Hosting because the Spark plan forbids executables.

All secrets come from Doppler `owlsplit/prd`; GitHub only stores `DOPPLER_TOKEN`, a read-only token.

## Where CI builds run (PC runner)

The Android build of `ci.yml` and the whole of `distribute.yml` (builds of `main`) run on the owner's PC when it is free, and on GitHub-hosted runners otherwise. Each workflow starts with a `pick-runner` job (on `ubuntu-latest`) that reads the repository variable `PC_RUNNER_HEARTBEAT`, an epoch timestamp that a watcher on the PC refreshes every minute only while the PC is idle ([Sebas1705/ci-runner](https://github.com/Sebas1705/ci-runner)). When it is under 180 seconds old the job runs on `["self-hosted","pc"]`; when it is missing or stale (PC off, busy or short of resources) the job falls back to `ubuntu-latest` by itself, with no manual step.

On the PC the `setup-gradle` cache is disabled, in `ci.yml` and in `.github/actions/build-release`. The PC keeps its Gradle home between jobs, so the
cache is never restored there, yet saving it deletes the downloaded jars from that home, and Maven Central answers the
repeated downloads with HTTP 429. Any new `setup-gradle` step that can run on the PC needs the same setting.

- **Only `push` and `workflow_dispatch` can use the PC.** Pull requests and every other event always stay on GitHub-hosted runners, because the PC must never run untrusted code from forks.
- Steps that only make sense on a GitHub-hosted image are guarded with `runner.environment`; the PC runner is a minimal Linux image (JDK 21 and the Android command-line tools), so Node comes from `actions/setup-node`.
- `release.yml` (tags) and the Play workflows stay on `ubuntu-latest`: they publish, and they rely on tools (`gh`, Ruby with native gems for fastlane) that the PC image is not known to have.
- Jobs that need macOS (iOS) or are short (Firestore rules and brand checks) also stay on GitHub-hosted runners.

## Setup (done on 2026-10-08)

- Project `owlsplit`: Firestore `eur3`, Android (release and debug) and iOS apps, rules, indexes and Hosting.
- Firebase configuration in Doppler (`scripts/setup-firebase-env.sh`).
- Release key `D:\AndroidKeys\owlsplit-release.jks` in Doppler (`scripts/setup-release-keystore.sh`); SHA-1 `D9:45:BC:07:…:08:C3`, SHA-256 `99:0B:AD:25:…:18:C3`, registered in the release app and in `assetlinks.json`. **Keep a copy of the `.jks` off the PC**: it cannot be replaced.
- Service account `owlsplit-ci@owlsplit`, its key in Doppler, `DOPPLER_TOKEN` in GitHub and the `testers` group (`scripts/setup-ci-access.mjs`).
- Authentication enabled (Anonymous and Google) since 2026-10-08; `google-services.json` includes the Google web client.
