import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { submitPublicApplication } from "../app/mentorship/public-application-submit.ts";

test("confirmed applications report success", async () => {
  assert.equal(await submitPublicApplication(async () => ({ error: null, status: 201 }), () => assert.fail("unexpected delay")), "sent");
});

test("rejections are distinct from unknown network outcomes", async () => {
  assert.equal(await submitPublicApplication(async () => ({ error: {}, status: 400 }), () => {}), "rejected");
  assert.equal(await submitPublicApplication(async () => ({ error: {}, status: 0 }), () => {}), "uncertain");
  assert.equal(await submitPublicApplication(async () => ({ error: {}, status: 500 }), () => {}), "uncertain");
  assert.equal(await submitPublicApplication(async () => { throw new Error("offline"); }, () => {}), "uncertain");
});

test("slow requests warn without pretending failure; a late success is recognized", async () => {
  let delayed = false;
  const result = await submitPublicApplication(
    () => new Promise(resolve => setTimeout(() => resolve({ error: null, status: 201 }), 30)),
    () => { delayed = true; },
    5,
  );
  assert.equal(delayed, true);
  assert.equal(result, "sent");
});

test("both public forms show a confirmation and avoid duplicate submissions", async () => {
  for (const path of ["../app/programs/mentorship/MentorshipApplication.tsx", "../app/team/YouthDevelopmentMentorApplication.tsx"]) {
    const source = await readFile(new URL(path, import.meta.url), "utf8");
    assert.match(source, /Application sent!/);
    assert.match(source, /submitting\.current/);
    assert.match(source, /before submitting again/);
    assert.doesNotMatch(source, /event\.currentTarget\.reset/);
  }
});
