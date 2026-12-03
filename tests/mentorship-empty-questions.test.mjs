import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

test('empty question sets are allowed without removing answers or weakening size/type limits',async()=>{
 const db=new PGlite();try{
  await db.exec(`create table public.mentorship_student_questions(id int primary key,questions jsonb not null constraint mentorship_student_questions_questions_check check(jsonb_typeof(questions)='array' and jsonb_array_length(questions) between 1 and 25 and octet_length(questions::text)<=20000));create table public.mentorship_guided_notes(id int primary key,answers jsonb);insert into public.mentorship_student_questions values(1,'["Old question"]');insert into public.mentorship_guided_notes values(1,'{"Old question":"Saved answer"}');`);
  const migration=await readFile(new URL('../supabase/mentorship-allow-empty-student-questions.sql',import.meta.url),'utf8');await db.exec(migration);await db.exec(migration);
  await db.exec("update public.mentorship_student_questions set questions='[]' where id=1");
  assert.deepEqual((await db.query('select answers from public.mentorship_guided_notes where id=1')).rows[0].answers,{'Old question':'Saved answer'});
  await assert.rejects(db.exec("insert into public.mentorship_student_questions values(2,'{}')"));
  await assert.rejects(db.query('insert into public.mentorship_student_questions values(3,$1)',[JSON.stringify(Array.from({length:26},(_,i)=>`Q${i}`))]));
 }finally{await db.close();}
});

test('students and mentors receive no preset questions when none were configured',async()=>{
 const student=await readFile(new URL('../app/mentorship/StudentJourney.tsx',import.meta.url),'utf8');
 const mentor=await readFile(new URL('../app/mentorship/MentorJourney.tsx',import.meta.url),'utf8');
 const editor=await readFile(new URL('../app/mentorship/StudentQuestionManager.tsx',import.meta.url),'utf8');
 const portal=await readFile(new URL('../app/mentorship/MentorshipPortal.tsx',import.meta.url),'utf8');
 assert.match(student,/\?\.questions\?\?\[\]/);assert.match(mentor,/\?\.questions\?\?\[\]/);
 assert.match(editor,/setDraft\(existing\?\.questions\?\?\[\]\)/);assert.doesNotMatch(editor,/disabled=\{draft\.length<=1\}/);
 assert.match(portal,/label: "Student questions"/);
 assert.match(student,/Earlier responses/);
});
