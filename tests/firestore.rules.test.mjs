// Firestore security rules tests.
// Run locally (needs Java + Firebase CLI):  npm run test:rules
//
// Each test mirrors a real query or write made by the web app, the admin
// dashboard, the Cloud Functions, or the mobile app (including the v1.0.0 APK
// that is already installed on students' phones).
import {after, before, beforeEach, test} from "node:test";
import {readFileSync} from "node:fs";
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
} from "@firebase/rules-unit-testing";
import {
  collection,
  deleteField,
  doc,
  getDoc,
  getDocs,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  Timestamp,
  collectionGroup,
} from "firebase/firestore";

const COHORT = "FLUTTER-2026-09";
const OTHER_COHORT = "WEB-2026-09";
const PATH_ID = "path_flutter";

let env;

const student = (uid, overrides = {}) => ({
  uid,
  role: "student",
  status: "Complete",
  timestamp: Date.now(),
  fullName: "Ada Student",
  email: `${uid}@example.com`,
  phone: "08030000000",
  ageRange: "18-24",
  gender: "Female",
  weeksToCommit: 4,
  totalPrice: 40000,
  path: "Flutter & Mobile App Development",
  pathId: PATH_ID,
  courseId: "course_flutter",
  cohortId: "FLUTTER",
  cohortKey: COHORT,
  cohortLabel: "September 2026",
  updatedAt: Date.now(),
  ...overrides,
});

const session = (week, overrides = {}) => ({
  week,
  path: "Flutter & Mobile App Development",
  pathId: PATH_ID,
  isPublished: true,
  title: `Week ${week} class`,
  startsAt: Timestamp.fromMillis(Date.now() + week * 86400000),
  joinUrl: "https://meet.example.com/x",
  durationMins: 60,
  createdAt: Date.now(),
  updatedAt: Date.now(),
  ...overrides,
});

const db = (uid) =>
  uid ?
    env.authenticatedContext(uid, {email_verified: true}).firestore() :
    env.unauthenticatedContext().firestore();

before(async () => {
  env = await initializeTestEnvironment({
    projectId: "demo-cwg-rules",
    firestore: {rules: readFileSync("firestore.rules", "utf8")},
  });
});

after(async () => {
  await env?.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (ctx) => {
    const a = ctx.firestore();
    await setDoc(doc(a, "admins/admin1"), {email: "admin@example.com"});
    await setDoc(doc(a, "users/paid"), student("paid"));
    await setDoc(doc(a, "users/pending"), student("pending", {status: "Pending"}));
    // Written by Cloud Functions with server timestamps.
    await setDoc(doc(a, "users/serverTouched"), student("serverTouched", {
      updatedAt: serverTimestamp(),
      pendingPayment: {
        kind: "topup", status: "Pending", weeks: 1, amount: 10000,
        baseAmount: 10000, weeklyRate: 10000, reference: "CWG_ABC_123",
        createdAt: serverTimestamp(),
      },
    }));
    // Paid student with an abandoned top-up.
    await setDoc(doc(a, "users/topupPending"), student("topupPending", {
      pendingPayment: {
        kind: "topup", status: "Pending", weeks: 2, amount: 20000,
        reference: "CWG_TOPUP_1", createdAt: Date.now(),
      },
    }));
    await setDoc(doc(a, `cohorts/${COHORT}`), {label: "September 2026"});
    for (const w of [1, 2, 3, 4, 5, 6]) {
      await setDoc(doc(a, `cohorts/${COHORT}/sessions/W0${w}`), session(w));
    }
    await setDoc(doc(a, `cohorts/${COHORT}/messages/m1`), {
      cohortId: COHORT, cohortLabel: "Sept", title: "Hello", body: "Welcome all",
      sentAt: serverTimestamp(), createdAt: Date.now(), status: "sent",
    });
    await setDoc(doc(a, `cohorts/${OTHER_COHORT}/sessions/W01`), session(1));
    await setDoc(doc(a, "resources/r1"), {
      name: "Slides", type: "PDF", size: "1MB", folder: "Week 1",
      url: "https://example.com/r1", isPublished: true,
      createdAt: Date.now(), updatedAt: Date.now(),
    });
    await setDoc(doc(a, "resources/r2"), {
      name: "Draft", type: "PDF", size: "1MB", folder: "Week 2",
      url: "https://example.com/r2", isPublished: false,
      createdAt: Date.now(), updatedAt: Date.now(),
    });
    await setDoc(doc(a, "mentorThreads/mentor_paid"), {
      studentUid: "paid", threadType: "student_mentor_chat",
      updatedAt: serverTimestamp(), status: "new",
    });
    await setDoc(doc(a, "mentorThreads/mentor_paid/messages/x1"), {
      body: "Hi", createdAt: serverTimestamp(),
    });
    await setDoc(doc(a, "users/paid/payments/CWG_ABC_123"), {
      reference: "CWG_ABC_123", verifiedAt: serverTimestamp(),
    });
  });
});

