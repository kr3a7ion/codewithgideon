# Code with Gideon — Launch readiness PRD

Status: draft for approval · Owner: Gideon · Covers: website (`codewithgideon`) and Android app (`Codewithgideonmobile`)

## Problem statement

Code with Gideon is about to take its first paying students on the website and the Android app. A student who pays must reach their classes, recordings and Gideon without help. A student who hasn't paid must not reach paid material. The 10 December audit found one rule that leaks class updates to unpaid sign-ups and three smaller risks. Until these are closed and the main flows are checked end to end, every launch-day problem lands on Gideon by WhatsApp.

## Goals

1. Every student who pays gets access in under 2 minutes, with no manual step by Gideon.
2. Nobody who hasn't paid can read paid material: class sessions, join links, recordings, class updates or resources.
3. A paid student can join a live class, watch a recording and message Gideon on both the website and the app.
4. The Android build that goes to students is signed with the release key and can be updated in place.

## Non-goals

- **iOS release.** Android and web first; iOS needs its own store setup.
- **Upgrading to the newest Flutter (Gradle 9.3.1, Android Gradle Plugin 9.1.1).** The pinned Flutter 3.38.7 build is fine; upgrade after launch.
- **New features** (quizzes, moments list, payment history screen). Launch with what exists.
- **Full DRM for recordings.** The goal is closing the everyday ways out (YouTube links, share, screenshots on Android), not making copying impossible.
- **Self-serve account deletion.** For launch, deletion goes through a WhatsApp request; see Open question 1.

## User stories

**Prospective student (unpaid)**
- As a new visitor, I want to sign up, pick a course and pay weekly, so that I can start classes the same day.
- As someone who signed up but hasn't paid, I want a clear "complete your payment" path, so that I know what I'm missing. I see no class content.

**Paid student**
- As a paid student, I want my weeks unlocked right after paying, even if I close the page, so that I don't have to message Gideon.
- As a paid student, I want to join today's class and watch past recordings in the app and on the web, so that I can learn on any device.
- As a paid student, I want to message Gideon and get a single notification when he replies, so that I don't miss or repeat answers.
- As a paid student sharing a phone, I want my own unread markers, so that another student's reading doesn't hide my updates.

**Gideon (admin)**
- As Gideon, I want messages in my inbox to show the real student's name and email, so that I reply to the right person.
- As Gideon, I want my inbox protected from floods, so that one account can't bury real questions.

## Requirements

### P0 — must ship

**R1. Class updates only for paid students in that class group** (audit 1)
- Given a signed-in student with status Pending, when they read `cohorts/{id}/messages` for any group, including one written into their own record, then the read is refused.
- Given a paid student, when they read their own group's updates, then it works; another group's updates are refused.
- A Firestore rules test covers both cases and runs in CI.
- The app shows "no updates" (not an error screen) when a read is refused. The website does the same.

**R2. Gideon chat uses the login identity, with a send limit** (audit 2)
- Given a signed-in account, when it sends a message with a different `email` in the request, then the stored message uses the login token's email.
- Given one account sends more than 30 messages in 10 minutes, then the next one is refused with "Too many requests. Please wait a bit and try again." and nothing is stored.
- A functions test covers the limit.

**R3. Release builds can't use the debug key** (audit 3)
- Given `android/key.properties` is missing, when `flutter build apk --release` runs, then the build fails with a message naming the missing file.
- Given `key.properties` is present, then the release APK is signed with the release key (checked with `apksigner verify --print-certs`).
- Debug builds and CI (which builds debug) are unaffected.

**R4. Read markers per student in the app** (audit 4)
- Given student A has read an update on a phone, when student B signs in on the same phone, then B still sees that update as unread.
- Existing read markers for the student already signed in carry over once; they aren't lost on upgrade.

**R5. Payment gives access without help** (existing behaviour, verified for launch)
- Given a student pays N weeks on the website or the app, when Paystack confirms, then within 2 minutes their status is Complete, weeks = N and the first N weeks' sessions are readable.
- Given the browser or app closes right after paying, then the webhook still grants access.
- Given the same payment is confirmed twice (verify and webhook), then weeks are added once.
- Checked with one real ₦ payment per platform, plus the existing `payments.test.mjs`.

**R6. Locked recordings** (shipped in #19 and #32, verified for launch)
- On the website, clicking anywhere on a playing YouTube recording never opens YouTube, and right-click shows no menu.
- In the app, full screen turns the recording sideways and it stays there until the student exits. YouTube resources open in the same locked player.
- Android screenshots and screen recording of a recording are blocked.

**R7. Up-to-date privacy policy**
- The privacy policy in the app and on the website shows a "Last updated" date in 2026 and matches what the product collects (Google sign-in, Paystack, chat screenshots, watch progress).

### P1 — fast follow

- **P1-a. "Flutter any" CI green.** Upgrade to Gradle 9.3.1 and Android Gradle Plugin 9.1.1 on a branch; the pinned 3.38.7 job stays green.
- **P1-b. Self-serve deletion request.** An in-app and web form that files a deletion request for Gideon, if Google Play asks for one at review.
- **P1-c. Crash reporting in the app** (Firebase Crashlytics), so failures reach Gideon before students do.

### P2 — later

- iOS build and App Store listing.
- In-app update notice when a newer APK or Play version exists.
- Moments list and payment history, as designed in Figma.

## Success metrics

Leading (first 2 weeks):
- 100% of successful Paystack payments reach status Complete without an admin step. Measured from `users/*/payments` (status success) against Paystack.
- 0 payments stuck in `needs_review` for more than 24 hours.
- 0 reports of an unpaid student seeing class content.

Lagging (first month):
- At least 90% of paid students open a recording or join a class in their first paid week.
- Fewer than 2 WhatsApp messages per week about "I paid but can't see my class".

## Open questions

1. **Does Google Play accept a WhatsApp request as the account-deletion route?** (Gideon, at Play review) Not blocking for a direct APK launch; blocking for a Play listing.
2. **Should unpaid sign-ups see a "class starts soon" teaser in updates?** (Gideon) Not blocking. R1 says no for now.
3. **Who holds the release keystore and its backup?** (Gideon) Blocking for R3: lose it, and students can't update.

## Timeline

- **This weekend:** R1–R4 in two PRs (website rules plus function; app). Then R5–R7 checks on real devices, and the privacy text update (R7).
- **After launch:** P1 items in order: a, c, then b if Play asks.
