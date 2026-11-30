import test from 'node:test';
import assert from 'node:assert/strict';
import {emptyAssessment,validateAssessment,programSummary,evaluationComplete,questionsFor,optionsFor,timeEntryHours,hoursLabel,moneyLabel,weekStart} from '../app/grant-tracker/program-model.ts';
test('short forms use four yes/no questions and preserve legacy scales',()=>{
  for(const [kind,count] of [['pre',4],['post',4],['skills',4],['feedback',4]]){
    const p=emptyAssessment(kind);assert.equal(questionsFor(kind).length,count);assert.equal(p.ratings.length,count);assert.ok(validateAssessment(kind,p));
    p.ratings.fill(0);p.artist='Example';p.reviewer='Reviewer';assert.equal(validateAssessment(kind,p),'');
    p.ratings[0]=null;assert.ok(validateAssessment(kind,p));
  }
  assert.deepEqual(optionsFor('pre'),['No','Yes']);
  assert.equal(optionsFor('dj_review',true)[0],'Not observed');
  const old={...emptyAssessment('pre'),form_version:undefined,ratings:Array(12).fill(2),examples:Array(12).fill('')};
  assert.equal(validateAssessment('pre',old),'');
  const invalid=emptyAssessment('pre');invalid.questions=['one'];invalid.ratings=[1];invalid.examples=[''];assert.ok(validateAssessment('pre',invalid));
});
test('only fully recorded weeks count; inactive students are excluded',()=>{
  const students=[{id:'a',active:true,survey_completed:true},{id:'b',active:true,survey_completed:false},{id:'c',active:false,survey_completed:true}];
  const valid={engagement:'Engaged',evaluator_role:'Program Coach',initials:'AB'};
  assert.equal(evaluationComplete({...valid,engagement:''}),false);
  assert.equal(evaluationComplete({engagement:'Slightly Engaged'}),true);
  const evaluations=[1,2,3,4].map(week=>({...valid,student_id:'a',week}));evaluations.push({...valid,student_id:'b',week:1,engagement:''},{...valid,student_id:'c',week:1});
  assert.deepEqual(programSummary(students,evaluations),{students:2,evaluations:4,expected:8,allFour:1,surveyCompleted:1,drafts:1});
});
test('time entries calculate simple clocked hours without treating an open shift as paid time',()=>{
  const shift={clock_in:'2026-11-09T15:00:00.000Z',clock_out:'2026-11-09T18:30:00.000Z'};
  assert.equal(timeEntryHours(shift),3.5);
  assert.equal(timeEntryHours({...shift,clock_out:null}),0);
  assert.equal(hoursLabel(2.5),'2.50 hrs');
  assert.equal(moneyLabel(1250),'$12.50');
  assert.equal(weekStart('2026-11-12'),'2026-11-09');
});
