"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { getMentorshipClient } from "./client";
import { displayDate, displayTime, type Goal, type Grade, type Meeting, type Student } from "./model";
import StudentAcademics from "./StudentAcademics";
import { GuidedNotes, MeetingRequest, SharedGoals, TrackNotesSummary } from "./StudentJourney";
import styles from "./mentee.module.css";

type Plan = {
  student_id: string; strengths: string; growth_focus: string;
  career_primary: string; career_primary_pay: string;
  career_alternative_one: string; career_alternative_one_pay: string;
  career_alternative_two: string; career_alternative_two_pay: string;
  business_idea: string; business_next_step: string; updated_at: string;
};
type PlanFields = Omit<Plan, "student_id" | "updated_at">;
type Page = "today" | "growth" | "academics" | "career" | "business" | "notes";
const labels: Record<Page, string> = { today: "Home", growth: "Personal growth", academics: "Academics", career: "College & career", business: "Business planning", notes: "Meeting notes" };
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
    if (demo) { const sample = { ...blankFields, strengths:"Creative problem-solving", growth_focus:"Speaking up in groups", career_primary:"Sound engineer", career_primary_pay:"$55,000/year", career_alternative_one:"Music producer", career_alternative_one_pay:"$45,000/year", business_idea:"A music production service for local artists", business_next_step:"Interview a local producer", student_id:studentId, updated_at:new Date().toISOString() }; setPlan(sample); setDraft(sample); setAvailable(true); setLoading(false); return () => { active = false; }; }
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
  async function save(event: FormEvent<HTMLFormElement> | undefined, fields: (keyof PlanFields)[]) {
    event?.preventDefault(); setSaving(true); setError(""); setMessage("");
    if (demo) { setPlan({ ...(plan || { ...blankFields, student_id:studentId, updated_at:new Date().toISOString() }), ...Object.fromEntries(fields.map(field=>[field,draft[field].trim()])), updated_at:new Date().toISOString() }); setMessage("Preview only—no information was saved."); setSaving(false); return; }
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

export default function MenteeCenter({ student, meetings, grades, latestMeetingGoal, onSignOut, mentorId, demo = false }: { student: Student; meetings: Meeting[]; grades: Grade[]; goals: Goal[]; latestMeetingGoal?: { text: string; when: string } | null; onSignOut: () => void; mentorId?: string; demo?: boolean }) {
  const [page, setPage] = useState<Page>("today");
  const [studentGrades, setStudentGrades] = useState(grades);
  useEffect(() => { setStudentGrades(grades); }, [grades]);
  const planning = useStudentPlan(student.id, demo);
  const name = student.full_name.split(/\s+/)[0];
  const next = useMemo(() => meetings.filter((meeting) => meeting.status === "scheduled" && new Date(meeting.meeting_at).getTime() >= Date.now() && meeting.meeting_students?.some((entry) => entry.student_id === student.id)).sort((a, b) => a.meeting_at.localeCompare(b.meeting_at))[0], [meetings, student.id]);
  const planningStatus = <>{planning.error && <p className={styles.error} role="alert">{planning.error}</p>}{planning.message && <p className={styles.success} role="status">{planning.message}</p>}</>;
  return <div className={styles.page}>
    <a className={styles.skip} href="#mentee-content">Skip to content</a>
    <header className={styles.header}><a href="/" className={styles.brand}><img src="/images/logo-square.png" alt="" /><span>Future of Music<small>Mentorship</small></span></a><div className={styles.headerRight}><span>Hi, {name}</span><button type="button" onClick={onSignOut}>Sign out</button></div></header>
    <div className={styles.shell}><nav className={styles.nav} aria-label="Your mentorship space">{(Object.keys(labels) as Page[]).map((item) => <button key={item} type="button" aria-current={page === item ? "page" : undefined} onClick={() => setPage(item)}>{labels[item]}</button>)}</nav>
    <main id="mentee-content" className={styles.main}>
      {page === "today" && <>
        <section className={styles.welcome}><div><p className={styles.eyebrow}>MY MENTORSHIP</p><h1>Hi, <span>{name}.</span></h1>{demo && <p className={styles.previewNotice}>Preview · Sample information</p>}</div><div className={styles.welcomeMark} aria-hidden="true"><span>♪</span><span>✳</span></div></section>
        <div className={styles.todayGrid}><section className={styles.nextMeeting}><p className={styles.eyebrow}>SCHEDULE</p><h2>Next meeting</h2>{next ? <><p className={styles.meetingDate}>{displayDate(next.meeting_at)}</p><p>{displayTime(next.meeting_at)} · {next.location === "in_person" ? "In person" : next.location === "phone" ? "Phone" : "Virtual"} · {next.duration_minutes} minutes</p></> : <p>No meeting scheduled.</p>}</section><section className={styles.goal}><p className={styles.eyebrow}>FROM YOUR LAST MEETING</p><h2>Next step</h2><p>{latestMeetingGoal?.text || "No meeting next step saved yet."}</p></section></div>
        <MeetingRequest studentId={student.id} mentorId={mentorId} demo={demo} /><SharedGoals studentId={student.id} demo={demo} />
        <section className={styles.discover}><div className={styles.sectionHeading}><h2>My sections</h2></div><div className={styles.pathGrid}>{(["growth", "academics", "career", "business"] as Page[]).map((item) => <button key={item} type="button" onClick={() => setPage(item)}><span className={styles.pathIcon} aria-hidden="true">{item === "growth" ? "✳" : item === "academics" ? "◎" : item === "career" ? "↗" : "✦"}</span><strong>{labels[item]}</strong></button>)}</div></section>
      </>}
      {page === "growth" && <section className={styles.content}><p className={styles.eyebrow}>PERSONAL GROWTH</p><h1>My personal growth</h1>{planningStatus}<div className={styles.overviewGrid}><article><span>MY STRENGTHS</span><p>{planning.plan?.strengths || "Not added yet"}</p></article><article><span>SKILLS TO DEVELOP</span><p>{planning.plan?.growth_focus || "Not added yet"}</p></article></div><details className={styles.editPanel}><summary>Edit personal growth</summary><form className={styles.editor} onSubmit={(event) => void planning.save(event, ["strengths", "growth_focus"])}><label>My strengths<textarea rows={4} maxLength={2000} value={planning.draft.strengths} onChange={(event) => planning.update("strengths", event.target.value)} /></label><label>Skills I want to develop<textarea rows={4} maxLength={2000} value={planning.draft.growth_focus} onChange={(event) => planning.update("growth_focus", event.target.value)} /></label><button disabled={planning.loading || planning.saving || !planning.available}>{planning.saving ? "Saving…" : "Save"}</button></form></details><TrackNotesSummary studentId={student.id} area="personal" demo={demo} onOpen={() => setPage("notes")} /><SharedGoals studentId={student.id} area="personal" demo={demo} /></section>}
      {page === "academics" && <><StudentAcademics student={student} initialGrades={studentGrades} onGradeSaved={(grade) => setStudentGrades((current) => [...current, grade])} demo={demo} /><TrackNotesSummary studentId={student.id} area="academics" demo={demo} onOpen={() => setPage("notes")} /><SharedGoals studentId={student.id} area="academics" demo={demo} /></>}
      {page === "career" && <section className={styles.content}><p className={styles.eyebrow}>COLLEGE & CAREER</p><h1>My career plans</h1>{planningStatus}<div className={styles.overviewGrid}>{([["CURRENT CAREER", "career_primary", "career_primary_pay"], ["OTHER POSSIBILITY", "career_alternative_one", "career_alternative_one_pay"], ["OTHER POSSIBILITY", "career_alternative_two", "career_alternative_two_pay"]] as const).map(([label,career,pay])=><article key={career}><span>{label}</span><p>{planning.plan?.[career] || "Not added yet"}</p>{planning.plan?.[pay]&&<small>Expected pay: {planning.plan[pay]}</small>}</article>)}</div><details className={styles.editPanel}><summary>Edit career plans</summary><form className={styles.editor} onSubmit={(event) => void planning.save(event, ["career_primary", "career_primary_pay", "career_alternative_one", "career_alternative_one_pay", "career_alternative_two", "career_alternative_two_pay"])}>{([["Current career choice", "career_primary", "career_primary_pay"], ["Other option 1", "career_alternative_one", "career_alternative_one_pay"], ["Other option 2", "career_alternative_two", "career_alternative_two_pay"]] as const).map(([label, career, pay]) => <div className={styles.careerRow} key={career}><label>{label}<input maxLength={200} value={planning.draft[career]} onChange={(event) => planning.update(career, event.target.value)} placeholder="Career or field" /></label><label>Expected pay<input maxLength={120} value={planning.draft[pay]} onChange={(event) => planning.update(pay, event.target.value)} placeholder="e.g., $25/hour or $50,000/year" /></label></div>)}<button disabled={planning.loading || planning.saving || !planning.available}>{planning.saving ? "Saving…" : "Save career plans"}</button></form></details><p className={styles.privacy}>Pay is an estimate. Shared with your mentor and program administrators.</p><TrackNotesSummary studentId={student.id} area="career" demo={demo} onOpen={() => setPage("notes")} /><SharedGoals studentId={student.id} area="career" demo={demo} /></section>}
      {page === "business" && <section className={styles.content}><p className={styles.eyebrow}>BUSINESS PLANNING</p><h1>My business plan</h1>{planningStatus}<div className={styles.overviewGrid}><article><span>MY BUSINESS IDEA</span><p>{planning.plan?.business_idea || "Not added yet"}</p></article><article><span>NEXT STEP</span><p>{planning.plan?.business_next_step || "Not added yet"}</p></article></div><details className={styles.editPanel}><summary>Edit business plan</summary><form className={styles.editor} onSubmit={(event) => void planning.save(event, ["business_idea", "business_next_step"])}><label>Business idea<textarea rows={5} maxLength={3000} value={planning.draft.business_idea} onChange={(event) => planning.update("business_idea", event.target.value)} /></label><label>Next steps<textarea rows={3} maxLength={2000} value={planning.draft.business_next_step} onChange={(event) => planning.update("business_next_step", event.target.value)} /></label><button disabled={planning.loading || planning.saving || !planning.available}>{planning.saving ? "Saving…" : "Save business plan"}</button></form></details><TrackNotesSummary studentId={student.id} area="business" demo={demo} onOpen={() => setPage("notes")} /><SharedGoals studentId={student.id} area="business" demo={demo} /></section>}
      {page === "notes" && <GuidedNotes student={student} demo={demo} />}
    </main></div>
  </div>;
}

export function StudentPlanSummary({ student, demo=false }: { student: Student; demo?: boolean }) {
  const planning=useStudentPlan(student.id,demo), {plan}=planning;
  if (planning.loading) return <p className={styles.mentorNote}>Loading student plans…</p>;
  const careers = [["Current idea", plan?.career_primary, plan?.career_primary_pay], ["Alternative", plan?.career_alternative_one, plan?.career_alternative_one_pay], ["Alternative", plan?.career_alternative_two, plan?.career_alternative_two_pay]];
  const fields: (keyof PlanFields)[] = ["strengths","growth_focus","career_primary","career_primary_pay","career_alternative_one","career_alternative_one_pay","career_alternative_two","career_alternative_two_pay","business_idea","business_next_step"];
  return <section className={styles.mentorPlan}><h2>Student’s plans</h2><p>Shared with the student and their mentor.</p>{planning.error&&<p className={styles.error} role="alert">{planning.error}</p>}{planning.message&&<p className={styles.success} role="status">{planning.message}</p>}{!plan&&<p>No plans have been added yet.</p>}{plan&&<dl>{careers.filter(([, career, pay]) => career || pay).map(([label, career, pay], index) => <div key={index}><dt>{label}</dt><dd>{career || "Not set"}{pay ? ` · Expected pay: ${pay}` : ""}</dd></div>)}{plan.strengths && <div><dt>Strengths</dt><dd>{plan.strengths}</dd></div>}{plan.growth_focus && <div><dt>Personal growth</dt><dd>{plan.growth_focus}</dd></div>}{plan.business_idea && <div><dt>Business idea</dt><dd>{plan.business_idea}</dd></div>}{plan.business_next_step && <div><dt>Business next step</dt><dd>{plan.business_next_step}</dd></div>}</dl>}<details className={styles.staffPlanEdit}><summary>Edit shared plans</summary><div className={`${styles.editor} ${styles.questionEditor}`}><label>Strengths<textarea rows={2} maxLength={2000} value={planning.draft.strengths} onChange={event=>planning.update("strengths",event.target.value)}/></label><label>Skills to develop<textarea rows={2} maxLength={2000} value={planning.draft.growth_focus} onChange={event=>planning.update("growth_focus",event.target.value)}/></label>{([["Current career", "career_primary", "career_primary_pay"],["Other career 1", "career_alternative_one", "career_alternative_one_pay"],["Other career 2", "career_alternative_two", "career_alternative_two_pay"]] as const).map(([label,career,pay])=><div className={styles.careerRow} key={career}><label>{label}<input maxLength={200} value={planning.draft[career]} onChange={event=>planning.update(career,event.target.value)}/></label><label>Expected pay<input maxLength={120} value={planning.draft[pay]} onChange={event=>planning.update(pay,event.target.value)}/></label></div>)}<label>Business idea<textarea rows={2} maxLength={3000} value={planning.draft.business_idea} onChange={event=>planning.update("business_idea",event.target.value)}/></label><label>Business next step<textarea rows={2} maxLength={2000} value={planning.draft.business_next_step} onChange={event=>planning.update("business_next_step",event.target.value)}/></label><button type="button" disabled={planning.saving||!planning.available} onClick={()=>void planning.save(undefined,fields)}>{planning.saving?"Saving…":"Save shared plans"}</button></div></details></section>;
}
