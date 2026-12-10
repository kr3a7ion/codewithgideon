# Launch readiness (R1–R4) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close the four launch risks from the audit: R1 (class updates leak), R2 (chat identity and send limit), R3 (debug-signed release builds) and R4 (shared read markers).

**Architecture:** R1 is a one-condition change to Firestore rules, plus an emulator test. R2 adds a small pure helper in Cloud Functions that picks the sender's email, and reuses the existing `enforceRateLimit`. R3 changes the Android Gradle signing block. R4 makes the app's on-phone read markers per student, using a pure key helper and a one-time move of the old markers. There are two PRs: website (Tasks 1–2) and app (Tasks 3–4).

**Tech Stack:** Firestore rules + `@firebase/rules-unit-testing` (node:test), Firebase Functions v2 (TypeScript, node:test on `lib/`), Flutter 3.38.7 / Dart, `shared_preferences`, Gradle Kotlin DSL.

**Spec:** `docs/PRD.md` (R1–R4)

## Global Constraints

- Commit as `Gideon <45745886+kr3a7ion@users.noreply.github.com>`. No mention of Claude or AI in commits or PR text.
- Website CI (`npm test` in `functions/`, the rules tests in the emulator, `npm run build`) must stay green.
- App CI: the "Flutter 3.38.7" job must stay green (analyze with fatal infos, tests, debug APK). "Flutter any" is known red (Gradle 9.3.1 / AGP 9.1.1) and out of scope.
- Rate-limit copy, verbatim from the spec: "Too many requests. Please wait a bit and try again." (already the text in `enforceRateLimit`).
- Send limit: 30 messages per 10 minutes per account.

## Review Focus

1. **Paid student whose record has `cohortId` but no `cohortKey`.** They must still read their own updates (`ownsCohort` matches either). Test in Task 1.
2. **Admin reading any group's updates.** Must keep working after the R1 change. Test in Task 1.
3. **Login token without an email (phone or anonymous sign-in).** Fall back to the email in the request rather than fail. Test in Task 2.
4. **App upgraded with existing read markers and one student signed in.** Their markers carry over. A second student signing in later sees none of them. Test in Task 4.
5. **No signed-in student (uid null) when markers are read.** Use the unscoped key and don't crash. Test in Task 4.

---

## PR A — website (`kr3a7ion/codewithgideon`, branch `fix/launch-r1-r2`)

### Task 1: Class updates only for paid students (R1)

**Files:**
- Modify: `firestore.rules` (the `match /messages/{messageId}` rule under `match /cohorts/{cohortId}`, around line 612)
- Test: `tests/firestore.rules.test.mjs` (the "cohort messages" section, around line 358)

**Interfaces:**
- Consumes: existing rule functions `isAdmin()`, `isCompleteStudent()`, `ownsCohort(cohortId)`, and the seeded users `paid`, `pending` and the `COHORT` / `OTHER_COHORT` constants in the test file.
- Produces: nothing new.

- [ ] **Step 1: Write the failing tests**

```js
test("unpaid student cannot read class updates, even for a group they put in their record", async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), "users/pendingSneaky"),
      student("pendingSneaky", {status: "Pending", cohortKey: COHORT, cohortId: COHORT}));
  });
  await assertFails(getDocs(collection(db("pendingSneaky"), `cohorts/${COHORT}/messages`)));
});

test("paid student with only cohortId still reads own updates", async () => {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const s = student("paidIdOnly", {cohortId: COHORT});
    delete s.cohortKey;
    await setDoc(doc(ctx.firestore(), "users/paidIdOnly"), s);
  });
  await assertSucceeds(getDocs(collection(db("paidIdOnly"), `cohorts/${COHORT}/messages`)));
});

test("admin reads any group's updates", async () => {
  await assertSucceeds(getDocs(collection(db("admin1"), `cohorts/${OTHER_COHORT}/messages`)));
});
```

Use the file's existing env handle and helper names (`testEnv` or equivalent, `student(...)`, `db(...)`) as they're named there.

