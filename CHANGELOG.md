# Changelog

What changes for Owlsplit users in each version. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and versions follow [Semantic Versioning](https://semver.org/). Pre-releases (`X.Y.Z-beta.N`) are only listed in [GitHub Releases](https://github.com/Sebas1705/Owlsplit/releases); each stable version here sums them up. Numbers in brackets are pull requests.

## [Unreleased]

### Added

- A web app at `owlsplit.web.app/app` for iPhone, iPad and Mac: sign in with Google and see the same groups as on Android, create and join groups, members, expenses with every split type, balances, payments, activity and your own spending, in Spanish and English, light and dark. It can be added to the Home Screen and opens without network with the last data seen. The download page offers it on Apple devices (#127).

### Changed

- The web app now looks like the Android one: the same font, icons, colours and screens (home with your total balance and quick actions, group header and tabs, the expense editor), plus search and filters in a group's expenses and a two-column layout on iPad and Mac.

### Fixed

- The web app now uses the whole screen on iPad, Mac and big monitors: your groups stay beside the open one, expenses, balances and settle up are on screen together, and home, activity, stats and forms use several columns. It also adjusts to the screen: text and margins grow on bigger screens, columns open where their content fits, a phone on its side and a short window get compact bars, and large text no longer pushes content off the screen. Turning the device or resizing keeps what you were typing.
- A group member could no longer break the balances of the group web page and the apps by saving an expense whose payers or shares were not whole numbers (a fraction, a negative, a text). The server now refuses them, and the guest page leaves such an entry out instead of failing.

## [1.1.2] - 2026-11-04

### Fixed

- Merging two people no longer stays pending when they have payments: the server refused moving a payment to the person kept, and the payment between the two could not be rewritten. The rules now let the admin move payments while merging, and a payment between the two is simply deleted (#108).

## [1.1.1] - 2026-11-04

### Added

- "Sync now" in the profile: uploads whatever is waiting right away (ignoring the retry delays) and says how many changes are still pending or whether you are offline (#107).
- "Report a problem" in the profile: sends what you write, the app version and device, how many changes are waiting and the last errors the app logged. Only when you tap Send (#107).

### Fixed

- Merging two people no longer leaves changes pending forever: the server refused the merged person taking the accounts that had left the other one, and nothing queued after it uploaded. The rules now let the admin do it, and a merge leaves each person's pay methods and Google link alone (#106).

## [1.1.0] - 2026-11-03

### Added

- Every group now has an admin: its creator, who can hand the role over. The admin is the only one who adds, edits, deactivates and deletes people, edits the group, and records payments in which they are not involved. They also choose what each member may do (add expenses, edit and delete expenses, record payments); everyone else can still rename themselves, leave, and see everything. The web for guests follows the same roles. Groups from before this change are run by their creator, or can be taken over by any member if the creator already left (#105).
- The admin can merge two people of a group that are really the same one: their expenses and payments move to the person kept (the one with an account), the shares and balances stay as they were, and the other disappears from the group (#105).

### Fixed

- Merging two people no longer stays stuck as pending changes: the server refused the merged person taking the accounts that had left the other one, so nothing after it uploaded. The rules now allow it for the admin, and merging leaves each person's pay methods and Google link alone (#106).
- One expense with a currency the app does not know, a rate out of range or an amount too large to convert no longer breaks the balances of the whole group: it is left out and reported like any other inconsistent entry, and the web for guests does the same instead of counting it (#98).
- Joining a group no longer hides the people without an account in the picker when they arrive a moment after the group: the list now waits for the whole group and keeps up with it while it is open, so those a former account left behind can be taken with one tap (#104).
- An expense edited again offline right after an upload timed out is no longer reported as a conflict that brings back the earlier version, and a group edited offline and then left no longer stays stuck waiting to sync (#99).

## [1.0.2] - 2026-11-01

### Added

- "Where does this come from?" is now on the web for guests too: a sheet on Balances and Settle up that shows how each balance adds up and why settling needs so few payments, as in the app (#96).

### Fixed

- Editing an expense now really removes the people you take out of it. Changing who paid kept the old payer as well, so the amounts stopped adding up and other devices and the web left the expense out of the balances; someone removed from a split stayed charged. Expenses already affected are fixed the next time they are edited (#97).

## [1.0.1] - 2026-10-30

Withdrawn and replaced by 1.0.2, which includes everything in it.

### Fixed

- New users no longer see "Something went wrong" on the first screen: finishing the anonymous sign-in was reported as an error (#95).

## [1.0.0] - 2026-10-30

The first stable version, after fifteen pre-releases (`1.0.0-beta.1` to `1.0.0-beta.15`, 8–16 October 2026) tested through Firebase App Distribution and Google Play closed testing. Android and iOS, in Spanish and English.

### Groups & expenses

- Groups with members, expenses and balances (#15).
- Expenses in several currencies, with several payers, a date, and manual payments (#16).
- Recurring expenses (#32).
- New expenses follow the group's member weights (#65).
- Type an expense as a sentence to fill in the form (#68).
- History, activity, filters and conflicts (#17); people who left are no longer shown as "Someone" in the history (#27).
- Invite with a code, a link or a QR code, join a group and claim a member (#18, #19), with Android App Links (#19).
- Leave a group and go back into it with your member (#43, #66).
- A Stats tab with your spending across groups and a summary card in each group (#59), with charts: a category donut, monthly columns and bars by group and person (#60).
- Home-screen balance widget and an add-expense shortcut (#64).

### Sync & offline

- A change is uploaded once even when the sync loop restarts mid-upload; before, some history entries were sent twice and rejected by the server (#91).
- Local-first: everything is saved on the phone (#9) and synced through Firestore (#12, #13).
- A write that times out but reaches the server is no longer reported as a conflict (#47).
- The UI updates after linking or unlinking an account, with nothing left to sync (#52).
- Fewer Firestore reads (#57).

### Settle up

- "Where does this come from?": a sheet on Balances and Settle up that shows how each balance adds up (paid, share, payments sent and received) and why settling needs so few payments (#90).
- Settle up in one tap with Bizum, PayPal or Revolut (#29).
- Pay by IBAN with a SEPA QR to scan from the banking app (#63).
- Open your bank for Bizum after copying the phone number (#79).
- Remind someone who owes you, from Settle up (#56).
- When you come back from the payment app, Owlsplit asks whether you paid (#67).

### Export & import

- Group summary and export to CSV and PDF (#30).
- Import a group from Splitwise (#31).

### Web for guests

- Open the group in the browser from the invite link, without installing the app (#70).
- Edit and delete expenses, and undo recorded payments, from the web (#72).
- Expenses in other currencies at the ECB rate, keeping what was typed (#73).
- Save the guest with Google so the account goes on in the app (#74).
- Protected by Firebase App Check with reCAPTCHA Enterprise (#76, #77).
- Download page at [owlsplit.web.app](https://owlsplit.web.app) with the APK of the latest version (#33, #34, #36).

### Accounts

- Start without signing up, and link a Google account (#14, #25).
- Onboarding again after deleting the account (#25).
- Linking a Google account that already exists signs into it and brings its groups (#48).
- One Google account at a time, with Unlink, and claim any member that has no account (#49).
- When linking Google, the cloud profile wins (#50); relinking takes a single Google sign-in and keeps the cloud profile (#61).
- Android backups and phone-to-phone transfers no longer copy the session, encrypted settings or local database, which another phone cannot decrypt or would restore stale; sign in with Google to get your groups back. The error screen's Retry button is translated.

### Also in 1.0.0

- Spanish and English, with a language setting, and an accessibility pass (#21).
- iOS app with share sheet, QR scanner, reduced motion and links (#23).
- Update notice on Home (#44, #53) and Google Play in-app updates for Play installs (#55).
- Crash reports with Crashlytics (#22).
- New design system, brand and app icon (#10, #26, #37, #38).
- Open source under the MIT licence (#35).

### Since 1.0.0-beta.15

- No user-facing changes: dependency updates (#39, #40, #41), code coverage in CI (#81) and project docs (#87, #88).

[Unreleased]: https://github.com/Sebas1705/Owlsplit/compare/v1.0.2...HEAD
[1.0.2]: https://github.com/Sebas1705/Owlsplit/compare/v1.0.1...v1.0.2
[1.0.1]: https://github.com/Sebas1705/Owlsplit/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/Sebas1705/Owlsplit/compare/v1.0.0-beta.15...v1.0.0
