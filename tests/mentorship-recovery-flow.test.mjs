import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createRecoveryFlow,isRecoveryHash} from '../app/mentorship/password-recovery.ts';

const session={user:{id:'student'},access_token:'recovery-token'};

test('recovery and invitation links require the password setup screen',()=>{
  const recovery=createRecoveryFlow('#access_token=recovery-token&type=recovery');
  assert.equal(recovery.shouldPrompt('PASSWORD_RECOVERY',session,null),true);
  assert.equal(recovery.shouldPrompt('RESTORE',session,null),true);
  const invite=createRecoveryFlow('#access_token=recovery-token&type=invite');
  assert.equal(invite.shouldPrompt('SIGNED_IN',session,null),true);
  assert.equal(invite.shouldPrompt('SIGNED_IN',{...session,access_token:'other'},null),false);
});

test('a remembered unfinished reset belongs only to the same user',()=>{
  const flow=createRecoveryFlow('');
  assert.equal(flow.shouldPrompt('RESTORE',session,'student'),true);
  assert.equal(flow.shouldPrompt('INITIAL_SESSION',session,'student'),true);
  assert.equal(flow.shouldPrompt('RESTORE',session,'someone-else'),false);
  assert.equal(flow.shouldPrompt('SIGNED_IN',session,'student'),false);
  assert.equal(flow.shouldPrompt('RESTORE',null,'student'),false);
});

test('completion blocks delayed recovery and session callbacks from reopening setup',()=>{
  const flow=createRecoveryFlow('#access_token=recovery-token&type=recovery');
  assert.equal(flow.shouldPrompt('PASSWORD_RECOVERY',session,null),true);
  flow.finish();
  for (const event of ['PASSWORD_RECOVERY','SIGNED_IN','USER_UPDATED','RESTORE','INITIAL_SESSION']) assert.equal(flow.shouldPrompt(event,session,'student'),false);
});

test('only invite and recovery hashes are removed after setup',()=>{
  assert.equal(isRecoveryHash('#access_token=secret&type=recovery'),true);
  assert.equal(isRecoveryHash('#access_token=secret&type=invite'),true);
  assert.equal(isRecoveryHash('#section=goals'),false);
});

test('the escape route signs out locally and setup is finished only after password update succeeds',async()=>{
  const portal=await readFile(new URL('../app/mentorship/MentorshipPortal.tsx',import.meta.url),'utf8');
  assert.match(portal,/auth\.signOut\(\{ scope: "local" \}\)/);
  assert.match(portal,/Already set your password\? Back to sign in/);
  assert.match(portal,/authRevision !== restoreRevision/);
  assert.match(portal,/auth\.updateUser\(\{ password \}\)[\s\S]*?if \(issue\) throw issue;\s*onComplete\(\)/);
});