- [ ] **Step 2: Run the tests and see the first one fail**

Run: `npx firebase-tools emulators:exec --only firestore --project demo-cwg-rules "node --test tests/firestore.rules.test.mjs"`
Expected: "unpaid student cannot read class updates…" FAILS (the read succeeds). The other two pass.

- [ ] **Step 3: Change the read rule**

`allow read: if isAdmin() || (signedIn() && isCompleteStudent() && ownsCohort(cohortId));`

- [ ] **Step 4: Run the rules tests again**

Same command. Expected: every test passes, including the existing "student reads own cohort announcements only" and "paid … reminder1" tests.

- [ ] **Step 5: Commit** — `Class updates only for paid students in that group`

### Task 2: Chat uses the login email and a send limit (R2)

**Files:**
- Modify: `functions/src/index.ts` (in `sendMentorRequest`: where `email` is read from `data`, and right after the `unauthenticated` check)
- Test: `functions/test/messageId.test.mjs` (add to it; it already imports from `../lib/index.js`)

**Interfaces:**
- Produces: `export const senderEmail = (tokenEmail: unknown, requestEmail: unknown): string`, exported from `functions/src/index.ts`. It returns the trimmed, lower-cased token email when that is a valid email, otherwise the trimmed, lower-cased request email.
- Consumes: the existing `enforceRateLimit(scope, rawKey, maxRequests, windowMs)` from `./rateLimit.js` and `isValidEmail`.

- [ ] **Step 1: Write the failing tests**

```js
const {senderEmail} = await import("../lib/index.js");

test("chat uses the login email, not the one in the request", () => {
  assert.equal(senderEmail("Ada@Example.com", "someone@else.com"), "ada@example.com");
});

test("chat falls back to the request email when the login has none", () => {
  assert.equal(senderEmail(undefined, " Ada@Example.com "), "ada@example.com");
  assert.equal(senderEmail("", "ada@example.com"), "ada@example.com");
});
```

- [ ] **Step 2: Run and see them fail**

Run: `cd functions && npm test`
Expected: FAIL. `senderEmail` is not a function.

- [ ] **Step 3: Implement `senderEmail` and use it**

Replace the `email` line in `sendMentorRequest` with `const email = senderEmail(request.auth.token?.email, data.email);`. Right after the `unauthenticated` check, add `await enforceRateLimit("mentor", request.auth.uid, 30, 10 * 60 * 1000);`, before any work. It throws `resource-exhausted` with the spec's copy.

- [ ] **Step 4: Run all functions tests**

Run: `cd functions && npm test`
Expected: PASS, with no failures in the other test files.

- [ ] **Step 5: Commit** — `Chat uses the login email; at most 30 messages in 10 minutes`

- [ ] **Step 6: Open PR A** (Tasks 1–2) and wait for CI: Build web + functions, and Firestore rules tests, both green.

---

## PR B — app (`kr3a7ion/Codewithgideonmobile`, branch `fix/launch-r3-r4`)

### Task 3: Release builds can't use the debug key (R3)

**Files:**
- Modify: `codewithgideon/android/app/build.gradle.kts` (the `buildTypes { release { signingConfig = … } }` block, lines 56–64)

**Interfaces:** none.

- [ ] **Step 1: Check the gap**

Read lines 56–64. They currently fall back to `signingConfigs.getByName("debug")` when `key.properties` is missing.

- [ ] **Step 2: Fail release builds without the key**

Keep `signingConfig = signingConfigs.getByName("release")` for release. When `keystorePropertiesFile` doesn't exist and a release task is requested, throw `GradleException("android/key.properties is missing: release builds must be signed with the release key. See README.")`.

Check for a release task with `gradle.startParameter.taskNames.any { it.contains("Release", ignoreCase = true) }`. Debug builds and CI must not be affected.

- [ ] **Step 3: Verify debug still builds**

Run: push and wait for the CI "Flutter 3.38.7" job, which builds debug.
Expected: green.

- [ ] **Step 4: Verify release fails without the key** (on any machine without `key.properties`)

