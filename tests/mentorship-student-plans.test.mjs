import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

const owner='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',mentor='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',otherMentor='cccccccc-cccc-4ccc-8ccc-cccccccccccc',mentee='dddddddd-dddd-4ddd-8ddd-dddddddddddd',otherMentee='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',disabled='ffffffff-ffff-4fff-8fff-ffffffffffff',student='11111111-1111-4111-8111-111111111111',otherStudent='22222222-2222-4222-8222-222222222222';
async function as(db,id){await db.exec(`reset role;select set_config('request.jwt.claim.sub','${id}',false);set role authenticated;`);}

test('student plans preserve privacy and can only be edited by the linked active mentee',async()=>{
  const db=new PGlite();try{
    await db.exec(`create role anon; create role authenticated; create schema auth;
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
      grant usage on schema public,auth to authenticated,anon; grant execute on function auth.uid() to authenticated,anon;
      create table public.mentorship_profiles(user_id uuid primary key,role text not null,active boolean not null);
      create table public.mentorship_students(id uuid primary key,account_id uuid,active boolean not null);
      create table public.mentorship_assignments(student_id uuid,mentor_id uuid);
      insert into public.mentorship_profiles values ('${owner}','admin',true),('${mentor}','mentor',true),('${otherMentor}','mentor',true),('${mentee}','mentee',true),('${otherMentee}','mentee',true),('${disabled}','mentee',false);
      insert into public.mentorship_students values ('${student}','${mentee}',true),('${otherStudent}','${otherMentee}',true);
      insert into public.mentorship_assignments values ('${student}','${mentor}');
      grant select on public.mentorship_students,public.mentorship_assignments to authenticated;
      create function public.mentorship_role() returns text language sql stable security definer set search_path='' as $$ select role from public.mentorship_profiles where user_id=auth.uid() and active $$;
      create function public.mentorship_is_admin() returns boolean language sql stable security definer set search_path='' as $$ select coalesce(public.mentorship_role()='admin',false) $$;
      create function public.mentorship_touch_updated_at() returns trigger language plpgsql set search_path='' as $$begin new.updated_at=clock_timestamp();return new;end$$;
    `);
    const sql=await readFile(new URL('../supabase/mentorship-student-plans-setup.sql',import.meta.url),'utf8');await db.exec(sql);await db.exec(sql);
    await as(db,mentee);await db.query('insert into public.mentorship_student_plans(student_id,career_primary,career_primary_pay) values($1,$2,$3)',[student,'Engineer','$30/hour']);
    assert.equal((await db.query('select career_primary from public.mentorship_student_plans')).rows[0].career_primary,'Engineer');
    await assert.rejects(db.query('insert into public.mentorship_student_plans(student_id,career_primary) values($1,$2)',[otherStudent,'Not mine']));
    await as(db,mentor);assert.equal((await db.query('select * from public.mentorship_student_plans')).rows.length,1);assert.equal((await db.query("update public.mentorship_student_plans set career_primary='Changed' returning *")).rows.length,0);
    for(const id of [otherMentor,otherMentee,disabled]){await as(db,id);assert.equal((await db.query('select * from public.mentorship_student_plans')).rows.length,0);}
    await as(db,owner);assert.equal((await db.query('select * from public.mentorship_student_plans')).rows.length,1);assert.equal((await db.query("update public.mentorship_student_plans set career_primary='Changed' returning *")).rows.length,0);
    await as(db,mentee);assert.equal((await db.query("update public.mentorship_student_plans set career_primary='Artist' returning *")).rows[0].career_primary,'Artist');await assert.rejects(db.exec('delete from public.mentorship_student_plans'));
    await db.exec('reset role;set role anon;');await assert.rejects(db.query('select * from public.mentorship_student_plans'));
  }finally{await db.close();}
});
