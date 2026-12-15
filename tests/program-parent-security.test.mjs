import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const owner='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', parent='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', other='cccccccc-cccc-4ccc-8ccc-cccccccccccc', unconfirmed='dddddddd-dddd-4ddd-8ddd-dddddddddddd', coach='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
async function as(db,id) { await db.exec(`reset role; select set_config('request.jwt.claim.sub','${id}',false); set role authenticated;`); }
async function setup() {
  const db=new PGlite();
  await db.exec(`create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema public,auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;insert into auth.users values('${owner}','aereon@fomusic.org',now()),('${parent}','parent@example.invalid',now()),('${other}','other@example.invalid',now()),('${unconfirmed}','unconfirmed@example.invalid',null),('${coach}','coach@example.invalid',now());`);
  for (const f of ['grant-tracker-setup.sql','finance-hub-setup.sql','program-administration-setup.sql','program-short-forms-setup.sql','program-parent-portal-setup.sql','program-parent-portal-setup.sql']) await db.exec(await readFile(new URL('../supabase/'+f,import.meta.url),'utf8'));
  await db.exec(`insert into public.program_members(user_id,display_name,email,active) values('${coach}','Coach','coach@example.invalid',true)`);
  return db;
}
test('parents see only approved child status and eligible published updates; staff access remains isolated',async()=>{
  const db=await setup();try {
    await as(db,owner);
    const sites=(await db.query('select id from public.program_sites order by name limit 2')).rows, site=sites[0].id, otherSite=sites[1].id;
    const student=(await db.query(`insert into public.program_students(name,participant_code,site_id) values('Child One','TEST-1','${site}') returning id`)).rows[0].id;
    const second=(await db.query(`insert into public.program_students(name,participant_code,site_id) values('Child Two','TEST-2','${otherSite}') returning id`)).rows[0].id;
    const payload=JSON.stringify({form_version:2,questions:['a','b','c','d'],ratings:[0,1,0,1],examples:['','','','']});
    await db.query(`insert into public.program_assessments(site_id,student_id,kind,assessed_on,payload) values($1,$2,'pre','2026-01-01',$3)`,[site,student,payload]);
    await db.exec(`insert into public.program_parent_news(title,body,site_id,published) values('All','Public to approved families',null,true),('Local','Local news','${site}',true),('Other site','Not for this family','${otherSite}',true),('Draft','Not yet published',null,false)`);
    await as(db,unconfirmed);await assert.rejects(db.query("select public.program_parent_submit_request('Parent','Child One')"));await assert.rejects(db.query('select public.program_parent_my_data()'));
    await as(db,parent);
    assert.equal((await db.query('select * from public.program_students')).rows.length,0);
    assert.equal((await db.query('select * from public.program_parent_requests')).rows.length,0);
    assert.equal((await db.query('select * from public.program_parent_news')).rows.length,0);
    assert.equal((await db.query('select * from public.finance_transactions')).rows.length,0);
    assert.deepEqual((await db.query('select public.program_parent_my_data() as data')).rows[0].data.students,[]);
    await db.query("select public.program_parent_submit_request('Sample Parent','Child One')");
    await assert.rejects(db.query("select public.program_parent_submit_request('Sample Parent','Child One')"));
    let view=(await db.query('select public.program_parent_my_data() as data')).rows[0].data;
    assert.equal(view.requests[0].status,'pending');assert.deepEqual(view.students,[]);assert.deepEqual(view.news,[]);
    await assert.rejects(db.exec(`insert into public.program_parent_news(title,body) values('Bad','Denied')`));
    await as(db,owner);const request=(await db.query('select id from public.program_parent_requests')).rows[0].id;
    await as(db,parent);await assert.rejects(db.query("select public.program_parent_review($1,$2,'approve')",[request,second]));
    await as(db,coach);await assert.rejects(db.query("select public.program_parent_review($1,$2,'approve')",[request,second]));
    await as(db,owner);await db.query("select public.program_parent_review($1,$2,'approve')",[request,student]);
    await as(db,parent);view=(await db.query('select public.program_parent_my_data() as data')).rows[0].data;
    assert.equal(view.students.length,1);assert.equal(view.students[0].name,'Child One');assert.equal(view.students[0].pre_complete,true);assert.equal(view.students[0].post_complete,false);
    assert.equal('payload' in view.students[0],false);assert.deepEqual(view.news.map(n=>n.title).sort(),['All','Local']);
    await as(db,other);view=(await db.query('select public.program_parent_my_data() as data')).rows[0].data;assert.deepEqual(view.students,[]);assert.deepEqual(view.news,[]);
    await as(db,owner);await db.query("select public.program_parent_review($1,null,'revoke')",[request]);
    await as(db,parent);view=(await db.query('select public.program_parent_my_data() as data')).rows[0].data;assert.deepEqual(view.students,[]);assert.deepEqual(view.news,[]);
    await db.exec('reset role;set role anon');await assert.rejects(db.query('select public.program_parent_my_data()'));
  } finally { await db.close(); }
});