// ---------------- users ----------------

test("student can create their own Pending profile", async () => {
  const s = student("newbie", {status: "Pending"});
  await assertSucceeds(setDoc(doc(db("newbie"), "users/newbie"), s));
});

test("student cannot create a Complete profile", async () => {
  await assertFails(setDoc(doc(db("cheater"), "users/cheater"), student("cheater")));
});

test("student can edit name and phone (mobile profile edit)", async () => {
  await assertSucceeds(updateDoc(doc(db("paid"), "users/paid"), {
    fullName: "Ada Lovelace", phone: "08031111111", updatedAt: Date.now(),
  }));
});

test("paid student cannot change status, weeks, price, course or cohort", async () => {
  const d = doc(db("paid"), "users/paid");
  await assertFails(updateDoc(d, {status: "Pending"}));
  await assertFails(updateDoc(d, {weeksToCommit: 12}));
  await assertFails(updateDoc(d, {totalPrice: 0}));
  await assertFails(updateDoc(d, {courseId: "other"}));
  await assertFails(updateDoc(d, {cohortKey: OTHER_COHORT}));
});

test("pending student cannot mark themselves Complete", async () => {
  await assertFails(updateDoc(doc(db("pending"), "users/pending"), {status: "Complete"}));
});

test("web pending-payment write (with baseAmount/weeklyRate) is allowed", async () => {
  await assertSucceeds(updateDoc(doc(db("pending"), "users/pending"), {
    pendingPayment: {
      kind: "initial", status: "Pending", weeks: 4, amount: 40000,
      baseAmount: 40000, weeklyRate: 10000, reference: "CWG_WEB_1",
      createdAt: Date.now(),
    },
    updatedAt: Date.now(),
  }));
});

test("student can clear their pending payment", async () => {
  await assertSucceeds(updateDoc(doc(db("topupPending"), "users/topupPending"), {
    pendingPayment: deleteField(), updatedAt: Date.now(),
  }));
});

test("server-written timestamps don't lock the student out", async () => {
  await assertSucceeds(updateDoc(doc(db("serverTouched"), "users/serverTouched"), {
    phone: "08032222222", updatedAt: Date.now(),
  }));
});

test("pending student can change course before paying (registration form)", async () => {
  const next = student("pending", {
    status: "Pending", path: "Web Development & WordPress", pathId: "path_web",
    courseId: "course_web", weeksToCommit: 2, totalPrice: 20000,
    cohortId: "WEB", cohortKey: OTHER_COHORT, timestamp: Date.now(),
  });
  await assertSucceeds(setDoc(doc(db("pending"), "users/pending"), next));
});

test("paid student cannot rewrite enrolment via the registration form", async () => {
  const next = student("paid", {weeksToCommit: 12, cohortKey: OTHER_COHORT});
  await assertFails(setDoc(doc(db("paid"), "users/paid"), next));
});

