import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const admin='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', mentor='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', otherMentor='cccccccc-cccc-4ccc-8ccc-cccccccccccc', mentee='dddddddd-dddd-4ddd-8ddd-dddddddddddd', otherMentee='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', disabled='ffffffff-ffff-4fff-8fff-ffffffffffff', student='11111111-1111-4111-8111-111111111111', otherStudent='22222222-2222-4222-8222-222222222222';
async function as(db, id) { await db.exec(`reset role; select set_config('request.jwt.claim.sub','${id}',false); set role authenticated;`); }

test('reported GPA is private to the student, assigned mentor and administrator', async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create schema auth;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema public,auth to authenticated,anon; grant execute on function auth.uid() to authenticated,anon;
      create table public.mentorship_profiles(user_id uuid primary key, role text, active boolean);
      create table public.mentorship_students(id uuid primary key, account_id uuid, active boolean);
      create table public.mentorship_assignments(student_id uuid, mentor_id uuid);
      insert into auth.users values ('${admin}'),('${mentor}'),('${otherMentor}'),('${mentee}'),('${otherMentee}'),('${disabled}');
      insert into public.mentorship_profiles values ('${admin}','admin',true),('${mentor}','mentor',true),('${otherMentor}','mentor',true),('${mentee}','mentee',true),('${otherMentee}','mentee',true),('${disabled}','mentee',false);
      insert into public.mentorship_students values ('${student}','${mentee}',true),('${otherStudent}','${otherMentee}',true);
      insert into public.mentorship_assignments values ('${student}','${mentor}');
      create function public.mentorship_role() returns text language sql stable security definer set search_path='' as $$select role from public.mentorship_profiles where user_id=auth.uid() and active$$;
      create function public.mentorship_can_access_student(id uuid) returns boolean language sql stable security definer set search_path='' as $$select public.mentorship_role()='admin' or exists(select 1 from public.mentorship_students s where s.id=$1 and s.active and ((public.mentorship_role()='mentee' and s.account_id=auth.uid()) or (public.mentorship_role()='mentor' and exists(select 1 from public.mentorship_assignments a where a.student_id=s.id and a.mentor_id=auth.uid()))))$$;`);
    const sql = await readFile(new URL('../supabase/mentorship-gpa-reports-setup.sql', import.meta.url), 'utf8');
    await db.exec(sql); await db.exec(sql);
    await as(db, mentee);
    await db.query("insert into public.mentorship_gpa_reports(student_id,gpa,reported_on) values($1,3.2,'2026-11-30')", [student]);
    assert.equal((await db.query('select * from public.mentorship_gpa_reports')).rows.length, 1);
    await assert.rejects(db.query("insert into public.mentorship_gpa_reports(student_id,gpa,reported_on) values($1,3.2,'2026-11-30')", [otherStudent]));
    await assert.rejects(db.query("insert into public.mentorship_gpa_reports(student_id,gpa,reported_on,reported_by) values($1,3.2,'2026-11-30',$2)", [student, mentor]));
    await assert.rejects(db.query('update public.mentorship_gpa_reports set gpa=4'));
    await assert.rejects(db.query('delete from public.mentorship_gpa_reports'));
    for (const id of [mentor, admin]) { await as(db,id); assert.equal((await db.query('select * from public.mentorship_gpa_reports')).rows.length,1); }
    for (const id of [otherMentor, otherMentee, disabled]) { await as(db,id); assert.equal((await db.query('select * from public.mentorship_gpa_reports')).rows.length,0); }
    await db.exec('reset role; set role anon;'); await assert.rejects(db.query('select * from public.mentorship_gpa_reports'));
  } finally { await db.close(); }
});
