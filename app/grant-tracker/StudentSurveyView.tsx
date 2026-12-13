"use client";

import { useState, type FormEvent } from "react";
import { getClient } from "./client";
import { todayInChicago } from "./model";
import { emptyAssessment, feedbackStatements, type Assessment, type Site, type Student } from "./program-model";
import styles from "./student-surveys.module.css";

export const coachQuestions = [
  "Did Coach Jeremiah explain things in a way you understood?",
  "Did Coach Jeremiah make you feel respected and comfortable asking questions?",
  "Did Coach Jeremiah help you when you needed support?",
  "Did Coach Jeremiah encourage you to participate and work with others?",
];
type Survey = "pre" | "post" | "teacher" | "coach";

export default function StudentSurveyView({ sites, students, assessments, surveyQuestions, onClose }: {
  sites: Site[]; students: Student[]; assessments: Assessment[]; surveyQuestions: string[]; onClose: () => void;
}) {
  const [siteId, setSiteId] = useState("");
  const [studentId, setStudentId] = useState("");
  const [selected, setSelected] = useState<Survey | null>(null);
  const [ratings, setRatings] = useState<(number | null)[]>([null, null, null, null]);
  const [completed, setCompleted] = useState<Survey[]>([]);
  const [localCompleted, setLocalCompleted] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const person = students.find(student => student.id === studentId && student.active);
  const options = students.filter(student => student.active && student.site_id === siteId).sort((a, b) => a.name.localeCompare(b.name));
  const done = (kind: "pre" | "post") => assessments.some(a => a.student_id === studentId && a.kind === kind && a.payload.form_version === 2) || localCompleted.includes(`${studentId}:${kind}`);
  const questions = selected === "coach" ? coachQuestions : selected === "teacher" ? feedbackStatements : surveyQuestions;

  function resetPerson() { setStudentId(""); setSelected(null); setRatings([null, null, null, null]); setCompleted([]); setNotice(""); setError(""); }
  function start(kind: Survey) { setSelected(kind); setRatings([null, null, null, null]); setNotice(""); setError(""); }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!person || !selected || busy || ratings.some(value => value === null)) return;
    setBusy(true); setError("");
    try {
      if (selected === "pre" || selected === "post") {
        const check = await getClient().from("program_assessments").select("id").eq("student_id", person.id).eq("kind", selected).contains("payload", { form_version: 2 }).limit(1);
        if (check.error) throw check.error;
        if (check.data?.length) { setLocalCompleted(current => [...current, `${person.id}:${selected}`]); throw new Error("This survey has already been completed. Please choose another."); }
        const payload = { ...emptyAssessment(selected, surveyQuestions), ratings };
        const result = await getClient().from("program_assessments").insert({ site_id: person.site_id, student_id: person.id, kind: selected, assessed_on: todayInChicago(), payload });
        if (result.error) throw result.error;
        setLocalCompleted(current => [...current, `${person.id}:${selected}`]);
      } else {
        const result = await getClient().from("program_feedback").insert({ site_id: person.site_id, ratings, comment: "", form_version: 2, target: selected === "coach" ? "coach_jeremiah" : "dj_teacher" });
        if (result.error) throw result.error;
        setCompleted(current => [...current, selected]);
      }
      setSelected(null); setRatings([null, null, null, null]); setNotice("Thank you! Your answers were submitted.");
    } catch (issue) {
      setError((issue as {message?: string}).message || "We couldn't save your answers. Please ask a coach for help.");
    } finally { setBusy(false); }
  }

  return <div className={styles.screen} role="dialog" aria-modal="true" aria-label="Student survey view">
    <header className={styles.header}><strong>Future of Music <span>Student surveys</span></strong><button type="button" disabled={busy} onClick={() => { if (!selected || !ratings.some(value => value !== null) || window.confirm("Leave without submitting these answers?")) onClose(); }}>Exit student view</button></header>
    <main className={styles.main}>
      {!person ? <section className={styles.welcome}>
        <p className={styles.kicker}>YOUR VOICE MATTERS</p><h1>Let’s get started.</h1>
        <p>Choose your program site and name to see your surveys.</p>
        <label>Program site<select value={siteId} onChange={event => { setSiteId(event.target.value); resetPerson(); }}><option value="">Choose your site</option>{sites.filter(site => site.active !== false).map(site => <option key={site.id} value={site.id}>{site.name} · {site.program}</option>)}</select></label>
        {siteId && <label>Your name<select value={studentId} onChange={event => { setStudentId(event.target.value); setSelected(null); setCompleted([]); setNotice(""); setError(""); }}><option value="">Choose your name</option>{options.map(student => <option key={student.id} value={student.id}>{student.name}</option>)}</select></label>}
        {siteId && !options.length && <p>No students are listed at this site yet. Ask a coach for help.</p>}
      </section> : selected ? <section className={styles.form}>
        <button className={styles.back} type="button" disabled={busy} onClick={() => { setSelected(null); setError(""); }}>Back to surveys</button>
        <p className={styles.kicker}>FOUR QUICK QUESTIONS</p>
        <h1>{selected === "pre" ? "Before the program" : selected === "post" ? "After the program" : selected === "teacher" ? "DJ teacher feedback" : "Coach Jeremiah feedback"}</h1>
        <p>{selected === "teacher" || selected === "coach" ? "Your feedback is saved without your name." : `Survey for ${person.name}`}</p>
        {error && <p role="alert" className={styles.error}>{error}</p>}
        <form onSubmit={event => void submit(event)}>
          {questions.map((question, index) => <fieldset className={styles.question} key={index}><legend><span>{index + 1}</span>{question}</legend><div>{["No", "Yes"].map((choice, value) => <label key={choice} data-selected={ratings[index] === value}><input type="radio" name={`response-${index}`} required checked={ratings[index] === value} onChange={() => setRatings(old => old.map((item, i) => i === index ? value : item))}/>{choice}</label>)}</div></fieldset>)}
          <button className={styles.primary} disabled={busy || ratings.some(value => value === null)}>{busy ? "Submitting…" : "Submit answers"}</button>
        </form>
      </section> : <section className={styles.dashboard}>
        <p className={styles.kicker}>STUDENT SURVEYS</p><h1>Hi, {person.name.split(" ")[0]}.</h1><p>Choose a survey to get started.</p>
        {notice && <p role="status" className={styles.notice}>{notice}</p>}{error && <p role="alert" className={styles.error}>{error}</p>}
        <div className={styles.cards}>{([
          ["pre", "Before the program", "Pre-program survey", done("pre")],
          ["post", "After the program", "Post-program survey", done("post")],
          ["teacher", "DJ teacher feedback", "Tell us about your DJ teacher", completed.includes("teacher")],
          ["coach", "Coach Jeremiah feedback", "Tell us about your teaching assistant", completed.includes("coach")],
        ] as [Survey, string, string, boolean][]).map(([kind, title, subtitle, isDone]) => <button key={kind} type="button" disabled={isDone} onClick={() => start(kind)}><span>{isDone ? "COMPLETED" : "READY"}</span><strong>{title}</strong><small>{subtitle}</small><b>{isDone ? "Submitted" : "Start survey"}</b></button>)}</div>
        <button className={styles.back} type="button" onClick={resetPerson}>Finished? Choose another student</button>
      </section>}
      <footer>Coach-supervised student view · Staff feedback is not saved with a student name, so completion is remembered only during this session.</footer>
    </main>
  </div>;
}
