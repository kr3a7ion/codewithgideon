/* eslint-disable valid-jsdoc */
/* eslint-disable @typescript-eslint/no-explicit-any */
/**
 * Things a signed-in student does for themselves:
 *   - deleteMyAccount: delete their account and data. Payment records are
 *     kept for accounting, away from the rest.
 *   - getClassTeaser: what the next class is, before they have paid. Firestore
 *     rules hide whole classes from unpaid students because each one carries
 *     its join link and recording; this returns only the title and time.
 */
import {onCall, HttpsError} from "firebase-functions/v2/https";
import {logger} from "firebase-functions";
import {FieldValue} from "firebase-admin/firestore";
import {db, adminAuth} from "./admin.js";
import {removeStudentData} from "./adminStudents.js";
import {resolveActiveCohort} from "./payments.js";

export const deleteMyAccount = onCall(async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Sign in to delete your account.");
  if (request.data?.confirm !== "DELETE") {
    throw new HttpsError("invalid-argument", "Type DELETE to confirm.");
  }
  const admin = await db.collection("admins").doc(uid).get();
  if (admin.exists) {
    throw new HttpsError("failed-precondition", "Admin accounts can't be deleted here.");
  }

  // Copied before anything is deleted. The subcollection is called "payments"
  // so the admin payments page still lists them.
  const payments = await db.collection("users").doc(uid).collection("payments").get();
  if (!payments.empty) {
    const kept = db.collection("deletedAccounts").doc(uid);
    const batch = db.batch();
    batch.set(kept, {deletedAt: FieldValue.serverTimestamp()});
    payments.docs.forEach((p) => batch.set(kept.collection("payments").doc(p.id), p.data()));
    await batch.commit();
  }

  await removeStudentData(uid);
  // Last, so a failure before this leaves a login that can try again.
  try {
    await adminAuth.deleteUser(uid);
  } catch (err: any) {
    if (err?.code !== "auth/user-not-found") {
      logger.error("deleteMyAccount: sign-in not deleted", {uid, err});
      throw new HttpsError(
        "internal",
        "Your data was deleted, but your sign-in wasn't. Message Gideon to finish it.",
      );
    }
  }
  logger.info("Student deleted their account", {uid, paymentsKept: payments.docs.length});
  return {ok: true};
});

export type ClassTeaser = {title: string; week: number; startsAtMs: number; timeTba: boolean};

/** The next published class within the weeks the student chose. */
export const nextClassTeaser = (sessions: any[], weeks: number, now: number): ClassTeaser | null => {
  const next = sessions
    .map((s) => ({
      title: String(s.title || "Live class"),
      week: Number(s.week || 0),
      startsAtMs: Number(s.startsAt?.toMillis?.() || 0),
      timeTba: s.timeTba === true,
      isPublished: s.isPublished === true,
    }))
    .filter((s) => s.isPublished && s.week >= 1 && s.week <= weeks && s.startsAtMs > now)
    .sort((a, b) => a.startsAtMs - b.startsAtMs)[0];
  if (!next) return null;
  return {title: next.title, week: next.week, startsAtMs: next.startsAtMs, timeTba: next.timeTba};
};

export const getClassTeaser = onCall(async (request) => {
  const uid = request.auth?.uid;
  if (!uid) throw new HttpsError("unauthenticated", "Sign in first.");
  const user = (await db.collection("users").doc(uid).get()).data();
  const pathId = String(user?.pathId || "");
  if (!user || !pathId || user.status === "Complete") return {teaser: null};
  // The intake they would join by paying today.
  const cohort = await resolveActiveCohort(pathId, String(user.path || ""));
  if (!cohort) return {teaser: null};
  const sessions = await db
    .collection("cohorts").doc(cohort.cohortKey).collection("sessions")
    .where("pathId", "==", pathId)
    .get();
  return {
    teaser: nextClassTeaser(sessions.docs.map((d) => d.data()), Number(user.weeksToCommit || 0), Date.now()),
  };
});
