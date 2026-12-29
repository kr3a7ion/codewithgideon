import {test, beforeEach} from "node:test";
import assert from "node:assert/strict";

process.env.GCLOUD_PROJECT ||= "demo-cwg";
const {sendMentorRequest, senderEmail} = await import("../lib/index.js");
const {db} = await import("../lib/admin.js");

// Firestore's transactions, kept in memory: enough for one get/set per doc.
let store;
beforeEach(() => {
  store = new Map();
  db.runTransaction = async (run) => run({
    get: async (ref) => ({exists: store.has(ref.path), data: () => store.get(ref.path)}),
    set: (ref, data) => store.set(ref.path, {...store.get(ref.path), ...data}),
  });
});

const send = (token = {email: "ada@example.com"}, data = {}) => sendMentorRequest.run({
  auth: {uid: "u1", token},
  data: {name: "Ada", email: "ada@example.com", message: "Hello Gideon", sessionId: "general", ...data},
});
const saved = () => [...store].filter(([path]) => path.includes("/messages/")).map(([, doc]) => doc);

test("chat stores the login email, not the one in the request", async () => {
  await send({email: "Ada@Example.com"}, {email: "someone@else.com"});
  assert.deepEqual(saved().map((m) => m.senderEmail), ["ada@example.com"]);
});

test("chat falls back to the request email when the login has none", () => {
  assert.equal(senderEmail(undefined, " Ada@Example.com "), "ada@example.com");
  assert.equal(senderEmail("", "ada@example.com"), "ada@example.com");
});

test("one account is stopped after 20 messages in 10 minutes and nothing more is stored", async () => {
  for (let i = 0; i < 20; i++) await send();
  await assert.rejects(send(), {
    code: "resource-exhausted",
    message: "Too many requests. Please wait a bit and try again.",
  });
  assert.equal(saved().length, 20);
});