test("pending student cannot mark themselves Complete via the form", async () => {
  await assertFails(setDoc(doc(db("pending"), "users/pending"), student("pending")));
});

test("student saves own watch progress; others can't read or fake it", async () => {
  const mine = doc(db("paid"), "users/paid/progress/W01");
  await assertSucceeds(setDoc(mine, {sessionId: "W01", position: 600, duration: 5400, completed: false, updatedAt: serverTimestamp()}));
  await assertSucceeds(getDoc(mine));
  await assertSucceeds(getDoc(doc(db("admin1"), "users/paid/progress/W01")));
  await assertFails(getDoc(doc(db("pending"), "users/paid/progress/W01")));
  await assertFails(setDoc(doc(db("pending"), "users/paid/progress/W02"), {sessionId: "W02", position: 1, duration: 2, completed: true, updatedAt: serverTimestamp()}));
  // Wrong id, extra fields and client clocks are refused.
  await assertFails(setDoc(doc(db("paid"), "users/paid/progress/W03"), {sessionId: "W04", position: 1, duration: 2, completed: true, updatedAt: serverTimestamp()}));
  await assertFails(setDoc(doc(db("paid"), "users/paid/progress/W03"), {sessionId: "W03", position: 1, duration: 2, completed: true, updatedAt: serverTimestamp(), weeksToCommit: 12}));
  await assertFails(setDoc(doc(db("paid"), "users/paid/progress/W03"), {sessionId: "W03", position: 1, duration: 2, completed: true, updatedAt: Date.now()}));
});

test("students can't read other students", async () => {
  await assertFails(getDoc(doc(db("paid"), "users/pending")));
});

test("student can read own payments, not write them", async () => {
  await assertSucceeds(getDoc(doc(db("paid"), "users/paid/payments/CWG_ABC_123")));
  await assertFails(setDoc(doc(db("paid"), "users/paid/payments/fake"), {weeks: 12}));
});

test("admin payments collection-group query works", async () => {
  await assertSucceeds(getDocs(query(collectionGroup(db("admin1"), "payments"), orderBy("verifiedAt", "desc"))));
  await assertFails(getDocs(query(collectionGroup(db("paid"), "payments"))));
});

test("payment locks and webhook logs are server-only", async () => {
  await assertFails(getDoc(doc(db("paid"), "paymentReferences/CWG_ABC_123")));
  await assertFails(getDoc(doc(db("paid"), "webhookEvents/1")));
});

test("admin notes: admins only, students can't read their own", async () => {
  await assertSucceeds(setDoc(doc(db("admin1"), "adminNotes/paid"), {text: "Paid cash on Monday", updatedAt: 1, updatedBy: "admin"}));
  await assertSucceeds(getDoc(doc(db("admin1"), "adminNotes/paid")));
  await assertFails(getDoc(doc(db("paid"), "adminNotes/paid")));
  await assertFails(setDoc(doc(db("paid"), "adminNotes/paid"), {text: "hi", updatedAt: 1, updatedBy: "me"}));
  await assertFails(setDoc(doc(db("admin1"), "adminNotes/paid"), {text: "x", extra: true}));
});

test("classes can be 'time to be announced'; spaces can target one intake", async () => {
  await assertSucceeds(setDoc(doc(db("admin1"), "cohorts/FLUTTER-2026-09/sessions/tba"), session(9, {timeTba: true})));
  await assertFails(setDoc(doc(db("admin1"), "cohorts/FLUTTER-2026-09/sessions/bad"), session(9, {timeTba: "yes"})));
  const space = {
    title: "September group", description: "Ask questions here.", cohortKey: "FLUTTER-2026-09", cohortId: "FLUTTER",
    pathId: PATH_ID, isPublished: true, sortOrder: 0, createdAt: 1, updatedAt: 1,
  };
  await assertSucceeds(setDoc(doc(db("admin1"), "communitySpaces/sep"), space));
  await assertFails(setDoc(doc(db("admin1"), "communitySpaces/bad"), {...space, cohortKey: 5}));
});