Run: `flutter build apk --release`
Expected: the build stops with "android/key.properties is missing…". On Gideon's machine, with the file present, it succeeds, and `apksigner verify --print-certs` shows the release certificate.

- [ ] **Step 5: Commit** — `Release builds refuse to sign with the debug key`

### Task 4: Read markers per student (R4)

**Files:**
- Modify: `codewithgideon/lib/src/features/community/state/community_notifications_provider.dart` (the four key constants and every `prefs.getStringList(...)` / `setStringList(...)` on them, lines 18–100)
- Test: `codewithgideon/test/notification_prefs_test.dart` (new)

**Interfaces:**
- Produces:
  - `String prefsKeyFor(String base, String? uid)` returns `base` when `uid` is null or empty, otherwise `'$base.$uid'`.
  - `String? Function() currentPrefsUid = () => FirebaseAuth.instance.currentUser?.uid;` is a top-level variable that tests overwrite.
  - `Future<Set<String>> readIdSet(SharedPreferences prefs, String base)` reads the scoped key. If the scoped key is missing and the old unscoped key exists, it copies the old list into the scoped key, removes the old key, and returns it (a one-time move).
  - `Future<void> writeIdSet(SharedPreferences prefs, String base, Set<String> ids)` writes the scoped key.
- Consumes: the existing public functions (`loadReadNotificationIds`, `markMentorRepliesRead`, `clearNotifications` and the rest). Their signatures stay the same, so no caller changes.

- [ ] **Step 1: Write the failing tests**

```dart
setUp(() => SharedPreferences.setMockInitialValues({
  readMentorReplyIdsKey: ['r1'],   // markers saved before this change
}));

test('old markers move to the first student who reads them', () async {
  currentPrefsUid = () => 'alice';
  expect(await loadReadMentorReplyIds(), {'r1'});
  currentPrefsUid = () => 'bob';
  expect(await loadReadMentorReplyIds(), isEmpty);
});

test('a student reading marks only their own set', () async {
  currentPrefsUid = () => 'alice';
  await markMentorRepliesRead([fakeReply('r2')]);
  currentPrefsUid = () => 'bob';
  expect(await loadReadMentorReplyIds(), isEmpty);
});

test('signed out uses the unscoped key without crashing', () async {
  currentPrefsUid = () => null;
  expect(await loadReadMentorReplyIds(), {'r1'});
  expect(prefsKeyFor('k', null), 'k');
  expect(prefsKeyFor('k', 'u1'), 'k.u1');
});
```

`fakeReply(id)` builds a `MentorChatMessage` with that id and `senderType: MentorChatSenderType.admin`, using the constructor in `mentor_request_model.dart`.

- [ ] **Step 2: Run and see them fail**

Run: CI "Flutter 3.38.7" job (`flutter test test/notification_prefs_test.dart`).
Expected: compile error. `currentPrefsUid` and `prefsKeyFor` aren't defined.

- [ ] **Step 3: Implement the helpers and route every read and write through `readIdSet` / `writeIdSet`**

Every `getStringList(<key>)` becomes `readIdSet(prefs, <key>)`, and every `setStringList(<key>, …)` becomes `writeIdSet(prefs, <key>, …)`. The existing announced-message guards and `lastNotified*` keys stay as they are.

- [ ] **Step 4: Run all app tests**

Run: push. CI "Flutter 3.38.7": analyze, then `flutter test`.
Expected: green, including the new file.

- [ ] **Step 5: Commit** — `Read markers per student on shared phones`

- [ ] **Step 6: Open PR B** (Tasks 3–4) and wait for CI.

---

## After both PRs (not code; Gideon on real devices, per PRD R5–R7)

- R5: one real payment on the web and one in the app. Weeks unlock within 2 minutes, also with the page closed straight away, and are added only once.
- R6: on the website, clicking a playing recording never opens YouTube. In the app, full screen stays sideways, and screenshots are blocked.
- R7: Gideon updates the privacy policy text, dated 2026.
