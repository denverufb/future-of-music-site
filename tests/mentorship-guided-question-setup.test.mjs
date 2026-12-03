import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

const admin='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',mentor='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',otherMentor='cccccccc-cccc-4ccc-8ccc-cccccccccccc',mentee='dddddddd-dddd-4ddd-8ddd-dddddddddddd',otherMentee='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',inactive='ffffffff-ffff-4fff-8fff-ffffffffffff',student='11111111-1111-4111-8111-111111111111',otherStudent='22222222-2222-4222-8222-222222222222',secondStudent='33333333-3333-4333-8333-333333333333';
async function as(db,id){await db.exec(`reset role;select set_config('request.jwt.claim.sub','${id}',false);set role authenticated;`);}

test('custom questions are admin-managed and shared notes allow only assigned staff to edit',async()=>{
 const db=new PGlite();try{
  await db.exec(`create role anon;create role authenticated;create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema public,auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;
    create table public.mentorship_profiles(user_id uuid primary key,role text,active boolean);
    create table public.mentorship_students(id uuid primary key,account_id uuid,active boolean);
    create table public.mentorship_assignments(student_id uuid,mentor_id uuid);
    create table public.mentorship_goals(id uuid primary key default gen_random_uuid(),title text);
    insert into auth.users values ('${admin}'),('${mentor}'),('${otherMentor}'),('${mentee}'),('${otherMentee}'),('${inactive}');
    insert into public.mentorship_profiles values ('${admin}','admin',true),('${mentor}','mentor',true),('${otherMentor}','mentor',true),('${mentee}','mentee',true),('${otherMentee}','mentee',true),('${inactive}','mentor',false);
    insert into public.mentorship_students values ('${student}','${mentee}',true),('${otherStudent}','${otherMentee}',true),('${secondStudent}',null,true);
    insert into public.mentorship_assignments values ('${student}','${mentor}'),('${secondStudent}','${mentor}'),('${student}','${inactive}');
    grant select on public.mentorship_students,public.mentorship_assignments to authenticated;
    create function public.mentorship_role() returns text language sql stable security definer set search_path='' as $$select role from public.mentorship_profiles where user_id=auth.uid() and active$$;
    create function public.mentorship_is_admin() returns boolean language sql stable security definer set search_path='' as $$select coalesce(public.mentorship_role()='admin',false)$$;
    create function public.mentorship_can_access_student(id uuid) returns boolean language sql stable security definer set search_path='' as $$select public.mentorship_is_admin() or exists(select 1 from public.mentorship_students s where s.id=$1 and s.account_id=auth.uid()) or exists(select 1 from public.mentorship_assignments a where a.student_id=$1 and a.mentor_id=auth.uid())$$;
    create function public.mentorship_touch_updated_at() returns trigger language plpgsql set search_path='' as $$begin new.updated_at=clock_timestamp();return new;end$$;`);
  const original=await readFile(new URL('../supabase/mentorship-student-journey-setup.sql',import.meta.url),'utf8');await db.exec(original);
  const plans=await readFile(new URL('../supabase/mentorship-student-plans-setup.sql',import.meta.url),'utf8');await db.exec(plans);
  const migration=await readFile(new URL('../supabase/mentorship-guided-question-setup.sql',import.meta.url),'utf8');await db.exec(migration);await db.exec(migration);
  await as(db,admin);await db.query('insert into public.mentorship_student_questions(track,meeting_number,questions) values($1,1,$2)',['Academics',JSON.stringify(['What will you work on?'])]);
  await as(db,mentee);assert.equal((await db.query('select * from public.mentorship_student_questions')).rows.length,1);await assert.rejects(db.query("insert into public.mentorship_student_questions(track,meeting_number,questions) values('Academics',2,'[\"Bad\"]')"));
  const initial=(await db.query("insert into public.mentorship_guided_notes(student_id,meeting_number,track,answers) values($1,1,'Academics',$2) returning id,updated_at",[student,JSON.stringify({'What will you work on?':'Math'})])).rows[0];
  const originalPlan=(await db.query("insert into public.mentorship_student_plans(student_id,career_primary) values($1,'Engineer') returning updated_at",[student])).rows[0];
  for(const id of [otherMentor,otherMentee,inactive]){await as(db,id);assert.equal((await db.query("update public.mentorship_guided_notes set notes='not allowed' returning id")).rows.length,0);assert.equal((await db.query('select * from public.mentorship_student_questions')).rows.length,id===inactive?0:1);}
  await as(db,otherMentor);await assert.rejects(db.query("insert into public.mentorship_guided_notes(student_id,meeting_number,track) values($1,2,'Academics')",[student]));
  assert.equal((await db.query("update public.mentorship_student_plans set career_primary='Not allowed' returning student_id")).rows.length,0);
  await as(db,mentor);assert.equal((await db.query("update public.mentorship_guided_notes set notes='Shared response' where id=$1 returning notes",[initial.id])).rows[0].notes,'Shared response');
  assert.equal((await db.query("update public.mentorship_student_plans set career_primary='Sound engineer' where student_id=$1 returning career_primary",[student])).rows[0].career_primary,'Sound engineer');
  await assert.rejects(db.query('update public.mentorship_student_plans set student_id=$1 where student_id=$2',[secondStudent,student]));
  await db.query("insert into public.mentorship_student_plans(student_id,career_primary) values($1,'Artist')",[secondStudent]);
  await assert.rejects(db.query('update public.mentorship_guided_notes set student_id=$1 where id=$2',[secondStudent,initial.id]));
  await db.query("insert into public.mentorship_guided_notes(student_id,meeting_number,track) values($1,2,'Academics')",[secondStudent]);
  assert.equal((await db.query("update public.mentorship_student_questions set questions='[\"Changed\"]' returning id")).rows.length,0);
  await as(db,mentee);assert.equal((await db.query("update public.mentorship_guided_notes set notes='stale overwrite' where id=$1 and updated_at=$2 returning id",[initial.id,initial.updated_at])).rows.length,0);assert.equal((await db.query('select notes from public.mentorship_guided_notes where id=$1',[initial.id])).rows[0].notes,'Shared response');
  assert.equal((await db.query("update public.mentorship_student_plans set career_primary='Stale' where student_id=$1 and updated_at=$2 returning student_id",[student,originalPlan.updated_at])).rows.length,0);
  await as(db,admin);assert.equal((await db.query("update public.mentorship_student_questions set questions='[\"New prompt\"]' returning questions")).rows.length,1);
  await db.exec('reset role;set role anon;');await assert.rejects(db.query('select * from public.mentorship_student_questions'));await assert.rejects(db.query('select * from public.mentorship_guided_notes'));
 }finally{await db.close();}
});