test("site media: everyone reads, only admins change", async () => {
  const slot = {url: "https://firebasestorage.googleapis.com/v0/b/x/o/site-media%2Fa.webp", kind: "image", alt: "Gideon", updatedAt: 1};
  await assertSucceeds(setDoc(doc(db("admin1"), "siteMedia/about.portrait"), slot));
  await assertSucceeds(getDoc(doc(db(), "siteMedia/about.portrait")));
  await assertFails(setDoc(doc(db("paid"), "siteMedia/about.portrait"), slot));
  await assertFails(setDoc(doc(db("admin1"), "siteMedia/home.hero"), {...slot, url: "javascript:alert(1)"}));
  await assertFails(getDoc(doc(db("paid"), "mediaLibrary/x")));
  await assertSucceeds(setDoc(doc(db("admin1"), "mediaLibrary/x"), {name: "a.jpg", kind: "image", url: slot.url, path: "site-media/a.webp", size: 1000, contentType: "image/webp", createdAt: 1}));
});

test("portfolio and packages: visitors see published, admins manage", async () => {
  const project = {
    slug: "nexura", title: "Nexura", kind: "Hotel system", types: ["webapp"], ownership: "own", status: "building",
    summary: "s", brief: "b", role: "r", year: "2026", features: [], tech: [], links: {}, cover: null, gallery: [],
    featured: true, published: true, order: 1, updatedAt: 1,
  };
  await assertSucceeds(setDoc(doc(db("admin1"), "portfolio/nexura"), project));
  await assertSucceeds(setDoc(doc(db("admin1"), "portfolio/draft"), {...project, slug: "draft", published: false}));
  await assertSucceeds(getDoc(doc(db(), "portfolio/nexura")));
  await assertFails(getDoc(doc(db(), "portfolio/draft")));
  await assertSucceeds(getDocs(query(collection(db(), "portfolio"), where("published", "==", true))));
  await assertFails(getDocs(collection(db(), "portfolio")));
  await assertFails(setDoc(doc(db("paid"), "portfolio/x"), project));
  await assertFails(setDoc(doc(db("admin1"), "portfolio/bad"), {...project, slug: "Bad Slug!"}));
  const pkg = {
    track: "app", name: "Mobile app", description: "d", price: 0, priceMode: "quote", priceNote: "", timeline: "t",
    includes: [], featured: false, badge: "", cta: "Talk", need: "mobile-app", published: true, order: 4, updatedAt: 1,
  };
  await assertSucceeds(setDoc(doc(db("admin1"), "hirePackages/mobile-app"), pkg));
  await assertSucceeds(getDoc(doc(db(), "hirePackages/mobile-app")));
  await assertFails(setDoc(doc(db("admin1"), "hirePackages/x"), {...pkg, priceMode: "cheap"}));
});

// ---------------- sessions ----------------

test("unfiltered session list is refused, even for a paid student", async () => {
  await assertFails(getDocs(collection(db("paid"), `cohorts/${COHORT}/sessions`)));
});

test("paid student can't read a week they haven't paid for", async () => {
  await assertFails(getDoc(doc(db("paid"), `cohorts/${COHORT}/sessions/W05`)));
  await assertSucceeds(getDoc(doc(db("paid"), `cohorts/${COHORT}/sessions/W04`)));
});

test("web: paid student runs the filtered unlocked-sessions query", async () => {
  await assertSucceeds(getDocs(query(
    collection(db("paid"), `cohorts/${COHORT}/sessions`),
    where("pathId", "==", PATH_ID),
    where("isPublished", "==", true),
    where("week", "<=", 4),
    orderBy("week", "asc"),
  )));
});

