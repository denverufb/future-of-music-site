import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('site management preserves records and is restricted to the owner', async () => {
  const ui = await readFile(new URL('../app/grant-tracker/ProgramWorkspace.tsx', import.meta.url), 'utf8');
  const setup = await readFile(new URL('../supabase/program-sites-archive-setup.sql', import.meta.url), 'utf8');
  const permissions = await readFile(new URL('../supabase/program-administration-setup.sql', import.meta.url), 'utf8');
  assert.match(ui, /view==='sites'&&isOwner/);
  assert.match(ui, /from\('program_sites'\)\.insert\(\{name,program\}\)/);
  assert.match(ui, /from\('program_sites'\)\.update\(\{active\}\)/);
  assert.doesNotMatch(ui, /from\('program_sites'\)\.delete\(/);
  assert.match(ui, /s\.active!==false\|\|s\.id===studentEditor\.student\?\.site_id/);
  assert.match(setup, /add column if not exists active boolean not null default true/i);
  assert.match(permissions, /program_owner_write[\s\S]*program_is_owner\(\)/);
});
