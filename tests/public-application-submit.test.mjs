import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { submitPublicApplication } from "../app/mentorship/public-application-submit.ts";
import { PGlite } from "@electric-sql/pglite";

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
    assert.match(source, /getPublicApplicationClient/);
    assert.match(source, /scrollIntoView/);
    assert.match(source, /focus\(\{ preventScroll: true \}\)/);
    assert.doesNotMatch(source, /event\.currentTarget\.reset/);
  }
});

test("application inbox has searchable profiles and carries contact details into student records", async () => {
  const portal = await readFile(new URL("../app/mentorship/MentorshipPortal.tsx", import.meta.url), "utf8");
  const dashboard = await readFile(new URL("../app/mentorship/MentorshipDashboardViews.tsx", import.meta.url), "utf8");
  const form = await readFile(new URL("../app/programs/mentorship/MentorshipApplication.tsx", import.meta.url), "utf8");
  assert.match(portal, /applicationAvatar/);
  assert.match(portal, /Search applications/);
  assert.match(portal, /student_phone: selected.student_phone, contact_email: selected.student_email/);
  assert.match(dashboard, /selected.student_phone/);
  assert.match(dashboard, /selected.contact_email/);
  assert.match(form, /Student or parent email/);
});

test("contact setup preserves existing students and is safe to run twice", async () => {
  const db = new PGlite();
  try {
    await db.exec("create table public.mentorship_students (id integer primary key, full_name text); insert into public.mentorship_students values (1, 'Existing student')");
    const sql = await readFile(new URL("../supabase/mentorship-application-profile-contacts.sql", import.meta.url), "utf8");
    await db.exec(sql);
    await db.exec(sql);
    assert.deepEqual((await db.query("select full_name, student_phone, contact_email from public.mentorship_students")).rows, [{ full_name: "Existing student", student_phone: "", contact_email: "" }]);
  } finally {
    await db.close();
  }
});
