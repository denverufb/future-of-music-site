"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { getMentorshipClient } from "./client";
import type { Grade, Student } from "./model";
import { gradeSeries, gpaSeries, localDateLabel, type ChartPoint, type GpaReport } from "./mentee-academics";
import styles from "./mentee.module.css";

function today() {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function LineChart({ points, label, minMax, unit }: { points: ChartPoint[]; label: string; minMax: number; unit: string }) {
  if (!points.length) return <div className={styles.chartEmpty}>No entries yet.</div>;
  const width = 400, height = 210, padX = 52, padY = 24;
  const max = Math.max(minMax, ...points.map((point) => point.value));
  const coords = points.map((point, index) => ({ ...point, x: points.length === 1 ? width / 2 : padX + index * (width - padX * 2) / (points.length - 1), y: height - padY - Math.max(0, point.value) / max * (height - padY * 2) }));
  return <div className={styles.chart}>
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={`${label}: ${points.map((point) => `${localDateLabel(point.date)}, ${point.value}${unit}`).join("; ")}`}>
      {[0, .5, 1].map((fraction) => <g key={fraction}><line x1={padX} x2={width-padX} y1={padY + fraction * (height-padY*2)} y2={padY + fraction * (height-padY*2)} className={styles.chartGridLine} /><text x="2" y={padY + fraction * (height-padY*2) + 5} fill="currentColor" fontSize="17">{Number((max * (1 - fraction)).toFixed(1))}{unit}</text></g>)}
      {coords.length > 1 && <polyline className={styles.chartLine} points={coords.map((point) => `${point.x},${point.y}`).join(" ")} />}
      {coords.map((point) => <circle className={styles.chartPoint} key={point.id} cx={point.x} cy={point.y} r="5"><title>{localDateLabel(point.date)}: {point.value}{unit}</title></circle>)}
    </svg>
    <div className={styles.chartDates}><span>{localDateLabel(points[0].date)}</span><span>{points.length > 1 ? localDateLabel(points[points.length - 1].date) : ""}</span></div>
    <details className={styles.chartDetails}><summary>View reported dates and values</summary><table><thead><tr><th>Date reported</th><th>{label}</th></tr></thead><tbody>{points.map((point) => <tr key={point.id}><td>{localDateLabel(point.date)}</td><td>{point.value}{unit}</td></tr>)}</tbody></table></details>
  </div>;
}

function useGpaReports(studentId: string, demo: boolean) {
  const [reports, setReports] = useState<GpaReport[]>(demo ? [
    { id: "gpa-one", student_id: studentId, gpa: 2.6, reported_on: "2026-10-01" },
    { id: "gpa-two", student_id: studentId, gpa: 2.9, reported_on: "2026-11-01" },
    { id: "gpa-three", student_id: studentId, gpa: 3.2, reported_on: "2026-11-30" },
  ] : []);
  const [loading, setLoading] = useState(!demo), [error, setError] = useState("");
  useEffect(() => {
    if (demo) return;
    let mounted = true;
    setLoading(true); setError("");
    void (async () => {
      try {
        const { data, error: issue } = await getMentorshipClient().from("mentorship_gpa_reports").select("id,student_id,gpa,reported_on,created_at").eq("student_id", studentId).order("reported_on");
        if (issue) throw issue;
        if (mounted) setReports((data || []) as GpaReport[]);
      } catch { if (mounted) setError("GPA tracking isn’t available yet. Your grades and other records are unchanged."); }
      finally { if (mounted) setLoading(false); }
    })();
    return () => { mounted = false; };
  }, [studentId, demo]);
  return { reports, setReports, loading, error };
}

export default function StudentAcademics({ student, initialGrades, onGradeSaved, demo = false }: { student: Student; initialGrades: Grade[]; onGradeSaved?: (grade: Grade) => void; demo?: boolean }) {
  const [grades, setGrades] = useState(initialGrades.filter((grade) => grade.student_id === student.id));
  const [subject, setSubject] = useState(""), [gradeCourse, setGradeCourse] = useState("__new"), [showGradeForm, setShowGradeForm] = useState(false), [showGpaForm, setShowGpaForm] = useState(false);
  const [saving, setSaving] = useState(false), [message, setMessage] = useState(""), [error, setError] = useState("");
  const gpa = useGpaReports(student.id, demo);
  useEffect(() => { setGrades(initialGrades.filter((grade) => grade.student_id === student.id)); }, [initialGrades, student.id]);
  const subjects = useMemo(() => [...new Set(grades.map((grade) => grade.subject))].sort((a,b) => a.localeCompare(b)), [grades]);
  const activeSubject = subjects.includes(subject) ? subject : subjects[0] || "";
  const history = gradeSeries(grades, activeSubject), gpaHistory = gpaSeries(gpa.reports);
  const latestGrade = history.at(-1), latestGpa = gpaHistory.at(-1);

  async function addGrade(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget, form = new FormData(element);
    const selected = String(form.get("subject") || ""), course = (selected === "__new" ? String(form.get("new_subject") || "") : selected).trim();
    const letter = String(form.get("letter_grade") || "").trim(), rawPercent = String(form.get("percentage") || "").trim(), rawMissing = String(form.get("missing_assignments") || "").trim(), date = String(form.get("reported_on") || "");
    const percent = rawPercent ? Number(rawPercent) : null, missing = Number(rawMissing);
    if (!course || (!letter && percent === null) || !date || !rawMissing || !Number.isInteger(missing) || missing < 0 || missing > 1000 || (percent !== null && (!Number.isFinite(percent) || percent < 0 || percent > 100))) { setError("Enter a course, grade, reported date, and number of missing assignments."); return; }
    setSaving(true); setError(""); setMessage("");
    try {
      const value = { student_id: student.id, subject: course, letter_grade: letter, percentage: percent, missing_assignments: missing, reported_on: date };
      let saved: Grade;
      if (demo) saved = { ...value, id: `preview-${Date.now()}` };
      else {
        const client = getMentorshipClient();
        const { data: identity, error: authIssue } = await client.auth.getUser();
        if (authIssue || !identity.user) throw new Error("Please sign in again to save your grade.");
        const { data, error: issue } = await client.from("mentorship_grades").insert({ ...value, created_by: identity.user.id }).select("id,student_id,subject,letter_grade,percentage,missing_assignments,reported_on").single();
        if (issue || !data) throw new Error("Couldn’t save your grade. Please try again.");
        saved = data as Grade;
      }
      setGrades((current) => [...current, saved]); onGradeSaved?.(saved); setSubject(course); element.reset(); setShowGradeForm(false);
      setMessage(demo ? "Preview only: this entry won’t be saved." : "Grade saved. Your mentor can see it too.");
    } catch (issue) { setError(issue instanceof Error ? issue.message : "Couldn’t save your grade."); }
    finally { setSaving(false); }
  }

  async function addGpa(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget, form = new FormData(element);
    const raw = String(form.get("gpa") || "").trim(), value = Number(raw), date = String(form.get("reported_on") || "");
    if (!raw || !Number.isFinite(value) || value < 0 || value > 6 || !date) { setError("Enter your reported GPA and the date it was reported."); return; }
    setSaving(true); setError(""); setMessage("");
    try {
      let saved: GpaReport;
      if (demo) saved = { id: `preview-gpa-${Date.now()}`, student_id: student.id, gpa: value, reported_on: date };
      else {
        const { data, error: issue } = await getMentorshipClient().from("mentorship_gpa_reports").insert({ student_id: student.id, gpa: value, reported_on: date }).select("id,student_id,gpa,reported_on,created_at").single();
        if (issue || !data) throw new Error("Couldn’t save your GPA. Please try again.");
        saved = data as GpaReport;
      }
      gpa.setReports((current) => [...current, saved]); element.reset(); setShowGpaForm(false);
      setMessage(demo ? "Preview only: this entry won’t be saved." : "GPA saved. Your mentor can see it too.");
    } catch (issue) { setError(issue instanceof Error ? issue.message : "Couldn’t save your GPA."); }
    finally { setSaving(false); }
  }

  return <section className={styles.academics}>
    <header className={styles.academicHeader}><div><p className={styles.eyebrow}>ACADEMICS</p><h1>My academics</h1><p>{student.school}{student.grade ? ` · Grade ${student.grade}` : ""}</p></div><div className={styles.academicActions}><button type="button" onClick={() => { setShowGradeForm(!showGradeForm); setGradeCourse(activeSubject || "__new"); setShowGpaForm(false); setError(""); }}>{showGradeForm ? "Close" : "+ Log a grade"}</button><button type="button" onClick={() => { setShowGpaForm(!showGpaForm); setShowGradeForm(false); setError(""); }} disabled={gpa.loading || Boolean(gpa.error)}>{showGpaForm ? "Close" : "+ Log GPA"}</button></div></header>
    {error && <p className={styles.error} role="alert">{error}</p>}{message && <p className={styles.success} role="status">{message}</p>}
    {showGradeForm && <form className={`${styles.editor} ${styles.logForm}`} onSubmit={addGrade}><div className={styles.formHeading}><h2>Log a grade</h2><span>Visible to your mentor</span></div><label>Course<select required name="subject" value={gradeCourse} onChange={(event) => setGradeCourse(event.target.value)}>{subjects.map((course) => <option key={course}>{course}</option>)}<option value="__new">Add a new course</option></select></label>{gradeCourse === "__new" && <label>New course name<input name="new_subject" maxLength={160} required /></label>}<div className={styles.inputGrid}><label>Grade (%)<input name="percentage" type="number" min="0" max="100" step="0.01" placeholder="Example: 85" /></label><label>Letter grade<input name="letter_grade" maxLength={12} placeholder="Example: B" /></label><label>Date reported<input name="reported_on" type="date" required defaultValue={today()} /></label><label>Missing assignments<input name="missing_assignments" type="number" min="0" max="1000" step="1" required placeholder="0" /></label></div><small>Enter a percentage, letter grade, or both.</small><button disabled={saving}>{saving ? "Saving…" : "Save grade"}</button></form>}
    {showGpaForm && <form className={`${styles.editor} ${styles.logForm}`} onSubmit={addGpa}><div className={styles.formHeading}><h2>Log GPA</h2><span>Visible to your mentor</span></div><div className={styles.inputGrid}><label>Reported GPA<input name="gpa" type="number" min="0" max="6" step="0.01" required placeholder="Example: 3.2" /></label><label>Date reported<input name="reported_on" type="date" required defaultValue={today()} /></label></div><small>Enter the GPA reported by your school. It is not calculated from the grades above.</small><button disabled={saving}>{saving ? "Saving…" : "Save GPA"}</button></form>}
    <div className={styles.academicStats}><div><span>Latest GPA</span><strong>{latestGpa ? latestGpa.value.toFixed(2) : "—"}</strong><small>{latestGpa ? `Reported ${localDateLabel(latestGpa.date)}` : "No GPA reported"}</small></div><div><span>Courses tracked</span><strong>{subjects.length}</strong><small>Classes with grade entries</small></div><div><span>Latest {activeSubject || "grade"}</span><strong>{latestGrade ? `${latestGrade.value}%` : "—"}</strong><small>{latestGrade ? `Reported ${localDateLabel(latestGrade.date)}` : "No percentage reported"}</small></div></div>
    <div className={styles.academicCharts}><section className={styles.chartPanel}><div className={styles.chartHeading}><div><p className={styles.eyebrow}>GRADE HISTORY</p><h2>Course progress</h2></div><label>Course<select value={activeSubject} onChange={(event) => setSubject(event.target.value)} disabled={!subjects.length}>{subjects.length ? subjects.map((course) => <option key={course}>{course}</option>) : <option value="">No courses yet</option>}</select></label></div><LineChart points={history} label={activeSubject || "Grade"} minMax={100} unit="%" />{activeSubject && !history.length && <p className={styles.chartNote}>Add a percentage to see a chart for this course.</p>}</section>
    <section className={styles.chartPanel}><div className={styles.chartHeading}><div><p className={styles.eyebrow}>GPA HISTORY</p><h2>Reported GPA</h2></div></div>{gpa.error ? <p className={styles.chartNote}>{gpa.error}</p> : <LineChart points={gpaHistory} label="GPA" minMax={4} unit="" />}<p className={styles.chartNote}>GPA values are entered as reported by your school.</p></section></div>
  </section>;
}

export function StudentGpaSummary({ student }: { student: Student }) {
  const { reports, loading, error } = useGpaReports(student.id, false);
  if (loading) return null;
  if (error) return <section className={styles.mentorPlan}><h2>Reported GPA</h2><p>GPA tracking is not available yet.</p></section>;
  const points = gpaSeries(reports), latest = points.at(-1);
  return <section className={styles.mentorPlan}><h2>Reported GPA</h2>{latest ? <><p>{latest.value.toFixed(2)} · reported {localDateLabel(latest.date)}</p><LineChart points={points} label="GPA" minMax={4} unit="" /></> : <p>No GPA has been reported yet.</p>}</section>;
}