const unlockedQuery = (uid, cohort = COHORT) => query(
  collection(db(uid), `cohorts/${cohort}/sessions`),
  where("pathId", "==", PATH_ID),
  where("isPublished", "==", true),
  where("week", "<=", 4),
  orderBy("week", "asc"),
);

test("pending top-up does not lock a paid student out of sessions", async () => {
  await assertSucceeds(getDocs(unlockedQuery("topupPending")));
});

test("unpaid student can't read classes, even with the app's query", async () => {
  await assertFails(getDocs(unlockedQuery("pending")));
  await assertFails(getDoc(doc(db("pending"), `cohorts/${COHORT}/sessions/W01`)));
});

test("unpaid student can't reach another intake's classes by switching intake", async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), "users/pending"), student("pending", {
      status: "Pending", cohortKey: OTHER_COHORT,
    }));
  });
  await assertFails(getDocs(unlockedQuery("pending", OTHER_COHORT)));
});

test("student with no profile cannot read sessions", async () => {
  await assertFails(getDocs(collection(db("stranger"), `cohorts/${COHORT}/sessions`)));
});

test("student cannot read another cohort's sessions", async () => {
  await assertFails(getDocs(unlockedQuery("paid", OTHER_COHORT)));
});

test("signed-out visitors cannot read sessions", async () => {
  await assertFails(getDoc(doc(db(null), `cohorts/${COHORT}/sessions/W01`)));
});

// ---------------- cohort messages ----------------

test("student reads own cohort announcements only", async () => {
  await assertSucceeds(getDocs(query(collection(db("paid"), `cohorts/${COHORT}/messages`), orderBy("createdAt", "desc"))));
  await assertFails(getDocs(collection(db("paid"), `cohorts/${OTHER_COHORT}/messages`)));
});

test("unpaid student cannot read class updates, even for a group they put in their record", async () => {
  // users/pending is seeded with cohortKey COHORT, as a sign-up could write.
  await assertFails(getDocs(collection(db("pending"), `cohorts/${COHORT}/messages`)));
  await assertFails(getDoc(doc(db("pending"), `cohorts/${COHORT}/messages/m1`)));
});

test("paid student with only cohortId still reads own updates", async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const s = student("paidIdOnly", {cohortId: COHORT});
    delete s.cohortKey;
    await setDoc(doc(ctx.firestore(), "users/paidIdOnly"), s);
  });
  await assertSucceeds(getDocs(collection(db("paidIdOnly"), `cohorts/${COHORT}/messages`)));
});

test("admin reads any group's updates", async () => {
  await assertSucceeds(getDocs(collection(db("admin1"), `cohorts/${OTHER_COHORT}/messages`)));
});

// ---------------- resources / community ----------------

test("listing every resource (drafts included) is refused", async () => {
  await assertFails(getDocs(collection(db("paid"), "resources")));
  await assertFails(getDoc(doc(db("paid"), "resources/r2")));
});

test("web: published resources query", async () => {
  await assertSucceeds(getDocs(query(collection(db("paid"), "resources"), where("isPublished", "==", true))));
});

test("signed-out visitors cannot read resources", async () => {
  await assertFails(getDocs(collection(db(null), "resources")));
});

test("community rooms: published only", async () => {
  await assertSucceeds(getDocs(query(collection(db("paid"), "communitySpaces"), where("isPublished", "==", true))));
  await assertFails(getDocs(query(collection(db("paid"), "communitySpaces"), orderBy("sortOrder"))));
});

// ---------------- mentor chat ----------------

test("student opens own thread before it exists (web id)", async () => {
  await assertSucceeds(getDoc(doc(db("pending"), "mentorThreads/mentor_pending")));
  await assertSucceeds(getDocs(query(collection(db("pending"), "mentorThreads/mentor_pending/messages"), orderBy("createdAt", "asc"))));
});

