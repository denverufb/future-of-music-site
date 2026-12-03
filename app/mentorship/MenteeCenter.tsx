"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { getMentorshipClient } from "./client";
import { displayDate, displayTime, type Goal, type Grade, type Meeting, type Student } from "./model";
import StudentAcademics from "./StudentAcademics";
import styles from "./mentee.module.css";

type Plan = {
  student_id: string; strengths: string; growth_focus: string;
  career_primary: string; career_primary_pay: string;
  career_alternative_one: string; career_alternative_one_pay: string;
  career_alternative_two: string; career_alternative_two_pay: string;
  business_idea: string; business_next_step: string; updated_at: string;
};
type PlanFields = Omit<Plan, "student_id" | "updated_at">;
type Page = "today" | "growth" | "academics" | "career" | "business";
const labels: Record<Page, string> = { today: "Today", growth: "Personal growth", academics: "Academics", career: "College & career", business: "Business planning" };
const blankFields: PlanFields = { strengths: "", growth_focus: "", career_primary: "", career_primary_pay: "", career_alternative_one: "", career_alternative_one_pay: "", career_alternative_two: "", career_alternative_two_pay: "", business_idea: "", business_next_step: "" };
const columns = "student_id,strengths,growth_focus,career_primary,career_primary_pay,career_alternative_one,career_alternative_one_pay,career_alternative_two,career_alternative_two_pay,business_idea,business_next_step,updated_at";

function useStudentPlan(studentId: string, demo = false) {
  const [plan, setPlan] = useState<Plan | null>(null);
  const [draft, setDraft] = useState<PlanFields>(blankFields);
  const [loading, setLoading] = useState(true);
  const [available, setAvailable] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    let active = true;
    setLoading(true); setAvailable(false); setError(""); setPlan(null); setDraft(blankFields);
    if (demo) { setAvailable(true); setLoading(false); return () => { active = false; }; }
    void (async () => {
      try {
        const { data, error: issue } = await getMentorshipClient().from("mentorship_student_plans").select(columns).eq("student_id", studentId).maybeSingle();
        if (issue) throw issue;
        if (!active) return;
        setAvailable(true); if (data) { const row = data as Plan; setPlan(row); setDraft({ ...blankFields, ...row }); }
      } catch { if (active) setError("Your planning space isn’t available right now. Your existing grades and goals are safe."); }
      finally { if (active) setLoading(false); }
    })();
    return () => { active = false; };
  }, [studentId, demo]);
  function update(field: keyof PlanFields, value: string) { setDraft((current) => ({ ...current, [field]: value })); setMessage(""); }
  async function save(event: FormEvent<HTMLFormElement>, fields: (keyof PlanFields)[]) {
    event.preventDefault(); setSaving(true); setError(""); setMessage("");
    if (demo) { setMessage("Preview only—no information was saved."); setSaving(false); return; }
    try {
      const values = Object.fromEntries(fields.map((field) => [field, draft[field].trim()]));
      const query = plan
        ? getMentorshipClient().from("mentorship_student_plans").update(values).eq("student_id", studentId).eq("updated_at", plan.updated_at)
        : getMentorshipClient().from("mentorship_student_plans").insert({ student_id: studentId, ...values });
      const { data, error: issue } = await query.select(columns).maybeSingle();
      if (issue) throw issue;
      if (!data) throw new Error("This plan changed somewhere else. Refresh before saving again.");
      setPlan(data as Plan); setMessage("Saved. You can talk about this with your mentor.");
    } catch (issue) { setError(issue instanceof Error ? issue.message : "Couldn’t save your plan. Please try again."); }
    finally { setSaving(false); }
  }
  return { plan, draft, loading, available, error, message, saving, update, save };
}

function mostRecentGoal(goals: Goal[], studentId: string, meetingGoal?: { text: string; when: string } | null) {
  const candidates = goals.filter((goal) => goal.student_id === studentId && goal.status === "active").map((goal) => ({ text: goal.title, when: goal.updated_at }));
  if (meetingGoal?.text) candidates.push(meetingGoal);
  return candidates.sort((a, b) => b.when.localeCompare(a.when))[0]?.text || "";
}

