import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

const admin='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', mentor='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', otherMentor='cccccccc-cccc-4ccc-8ccc-cccccccccccc', mentee='dddddddd-dddd-4ddd-8ddd-dddddddddddd', otherMentee='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', disabled='ffffffff-ffff-4fff-8fff-ffffffffffff', student='11111111-1111-4111-8111-111111111111', otherStudent='22222222-2222-4222-8222-222222222222';
async function as(db,id){await db.exec(`reset role; select set_config('request.jwt.claim.sub','${id}',false); set role authenticated;`);}

test('student requests and guided notes are limited to the student, assigned mentor and administrator',async()=>{
 const db=new PGlite();try{
  await db.exec(`create role anon;create role authenticated;create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema public,auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;
    create table public.mentorship_profiles(user_id uuid primary key,role text,active boolean);
    create table public.mentorship_students(id uuid primary key,account_id uuid,active boolean);
    create table public.mentorship_assignments(student_id uuid,mentor_id uuid);
    create table public.mentorship_goals(id uuid primary key default gen_random_uuid(),title text);
    insert into auth.users values ('${admin}'),('${mentor}'),('${otherMentor}'),('${mentee}'),('${otherMentee}'),('${disabled}');
    insert into public.mentorship_profiles values ('${admin}','admin',true),('${mentor}','mentor',true),('${otherMentor}','mentor',true),('${mentee}','mentee',true),('${otherMentee}','mentee',true),('${disabled}','mentee',false);
    insert into public.mentorship_students values ('${student}','${mentee}',true),('${otherStudent}','${otherMentee}',true);
    insert into public.mentorship_assignments values ('${student}','${mentor}');
    grant select on public.mentorship_students to authenticated;
    create function public.mentorship_role() returns text language sql stable security definer set search_path='' as $$select role from public.mentorship_profiles where user_id=auth.uid() and active$$;
    create function public.mentorship_is_admin() returns boolean language sql stable security definer set search_path='' as $$select coalesce(public.mentorship_role()='admin',false)$$;
    create function public.mentorship_can_access_student(id uuid) returns boolean language sql stable security definer set search_path='' as $$select public.mentorship_is_admin() or exists(select 1 from public.mentorship_students s where s.id=$1 and s.account_id=auth.uid()) or exists(select 1 from public.mentorship_assignments a where a.student_id=$1 and a.mentor_id=auth.uid())$$;
    create function public.mentorship_touch_updated_at() returns trigger language plpgsql set search_path='' as $$begin new.updated_at=clock_timestamp();return new;end$$;`);
  const sql=await readFile(new URL('../supabase/mentorship-student-journey-setup.sql',import.meta.url),'utf8');await db.exec(sql);await db.exec(sql);
  await as(db,mentee);
  const request=(await db.query("insert into public.mentorship_student_meeting_requests(student_id,mentor_id,requested_for,duration_minutes) values($1,$2,'2099-01-01 12:00Z',30) returning id",[student,mentor])).rows[0].id;
  await assert.rejects(db.query("insert into public.mentorship_student_meeting_requests(student_id,mentor_id,requested_for,duration_minutes) values($1,$2,'2099-01-01 12:00Z',30)",[student,otherMentor]));
  await assert.rejects(db.query("insert into public.mentorship_student_meeting_requests(student_id,mentor_id,requested_for,duration_minutes) values($1,$2,'2099-01-01 12:00Z',30)",[otherStudent,mentor]));
  await assert.rejects(db.query("update public.mentorship_student_meeting_requests set status='accepted'"));
  assert.equal((await db.query("select public.mentorship_respond_to_student_request($1,'accepted') as ok",[request])).rows[0].ok,false);
  await db.query("insert into public.mentorship_guided_notes(student_id,meeting_number,track,answers,notes) values($1,4,'Academics',$2,'Sample')",[student,JSON.stringify({Question:'Answer'})]);
  await assert.rejects(db.query("insert into public.mentorship_guided_notes(student_id,meeting_number,track) values($1,4,'Academics')",[otherStudent]));
  for(const id of [otherMentor,otherMentee,disabled]){await as(db,id);assert.equal((await db.query('select * from public.mentorship_guided_notes')).rows.length,0);assert.equal((await db.query('select * from public.mentorship_student_meeting_requests')).rows.length,0);assert.equal((await db.query('select public.mentorship_request_pair($1,$2) as paired',[student,mentor])).rows[0].paired,false);assert.equal((await db.query("select public.mentorship_respond_to_student_request($1,'accepted') as ok",[request])).rows[0].ok,false);}
  await as(db,mentor);assert.equal((await db.query('select * from public.mentorship_guided_notes')).rows.length,1);assert.equal((await db.query('select * from public.mentorship_student_meeting_requests')).rows.length,1);assert.equal((await db.query("update public.mentorship_guided_notes set notes='changed' returning *")).rows.length,0);assert.equal((await db.query("select public.mentorship_respond_to_student_request($1,'accepted') as ok",[request])).rows[0].ok,true);assert.equal((await db.query("select public.mentorship_respond_to_student_request($1,'declined') as ok",[request])).rows[0].ok,false);
  await as(db,admin);assert.equal((await db.query('select * from public.mentorship_guided_notes')).rows.length,1);assert.equal((await db.query('select status from public.mentorship_student_meeting_requests')).rows[0].status,'accepted');
  await as(db,mentee);assert.equal((await db.query("update public.mentorship_guided_notes set notes='Updated' returning notes")).rows[0].notes,'Updated');
  await db.exec('reset role;set role anon;');await assert.rejects(db.query('select * from public.mentorship_guided_notes'));await assert.rejects(db.query('select * from public.mentorship_student_meeting_requests'));await assert.rejects(db.query("select public.mentorship_respond_to_student_request($1,'accepted')",[request]));
 }finally{await db.close();}
});
