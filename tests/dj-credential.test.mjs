import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('DJ program distinguishes completion from evaluated certification', async () => {
  const page = await readFile(new URL('../app/programs/dj/page.tsx', import.meta.url), 'utf8');
  const home = await readFile(new URL('../app/page.tsx', import.meta.url), 'utf8');
  assert.match(home, /200\+<\/strong><span>young people served/);
  assert.match(page, /200\+<\/strong><span>Youth served/);
  assert.match(page, /Certificate of completion/);
  assert.match(page, /Learn to DJ and earn a certificate/);
  assert.match(page, /Complete the DJ program to receive a certificate of completion/);
  assert.match(home, /Students who complete the program receive a certificate of completion/);
  assert.match(page, /Future of Music Certified DJ/);
  assert.match(page, /evaluation by professional DJs/);
  assert.match(page, /does not automatically qualify/);
  assert.match(page, /not an industry-issued or independently accredited certification/);
});
