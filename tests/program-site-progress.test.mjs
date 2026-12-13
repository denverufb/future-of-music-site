import test from 'node:test';
import assert from 'node:assert/strict';
import { siteSurveyProgress } from '../app/grant-tracker/program-progress.ts';

const students = [
  { id: 'a', name: 'Ava', site_id: 'north', active: true },
  { id: 'b', name: 'Ben', site_id: 'north', active: true },
  { id: 'c', name: 'Cora', site_id: 'north', active: false },
  { id: 'd', name: 'Dee', site_id: 'south', active: true },
];
const row = (student_id, kind, form_version = 2) => ({ student_id, kind, payload: { form_version } });

test('site progress counts active students once and excludes old survey versions', () => {
  const result = siteSurveyProgress('north', students, [
    row('a', 'pre'), row('a', 'pre'), row('a', 'post'), row('a', 'skills'),
    row('b', 'post', 1), row('b', 'skills'), row('c', 'pre'), row('d', 'post'),
  ]);
  assert.equal(result.total, 2);
  assert.equal(result.pre, 1);
  assert.equal(result.post, 1);
  assert.equal(result.skills, 2);
  assert.equal(result.needSurveys, 1);
  assert.deepEqual(result.roster.map(r => [r.student.name, r.pre, r.post, r.skills]), [
    ['Ava', true, true, true], ['Ben', false, false, true],
  ]);
});

test('a site with no active students has empty, zero totals', () => {
  const result = siteSurveyProgress('empty', students, []);
  assert.deepEqual(result, { roster: [], total: 0, pre: 0, post: 0, skills: 0, needSurveys: 0 });
});
