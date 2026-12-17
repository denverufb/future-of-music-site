import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

test('showcases are private to active program staff and preserve authorship',async()=>{
  const db=new PGlite();
  const owner='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',coach='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',outsider='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  try{
    await db.exec(`create role anon; create role authenticated; create schema auth; create table auth.users(id uuid primary key); insert into auth.users values('${owner}'),('${coach}'),('${outsider}'); create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$; grant usage on schema public,auth to authenticated,anon; grant execute on function auth.uid() to authenticated,anon; create table public.program_sites(id uuid primary key); create function public.program_has_access() returns boolean language sql stable as $$select auth.uid() in ('${owner}'::uuid,'${coach}'::uuid)$$;`);
    const sql=await readFile(new URL('../supabase/program-showcase-planner.sql',import.meta.url),'utf8');await db.exec(sql);await db.exec(sql);
    const as=async id=>db.exec(`reset role; select set_config('request.jwt.claim.sub','${id}',false); set role authenticated;`);
    await as(owner);const inserted=(await db.query(`insert into public.program_showcases(title,event_date,segments) values('Example showcase','2026-12-17','[]') returning *`)).rows[0];
    await as(coach);assert.equal((await db.query('select * from public.program_showcases')).rows.length,1);
    const updated=(await db.query(`update public.program_showcases set title='Updated',created_by='${coach}',source_key='changed' where id='${inserted.id}' returning *`)).rows[0];assert.equal(updated.created_by,owner);assert.equal(updated.source_key,null);assert.notEqual(updated.updated_at.valueOf(),inserted.updated_at.valueOf());
    await assert.rejects(db.exec(`delete from public.program_showcases`));
    await as(outsider);assert.equal((await db.query('select * from public.program_showcases')).rows.length,0);assert.equal((await db.query(`update public.program_showcases set title='No' returning *`)).rows.length,0);await assert.rejects(db.exec(`insert into public.program_showcases(title,event_date) values('No','2026-12-17')`));
    await db.exec('reset role;set role anon');await assert.rejects(db.query('select * from public.program_showcases'));
  }finally{await db.close();}
});
