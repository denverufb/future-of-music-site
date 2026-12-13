import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('student surveys distinguish completion from anonymous staff feedback', async () => {
  const ui = await readFile(new URL('../app/grant-tracker/StudentSurveyView.tsx', import.meta.url), 'utf8');
  const workspace = await readFile(new URL('../app/grant-tracker/ProgramWorkspace.tsx', import.meta.url), 'utf8');
  const migration = await readFile(new URL('../supabase/program-student-feedback-targets.sql', import.meta.url), 'utf8');
  assert.match(ui, /student\.site_id === siteId/);
  assert.match(ui, /a\.student_id === studentId && a\.kind === kind && a\.payload\.form_version === 2/);
  assert.match(ui, /\.contains\("payload", \{ form_version: 2 \}\)/);
  assert.match(ui, /student_id: person\.id/);
  assert.match(ui, /from\("program_feedback"\)\.insert\(\{ site_id: person\.site_id, ratings, comment: "", form_version: 2, target:/);
  assert.match(ui, /Your feedback is saved without your name/);
  assert.match(workspace, /coachFeedbackForScope/);
  assert.doesNotMatch(workspace, /program_evaluations|Weekly evaluations|Weekly check-ins|Export weekly evaluations/);
  assert.match(migration, /default 'dj_teacher'/);
  assert.doesNotMatch(migration, /delete\s+from|drop\s+table/i);
});

test('public mentor role and private application inbox are removed', async () => {
  const team = await readFile(new URL('../app/team/page.tsx', import.meta.url), 'utf8');
  const hub = await readFile(new URL('../app/grant-tracker/GrantTracker.tsx', import.meta.url), 'utf8');
  assert.doesNotMatch(team, /YouthDevelopmentMentorApplication|mentor-role-title/);
  assert.doesNotMatch(hub, /MentorApplications/);
});
