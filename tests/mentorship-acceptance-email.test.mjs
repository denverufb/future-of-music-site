import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import vm from "node:vm";
import ts from "typescript";

test("private acceptance email tracking permits just one claim per application", async () => {
  const db = new PGlite();
  try {
    await db.exec("create role anon; create role authenticated; create role service_role; create table public.mentorship_applications (id uuid primary key)");
    const sql = await readFile(new URL("../supabase/mentorship-acceptance-email-setup.sql", import.meta.url), "utf8");
    await db.exec(sql);
    await db.exec(sql);
    await db.exec("insert into public.mentorship_applications values ('e69f0ca4-8f04-4ef4-84d1-38c4ebca3446')");
    await db.exec("insert into public.mentorship_acceptance_emails (application_id,status) values ('e69f0ca4-8f04-4ef4-84d1-38c4ebca3446','pending')");
    await assert.rejects(db.exec("insert into public.mentorship_acceptance_emails (application_id,status) values ('e69f0ca4-8f04-4ef4-84d1-38c4ebca3446','pending')"));
    const access = await db.query("select has_table_privilege('anon', 'public.mentorship_acceptance_emails', 'SELECT') as anon_can_read, has_table_privilege('authenticated', 'public.mentorship_acceptance_emails', 'SELECT') as user_can_read");
    assert.equal(access.rows[0].anon_can_read, false);
    assert.equal(access.rows[0].user_can_read, false);
  } finally { await db.close(); }
});

test("email service enforces admin authorization and avoids unsafe retries", async () => {
  const code = await readFile(new URL("../supabase/functions/send-mentorship-acceptance/index.ts", import.meta.url), "utf8");
  assert.match(code, /auth\.getUser/);
  assert.match(code, /actor\?\.role !== "admin"/);
  assert.match(code, /!actor\.active/);
  assert.match(code, /application\.student_email/);
  assert.match(code, /Idempotency-Key/);
  assert.match(code, /previous\?\.status !== "failed"/);
  assert.match(code, /status: "uncertain"/);
  assert.match(code, /status: "accepted"/);
  assert.match(code, /info@fomusic\.org/);
});

test("portal routes acceptance through the email service", async () => {
  const portal = await readFile(new URL("../app/mentorship/MentorshipPortal.tsx", import.meta.url), "utf8");
  assert.match(portal, /status === "accepted"/);
  assert.match(portal, /functions\.invoke\("send-mentorship-acceptance"/);
  assert.match(portal, /Accept & email/);
});

async function mockFunction({ role = "admin", providerStatus = 200, fetchFails = false } = {}) {
  const state = { application: { id: "e69f0ca4-8f04-4ef4-84d1-38c4ebca3446", full_name: "Test Student", student_email: "test@example.invalid", status: "submitted" }, log: null, messages: 0 };
  class Query {
    constructor(table) { this.table = table; this.filters = []; this.change = null; }
    select() { return this; }
    eq(key, value) { this.filters.push([key, value]); return this; }
    update(change) { this.change = change; return this; }
    async insert(value) {
      if (this.table !== "mentorship_acceptance_emails") throw Error("Unexpected insert");
      if (state.log) return { error: { code: "23505" } };
      state.log = { ...value };
      return { error: null };
    }
    async execute() {
      if (this.table === "mentorship_profiles") return { data: { role, active: true }, error: null };
      const record = this.table === "mentorship_applications" ? state.application : state.log;
      if (!record || !this.filters.every(([key, value]) => key === "user_id" || record[key] === value)) return { data: null, error: null };
      if (this.change) Object.assign(record, this.change);
      return { data: record, error: null };
    }
    maybeSingle() { return this.execute(); }
    then(resolve, reject) { return this.execute().then(resolve, reject); }
  }
  const admin = { auth: { getUser: async () => ({ data: { user: { id: "admin" } }, error: null }) }, from: table => new Query(table) };
  const source = (await readFile(new URL("../supabase/functions/send-mentorship-acceptance/index.ts", import.meta.url), "utf8"))
    .replace(/^import \{ createClient \}.*$/m, "const createClient = globalThis.fakeCreateClient;");
  const js = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
  let handler;
  const sandbox = { Request, Response, Date, JSON, String, RegExp, console, fakeCreateClient: () => admin,
    Deno: { env: { get: () => "configured" }, serve: fn => { handler = fn; } },
    fetch: async () => { state.messages++; if (fetchFails) throw Error("network"); return new Response(JSON.stringify({ id: "mail-test" }), { status: providerStatus }); },
  };
  vm.runInNewContext(js, sandbox);
  const send = () => handler(new Request("https://example.invalid", { method: "POST", headers: { authorization: "Bearer test", origin: "https://fomusic.org" }, body: JSON.stringify({ application_id: state.application.id }) }));
  return { state, send };
}

test("administrator acceptance sends once and saves accepted status", async () => {
  const { state, send } = await mockFunction();
  assert.equal((await send()).status, 200);
  assert.equal(state.messages, 1);
  assert.equal(state.application.status, "accepted");
  assert.equal(state.log.status, "sent");
  assert.equal((await send()).status, 200);
  assert.equal(state.messages, 1);
});

test("non-admins cannot send and uncertain sends cannot be retried blindly", async () => {
  const denied = await mockFunction({ role: "mentor" });
  assert.equal((await denied.send()).status, 403);
  assert.equal(denied.state.messages, 0);
  const uncertain = await mockFunction({ fetchFails: true });
  assert.equal((await uncertain.send()).status, 502);
  assert.equal(uncertain.state.log.status, "uncertain");
  assert.equal(uncertain.state.application.status, "submitted");
  assert.equal((await uncertain.send()).status, 409);
  assert.equal(uncertain.state.messages, 1);
});