test("mobile v1.0.0 per-session thread id is readable", async () => {
  await assertSucceeds(getDoc(doc(db("paid"), "mentorThreads/mentor_paid_W01")));
  await assertSucceeds(getDocs(collection(db("paid"), "mentorThreads/mentor_paid_W01/messages")));
});

test("mobile summary: list own threads by studentUid", async () => {
  await assertSucceeds(getDocs(query(
    collection(db("paid"), "mentorThreads"),
    where("studentUid", "==", "paid"),
    orderBy("updatedAt", "desc"),
  )));
});

test("student cannot read someone else's thread", async () => {
  await assertFails(getDoc(doc(db("pending"), "mentorThreads/mentor_paid")));
  await assertFails(getDocs(collection(db("pending"), "mentorThreads/mentor_paid/messages")));
});

test("students cannot post into threads directly (Cloud Function only)", async () => {
  await assertFails(setDoc(doc(db("paid"), "mentorThreads/mentor_paid/messages/y"), {body: "x"}));
});

test("student can mark own thread as read", async () => {
  await assertSucceeds(updateDoc(doc(db("paid"), "mentorThreads/mentor_paid"), {
    status: "read", studentLastReadAt: serverTimestamp(), updatedAt: serverTimestamp(),
  }));
});

// ---------------- public catalogue ----------------

test("anyone can read courses, paths, active cohorts and site config", async () => {
  const anon = db(null);
  await assertSucceeds(getDocs(collection(anon, "courses")));
  await assertSucceeds(getDocs(collection(anon, "paths")));
  await assertSucceeds(getDocs(collection(anon, "activeCohorts")));
  await assertSucceeds(getDoc(doc(anon, "config/app")));
});

test("students cannot write catalogue data", async () => {
  await assertFails(setDoc(doc(db("paid"), "courses/x"), {title: "Hack"}));
  await assertFails(setDoc(doc(db("paid"), "config/app"), {apkUrl: "https://evil"}));
});

// ---------------- automation (admin redesign) ----------------

test("only admins can read automation status; nobody writes it from a client", async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), "automation/payments"), {checked: 1});
    await setDoc(doc(ctx.firestore(), "automationReminders/r1"), {cohortId: COHORT});
  });
  await assertSucceeds(getDoc(doc(db("admin1"), "automation/payments")));
  await assertSucceeds(getDoc(doc(db("admin1"), "automationReminders/r1")));
  await assertFails(getDoc(doc(db("paid"), "automation/payments")));
  await assertFails(getDoc(doc(db("paid"), "automationReminders/r1")));
  await assertFails(setDoc(doc(db("admin1"), "automation/payments"), {checked: 2}));
});

test("class reminder messages match the cohort message shape", async () => {
  // Same fields sendClassReminders writes; an admin may later edit or resend it.
  await assertSucceeds(setDoc(doc(db("admin1"), `cohorts/${COHORT}/messages/reminder1`), {
    cohortId: COHORT, cohortLabel: "September 2026",
    title: "Class starting soon",
    body: "Week 3: State management starts at 6:00 PM (WAT). Open Classes in the app or on the website to join.",
    ctaLabel: "", ctaUrl: "", sentBy: "automation",
    sentAt: serverTimestamp(), createdAt: Date.now(), status: "sent",
  }));
  await assertSucceeds(getDoc(doc(db("paid"), `cohorts/${COHORT}/messages/reminder1`)));
});

test("payments kept from a deleted account: admins only", async () => {
  await env.withSecurityRulesDisabled(async (ctx) => {
    await setDoc(doc(ctx.firestore(), "deletedAccounts/gone/payments/REF1"), {reference: "REF1"});
  });
  await assertSucceeds(getDoc(doc(db("admin1"), "deletedAccounts/gone/payments/REF1")));
  await assertFails(getDoc(doc(db("paid"), "deletedAccounts/gone/payments/REF1")));
  await assertFails(getDoc(doc(db("gone"), "deletedAccounts/gone/payments/REF1")));
});
