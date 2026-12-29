import {test, beforeEach} from "node:test";
import assert from "node:assert/strict";

process.env.GCLOUD_PROJECT ||= "demo-cwg";
const {deleteMyAccount} = await import("../lib/index.js");
const {nextClassTeaser} = await import("../lib/students.js");
const {db, adminAuth} = await import("../lib/admin.js");

// The few Firestore calls these functions make, kept in memory.
let store;
let deletedLogins;
const field = (data, path) => path.split(".").reduce((v, k) => v?.[k], data);
const snap = (ref) => ({id: ref.id, ref, exists: store.has(ref.path), data: () => store.get(ref.path)});
const docRef = (path) => ({
  path,
  id: path.split("/").pop(),
  get: async () => snap(docRef(path)),
  delete: async () => store.delete(path),
  collection: (name) => collection(`${path}/${name}`),
});
const collection = (path, match = () => true) => ({
  doc: (id) => docRef(`${path}/${id}`),
  where: (f, _op, value) => collection(path, (d) => match(d) && field(d, f) === value),
  get: async () => {
    const depth = path.split("/").length + 1;
    const docs = [...store.keys()]
      .filter((p) => p.startsWith(`${path}/`) && p.split("/").length === depth && match(store.get(p)))
      .map((p) => snap(docRef(p)));
    return {docs, empty: !docs.length};
  },
});

beforeEach(() => {
  deletedLogins = [];
  store = new Map(Object.entries({
    "users/ada": {fullName: "Ada"},
    "users/ada/payments/REF1": {reference: "REF1", amountKobo: 1000000},
    "users/ada/progress/W1": {position: 10},
    "users/bob": {fullName: "Bob"},
    "users/bob/payments/REF2": {reference: "REF2"},
    "adminNotes/ada": {text: "note"},
    "mentorThreads/mentor_ada": {studentUid: "ada"},
    "mentorThreads/mentor_ada/messages/m1": {body: "Hi"},
    "mentorThreads/mentor_ada_W1": {studentUid: "ada"},
    "mentorThreads/mentor_bob": {studentUid: "bob"},
    "contactMessages/c1": {auth: {uid: "ada"}},
    "contactMessages/c2": {auth: {uid: "bob"}},
    "admins/gideon": {},
    "users/gideon": {},
  }));
  db.collection = (name) => collection(name);
  db.recursiveDelete = async (ref) => {
    for (const p of [...store.keys()]) if (p === ref.path || p.startsWith(`${ref.path}/`)) store.delete(p);
  };
  db.batch = () => {
    const writes = [];
    return {
      set: (ref, data) => writes.push([ref.path, data]),
      commit: async () => writes.forEach(([p, d]) => store.set(p, d)),
    };
  };
  adminAuth.deleteUser = async (uid) => deletedLogins.push(uid);
});

const remove = (uid, data = {confirm: "DELETE"}) =>
  deleteMyAccount.run({auth: uid ? {uid, token: {}} : undefined, data});

test("a student deletes their own account; only payment records stay", async () => {
  await remove("ada");
  assert.deepEqual(
    [...store.keys()].filter((p) => p.includes("ada")),
    ["deletedAccounts/ada", "deletedAccounts/ada/payments/REF1"],
  );
  assert.equal(store.get("deletedAccounts/ada/payments/REF1").amountKobo, 1000000);
  assert.equal(store.has("contactMessages/c1"), false);
  assert.deepEqual(deletedLogins, ["ada"]);
});

test("other students are untouched, whatever uid the request carries", async () => {
  await remove("ada", {confirm: "DELETE", uid: "bob"});
  for (const p of ["users/bob", "users/bob/payments/REF2", "mentorThreads/mentor_bob", "contactMessages/c2"]) {
    assert.ok(store.has(p), p);
  }
});

test("nothing is deleted when signed out, unconfirmed or an admin", async () => {
  const before = store.size;
  await assert.rejects(remove(null), {code: "unauthenticated"});
  await assert.rejects(remove("ada", {}), {code: "invalid-argument"});
  await assert.rejects(remove("gideon"), {code: "failed-precondition"});
  assert.equal(store.size, before);
  assert.deepEqual(deletedLogins, []);
});

const now = Date.UTC(2027, 0, 4);
const at = (days) => ({toMillis: () => now + days * 86400000});
const cls = (over) => ({
  title: "Layouts", week: 2, isPublished: true, startsAt: at(2),
  joinUrl: "https://meet.google.com/x", recordingUrl: "https://youtu.be/x", notes: "secret", ...over,
});

test("the teaser is the next class, without its links or notes", () => {
  const teaser = nextClassTeaser([cls({title: "Later", startsAt: at(9)}), cls({}), cls({title: "Past", startsAt: at(-1)})], 4, now);
  assert.deepEqual(teaser, {title: "Layouts", week: 2, startsAtMs: now + 2 * 86400000, timeTba: false});
});

test("no teaser for drafts or weeks the student didn't choose", () => {
  assert.equal(nextClassTeaser([cls({isPublished: false}), cls({week: 5})], 4, now), null);
});