export default function MenteeCenter({ student, meetings, grades, goals, latestMeetingGoal, onSignOut, demo = false }: { student: Student; meetings: Meeting[]; grades: Grade[]; goals: Goal[]; latestMeetingGoal?: { text: string; when: string } | null; onSignOut: () => void; demo?: boolean }) {
  const [page, setPage] = useState<Page>("today");
  const [sharedGoals, setSharedGoals] = useState(goals);
  const [studentGrades, setStudentGrades] = useState(grades);
  const [goalFormOpen, setGoalFormOpen] = useState(false), [goalBusy, setGoalBusy] = useState(false), [goalMessage, setGoalMessage] = useState(""), [goalError, setGoalError] = useState("");
  useEffect(() => { setSharedGoals(goals); }, [goals]);
  useEffect(() => { setStudentGrades(grades); }, [grades]);
  const planning = useStudentPlan(student.id, demo);
  const name = student.full_name.split(/\s+/)[0];
  const next = useMemo(() => meetings.filter((meeting) => meeting.status === "scheduled" && new Date(meeting.meeting_at).getTime() >= Date.now() && meeting.meeting_students?.some((entry) => entry.student_id === student.id)).sort((a, b) => a.meeting_at.localeCompare(b.meeting_at))[0], [meetings, student.id]);
  const recentGoal = mostRecentGoal(sharedGoals, student.id, latestMeetingGoal);
  const activeGoals = sharedGoals.filter((goal) => goal.student_id === student.id && goal.status === "active").sort((a,b) => b.updated_at.localeCompare(a.updated_at));
  async function addGoal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const element = event.currentTarget, fields = new FormData(element);
    const title = String(fields.get("title") || "").trim(), detail = String(fields.get("detail") || "").trim();
    if (!title) { setGoalError("Enter a goal before saving."); return; }
    setGoalBusy(true); setGoalError(""); setGoalMessage("");
    try {
      let saved: Goal;
      if (demo) saved = { id: `preview-goal-${Date.now()}`, student_id: student.id, title, detail, status:"active", target_date:null, updated_at:new Date().toISOString() };
      else {
        const client = getMentorshipClient(), { data: identity, error: authIssue } = await client.auth.getUser();
        if (authIssue || !identity.user) throw new Error("Please sign in again to save your goal.");
        const { data, error: issue } = await client.from("mentorship_goals").insert({ student_id:student.id, title, detail, status:"active", created_by:identity.user.id }).select("id,student_id,title,detail,status,target_date,updated_at").single();
        if (issue || !data) throw new Error("Couldn’t save your goal. Please try again.");
        saved = data as Goal;
      }
      setSharedGoals((current) => [saved, ...current]); setGoalFormOpen(false); element.reset();
      setGoalMessage(demo ? "Preview only: this goal won’t be saved." : "Goal saved. Your mentor can see it too.");
    } catch (issue) { setGoalError(issue instanceof Error ? issue.message : "Couldn’t save your goal."); }
    finally { setGoalBusy(false); }
  }
  const planningStatus = <>{planning.error && <p className={styles.error} role="alert">{planning.error}</p>}{planning.message && <p className={styles.success} role="status">{planning.message}</p>}</>;
  return <div className={styles.page}>
    <a className={styles.skip} href="#mentee-content">Skip to content</a>
    <header className={styles.header}><a href="/" className={styles.brand}><img src="/images/logo-square.png" alt="" /><span>Future of Music<small>Mentorship</small></span></a><div className={styles.headerRight}><span>Hi, {name}</span><button type="button" onClick={onSignOut}>Sign out</button></div></header>
    <div className={styles.shell}><nav className={styles.nav} aria-label="Your mentorship space">{(Object.keys(labels) as Page[]).map((item) => <button key={item} type="button" aria-current={page === item ? "page" : undefined} onClick={() => setPage(item)}>{labels[item]}</button>)}</nav>
    <main id="mentee-content" className={styles.main}>
      {page === "today" && <>
        <section className={styles.welcome}><div><p className={styles.eyebrow}>MY MENTORSHIP</p><h1>Hi, <span>{name}.</span></h1>{demo && <p className={styles.previewNotice}>Preview · Sample information</p>}</div><div className={styles.welcomeMark} aria-hidden="true"><span>♪</span><span>✳</span></div></section>
        <div className={styles.todayGrid}><section className={styles.nextMeeting}><p className={styles.eyebrow}>SCHEDULE</p><h2>Next meeting</h2>{next ? <><p className={styles.meetingDate}>{displayDate(next.meeting_at)}</p><p>{displayTime(next.meeting_at)} · {next.location === "in_person" ? "In person" : next.location === "phone" ? "Phone" : "Virtual"} · {next.duration_minutes} minutes</p></> : <p>No meeting scheduled.</p>}</section><section className={styles.goal}><p className={styles.eyebrow}>SHARED WITH YOUR MENTOR</p><h2>Current goal</h2><p>{recentGoal || "No goals saved yet."}</p></section></div>
        <section className={styles.sharedGoals}><div className={styles.sectionHeading}><h2>Goals & next steps</h2><button type="button" onClick={() => { setGoalFormOpen(!goalFormOpen); setGoalError(""); }}>{goalFormOpen ? "Close" : "+ Add a goal"}</button></div>{goalError && <p className={styles.error} role="alert">{goalError}</p>}{goalMessage && <p className={styles.success} role="status">{goalMessage}</p>}{goalFormOpen && <form className={`${styles.editor} ${styles.logForm}`} onSubmit={addGoal}><label>Goal<input name="title" maxLength={500} required /></label><label>Next steps<textarea name="detail" maxLength={5000} rows={3} /></label><p className={styles.privacy}>Your mentor and program administrators can see this goal.</p><button disabled={goalBusy}>{goalBusy ? "Saving…" : "Save goal"}</button></form>}<div className={styles.goalCards}>{activeGoals.map((goal) => <article key={goal.id}><span>GOAL</span><h3>{goal.title}</h3>{goal.detail && <><span>NEXT STEPS</span><p>{goal.detail}</p></>}</article>)}{latestMeetingGoal?.text && !activeGoals.some((goal) => goal.title === latestMeetingGoal.text) && <article><span>NEXT STEP FROM YOUR MEETING</span><h3>{latestMeetingGoal.text}</h3></article>}{!activeGoals.length && !latestMeetingGoal?.text && <p className={styles.empty}>No goals or next steps saved yet.</p>}</div></section>
        <section className={styles.discover}><div className={styles.sectionHeading}><h2>My sections</h2></div><div className={styles.pathGrid}>{(["growth", "academics", "career", "business"] as Page[]).map((item) => <button key={item} type="button" onClick={() => setPage(item)}><span className={styles.pathIcon} aria-hidden="true">{item === "growth" ? "✳" : item === "academics" ? "◎" : item === "career" ? "↗" : "✦"}</span><strong>{labels[item]}</strong></button>)}</div></section>
      </>}
      {page === "growth" && <section className={styles.content}><p className={styles.eyebrow}>PERSONAL GROWTH</p><h1>My personal growth</h1>{planningStatus}<form className={styles.editor} onSubmit={(event) => void planning.save(event, ["strengths", "growth_focus"])}><label>My strengths<textarea rows={4} maxLength={2000} value={planning.draft.strengths} onChange={(event) => planning.update("strengths", event.target.value)} /></label><label>Skills I want to develop<textarea rows={4} maxLength={2000} value={planning.draft.growth_focus} onChange={(event) => planning.update("growth_focus", event.target.value)} /></label><button disabled={planning.loading || planning.saving || !planning.available}>{planning.saving ? "Saving…" : "Save"}</button></form><p className={styles.privacy}>Shared with your mentor and program administrators.</p></section>}
      {page === "academics" && <><StudentAcademics student={student} initialGrades={studentGrades} onGradeSaved={(grade) => setStudentGrades((current) => [...current, grade])} demo={demo} /><section className={styles.sharedGoals}><div className={styles.sectionHeading}><h2>Goals & next steps</h2><button type="button" onClick={() => setPage("today")}>Manage goals</button></div><div className={styles.goalCards}>{activeGoals.map((goal) => <article key={goal.id}><span>GOAL</span><h3>{goal.title}</h3>{goal.detail && <><span>NEXT STEPS</span><p>{goal.detail}</p></>}</article>)}{latestMeetingGoal?.text && !activeGoals.some((goal) => goal.title === latestMeetingGoal.text) && <article><span>NEXT STEP FROM YOUR MEETING</span><h3>{latestMeetingGoal.text}</h3></article>}{!activeGoals.length && !latestMeetingGoal?.text && <p className={styles.empty}>No goals or next steps saved yet.</p>}</div></section></>}
      {page === "career" && <section className={styles.content}><p className={styles.eyebrow}>COLLEGE & CAREER</p><h1>My career plans</h1>{planningStatus}<form className={styles.editor} onSubmit={(event) => void planning.save(event, ["career_primary", "career_primary_pay", "career_alternative_one", "career_alternative_one_pay", "career_alternative_two", "career_alternative_two_pay"])}>{([["Current career choice", "career_primary", "career_primary_pay"], ["Other option 1", "career_alternative_one", "career_alternative_one_pay"], ["Other option 2", "career_alternative_two", "career_alternative_two_pay"]] as const).map(([label, career, pay]) => <div className={styles.careerRow} key={career}><label>{label}<input maxLength={200} value={planning.draft[career]} onChange={(event) => planning.update(career, event.target.value)} placeholder="Career or field" /></label><label>Expected pay<input maxLength={120} value={planning.draft[pay]} onChange={(event) => planning.update(pay, event.target.value)} placeholder="e.g., $25/hour or $50,000/year" /></label></div>)}<button disabled={planning.loading || planning.saving || !planning.available}>{planning.saving ? "Saving…" : "Save career plans"}</button></form><p className={styles.privacy}>Pay is an estimate. Shared with your mentor and program administrators.</p></section>}
      {page === "business" && <section className={styles.content}><p className={styles.eyebrow}>BUSINESS PLANNING</p><h1>My business plan</h1>{planningStatus}<form className={styles.editor} onSubmit={(event) => void planning.save(event, ["business_idea", "business_next_step"])}><label>Business idea<textarea rows={5} maxLength={3000} value={planning.draft.business_idea} onChange={(event) => planning.update("business_idea", event.target.value)} /></label><label>Next steps<textarea rows={3} maxLength={2000} value={planning.draft.business_next_step} onChange={(event) => planning.update("business_next_step", event.target.value)} /></label><button disabled={planning.loading || planning.saving || !planning.available}>{planning.saving ? "Saving…" : "Save business plan"}</button></form><p className={styles.privacy}>Shared with your mentor and program administrators.</p></section>}
    </main></div>
  </div>;
}

