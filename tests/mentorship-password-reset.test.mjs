import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import ts from 'typescript';

const source=await readFile(new URL('../supabase/functions/reset-mentorship-password/index.ts',import.meta.url),'utf8');
const compiled=ts.transpileModule(source.replace(/^import .*\n/m,''),{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}}).outputText;
const studentId='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',accountId='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
async function invoke({actorRole='admin',actorActive=true,verified=true,studentActive=true,linked=true,profileRole='mentee',profileActive=true,financial=false,staff=false,emailMatches=true,wrongLinkUser=false,origin='https://fomusic.org'}={}) {
  let handler,generated=0;
  const admin={auth:{getUser:async()=>({data:{user:verified?{id:'actor'}:null},error:null}),admin:{getUserById:async()=>({data:{user:{id:accountId,email:'mentee@example.invalid'}},error:null}),generateLink:async()=>{generated++;return {data:{user:{id:wrongLinkUser?'wrong':accountId},properties:{action_link:'https://example.invalid/private-reset'}}};}}},from(table){let id;return {select(){return this;},eq(_k,v){id=v;return this;},async maybeSingle(){if(table==='mentorship_students')return {data:{active:studentActive,account_id:linked?accountId:null},error:null};if(table==='mentorship_profiles'&&id==='actor')return {data:{role:actorRole,active:actorActive},error:null};if(table==='mentorship_profiles')return {data:{user_id:accountId,email:emailMatches?'mentee@example.invalid':'other@example.invalid',role:profileRole,active:profileActive},error:null};return {data:(table==='grant_members'?financial:staff)?{user_id:accountId}:null,error:null};}};}};
  vm.runInNewContext(compiled,{Response,createClient:()=>admin,Deno:{env:{get:()=> 'server-only'},serve:f=>{handler=f;}}});
  const response=await handler(new Request('https://example.invalid/function',{method:'POST',headers:{Origin:origin,Authorization:'Bearer valid'},body:JSON.stringify({action:'reset-mentee-password',student_id:studentId})}));
  return {status:response.status,generated,body:await response.json()};
}
test('only a verified active mentorship administrator can create a reset link',async()=>{
  for(const options of [{verified:false},{actorRole:'mentor'},{actorActive:false},{origin:'https://untrusted.invalid'}]){const result=await invoke(options);assert.ok([401,403].includes(result.status));assert.equal(result.generated,0);}
});
test('reset requires an active linked mentee and excludes staff and financial accounts',async()=>{
  for(const options of [{studentActive:false},{linked:false},{profileRole:'admin'},{profileActive:false},{financial:true},{staff:true},{emailMatches:false}]){const result=await invoke(options);assert.ok(result.status>=400);assert.equal(result.generated,0);}
});
test('reset is generated only for the selected account and is not returned for another user',async()=>{
  const valid=await invoke();assert.equal(valid.status,200);assert.equal(valid.generated,1);assert.ok(valid.body.reset_url);
  const wrong=await invoke({wrongLinkUser:true});assert.equal(wrong.status,500);assert.equal(wrong.body.reset_url,undefined);
});
