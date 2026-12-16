import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

const owner='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',partner='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',other='cccccccc-cccc-4ccc-8ccc-cccccccccccc',unconfirmed='dddddddd-dddd-4ddd-8ddd-dddddddddddd',coach='eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
async function as(db,id){await db.exec(`reset role;select set_config('request.jwt.claim.sub','${id}',false);set role authenticated;`);}
test('partner access is approved, site-scoped and separate from survey and finance data',async()=>{
 const db=new PGlite();try{
  await db.exec(`create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema public,auth to anon,authenticated;grant execute on function auth.uid() to anon,authenticated;insert into auth.users values('${owner}','aereon@fomusic.org',now()),('${partner}','partner@example.invalid',now()),('${other}','other@example.invalid',now()),('${unconfirmed}','unconfirmed@example.invalid',null),('${coach}','coach@example.invalid',now());`);
  for(const f of ['grant-tracker-setup.sql','finance-hub-setup.sql','program-administration-setup.sql','program-sites-archive-setup.sql','program-short-forms-setup.sql','program-family-partner-setup.sql','program-update-photos-setup.sql','program-update-photos-setup.sql'])await db.exec(await readFile(new URL('../supabase/'+f,import.meta.url),'utf8'));
  await db.exec(`insert into public.program_members(user_id,display_name,email,active) values('${coach}','Coach','coach@example.invalid',true)`);
  await as(db,owner);const sites=(await db.query('select id from public.program_sites order by name limit 2')).rows;const site=sites[0].id,otherSite=sites[1].id;
  const a=(await db.query("insert into public.program_students(name,participant_code,site_id) values('Student A','PARTNER-A',$1) returning id",[site])).rows[0].id;
  const b=(await db.query("insert into public.program_students(name,participant_code,site_id) values('Student B','PARTNER-B',$1) returning id",[otherSite])).rows[0].id;
  const opp=(await db.query("insert into public.program_partner_opportunities(title,description,published,registration_open,site_id,image_data,image_alt) values('Advanced','Description',true,true,$1,'data:image/jpeg;base64,YWJj','A class') returning id",[site])).rows[0].id;
  await db.query("insert into public.program_partner_opportunities(title,description,published,registration_open,site_id) values('Other site','Description',true,true,$1),('Draft','Hidden',false,true,$2)",[otherSite,site]);
  await db.query("insert into public.program_parent_news(title,body,site_id,published,audience,image_data,image_alt) values('Site news','Update',$1,true,'both','data:image/jpeg;base64,YWJj','Students in class'),('Other news','Update',$2,true,'both','',''),('Draft','Hidden',null,false,'both','',''),('Family only','Private to families',$1,true,'families','data:image/jpeg;base64,YWJj','Family photo')",[site,otherSite]);
  await as(db,unconfirmed);await assert.rejects(db.query("select public.program_partner_request_access('Person','School')"));await assert.rejects(db.query('select public.program_partner_my_data()'));
  await as(db,partner);for(const table of ['program_students','program_assessments','finance_transactions','program_partner_requests','program_partner_submissions','program_partner_opportunities'])assert.equal((await db.query(`select * from public.${table}`)).rows.length,0);
  await db.query("select public.program_partner_request_access('Pat Partner','Sample School')");let view=(await db.query('select public.program_partner_my_data() as data')).rows[0].data;assert.deepEqual(view.sites,[]);assert.deepEqual(view.students,[]);assert.deepEqual(view.news,[]);
  await as(db,owner);const req=(await db.query('select id from public.program_partner_requests')).rows[0].id;
  await as(db,coach);await assert.rejects(db.query("select public.program_partner_review_access($1,$2,'approve')",[req,site]));
  await as(db,partner);await assert.rejects(db.query("select public.program_partner_review_access($1,$2,'approve')",[req,site]));
  await as(db,owner);await db.query("select public.program_partner_review_access($1,$2,'approve')",[req,site]);
  await as(db,partner);view=(await db.query('select public.program_partner_my_data() as data')).rows[0].data;assert.deepEqual(view.students.map(x=>x.name),['Student A']);assert.deepEqual(view.opportunities.map(x=>x.title),['Advanced']);assert.deepEqual(view.news.map(x=>x.title),['Site news']);assert.equal(view.news[0].image_alt,'Students in class');assert.equal(view.opportunities[0].image_data,'data:image/jpeg;base64,YWJj');
  assert.equal((await db.query('select * from public.program_students')).rows.length,0);assert.equal((await db.query('select * from public.program_assessments')).rows.length,0);assert.equal((await db.query('select * from public.finance_transactions')).rows.length,0);
  await assert.rejects(db.query("select public.program_partner_submit($1,'student',$2)",[otherSite,{name:'Intruder'}]));
  await assert.rejects(db.query("select public.program_partner_submit($1,'enrollment','{}',$2,$3)",[site,b,opp]));
  await db.query("select public.program_partner_submit($1,'enrollment','{}',$2,$3)",[site,a,opp]);await assert.rejects(db.query("select public.program_partner_submit($1,'enrollment','{}',$2,$3)",[site,a,opp]));
  await db.query("select public.program_partner_submit($1,'student',$2)",[site,{name:'Student New'}]);await db.query("select public.program_partner_submit($1,'session',$2)",[site,{topic:'DJ class',date:'2026-12-20',count:'10'}]);
  await as(db,owner);const submitted=(await db.query("select id from public.program_partner_submissions where kind='student'")).rows[0].id;
  await as(db,partner);await assert.rejects(db.query("select public.program_partner_review_submission($1,'approved','')",[submitted]));
  await as(db,owner);await db.query("select public.program_partner_review_submission($1,'approved','')",[submitted]);assert.equal((await db.query("select count(*)::int as n from public.program_students where name='Student New'")).rows[0].n,1);await assert.rejects(db.query("select public.program_partner_review_submission($1,'approved','')",[submitted]));
  await db.query("select public.program_partner_review_access($1,null,'revoke')",[req]);await as(db,partner);view=(await db.query('select public.program_partner_my_data() as data')).rows[0].data;assert.deepEqual(view.students,[]);assert.deepEqual(view.submissions,[]);assert.deepEqual(view.news,[]);await assert.rejects(db.query("select public.program_partner_submit($1,'student',$2)",[site,{name:'No access'}]));
  await as(db,other);assert.deepEqual((await db.query('select public.program_partner_my_data() as data')).rows[0].data.students,[]);await db.query("select public.program_parent_submit_request('Family Member','Student A')");await as(db,owner);const parentRequest=(await db.query('select id from public.program_parent_requests')).rows[0].id;await db.query("select public.program_parent_review($1,$2,'approve')",[parentRequest,a]);await as(db,other);const family=(await db.query('select public.program_parent_my_data() as data')).rows[0].data;assert.deepEqual(family.news.map(n=>n.title).sort(),['Family only','Site news']);assert.equal(family.news.find(n=>n.title==='Family only').image_alt,'Family photo');
  await db.exec('reset role;set role anon');await assert.rejects(db.query('select public.program_partner_my_data()'));
 }finally{await db.close();}
});