export function StudentPlanSummary({ student }: { student: Student }) {
  const { plan, loading, error } = useStudentPlan(student.id);
  if (loading) return <p className={styles.mentorNote}>Loading student plans…</p>;
  if (error) return <p className={styles.mentorNote}>Student plans are not available right now.</p>;
  if (!plan) return <section className={styles.mentorPlan}><h2>Student’s plans</h2><p>The student hasn’t added any plans yet.</p></section>;
  const careers = [["Current idea", plan.career_primary, plan.career_primary_pay], ["Alternative", plan.career_alternative_one, plan.career_alternative_one_pay], ["Alternative", plan.career_alternative_two, plan.career_alternative_two_pay]];
  return <section className={styles.mentorPlan}><h2>Student’s plans</h2><p>These are the student’s own ideas to discuss together.</p><dl>{careers.filter(([, career, pay]) => career || pay).map(([label, career, pay], index) => <div key={index}><dt>{label}</dt><dd>{career || "Not set"}{pay ? ` · Expected pay: ${pay}` : ""}</dd></div>)}{plan.strengths && <div><dt>Strengths</dt><dd>{plan.strengths}</dd></div>}{plan.growth_focus && <div><dt>Personal growth</dt><dd>{plan.growth_focus}</dd></div>}{plan.business_idea && <div><dt>Business idea</dt><dd>{plan.business_idea}</dd></div>}{plan.business_next_step && <div><dt>Business next step</dt><dd>{plan.business_next_step}</dd></div>}</dl></section>;
}
