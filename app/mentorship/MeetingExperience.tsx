"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { curriculumForStudent, displayDate, displayTime, meetingNumberForStudent, type CurriculumItem, type Meeting, type MeetingStudent, type Student, type WorkspaceData } from "./model";
import styles from "./mentorship.module.css";
import { StudentPlanSummary } from "./MenteeCenter";
import { StudentGuidedNotesSummary } from "./MentorJourney";
import { linkedGuideResources, splitGuideSteps } from "./curriculum-resources";

type Draft = { id?: string; meeting_at: string; duration_minutes: number; duration_seconds: number; location: "virtual" | "in_person" | "phone"; private_notes: string; status: "scheduled" | "complete" | "cancelled"; studentIds: string[]; individual: Record<string, Pick<MeetingStudent, "meeting_number" | "attendance" | "personal_notes" | "goal" | "progress">> };
const prefix = "FOM-RICH-NOTES-V1:";

function cleanHtml(html: string) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const allowed = new Set(["B", "STRONG", "I", "EM", "U", "P", "DIV", "BR", "UL", "OL", "LI", "H2", "H3", "BLOCKQUOTE"]);
  function copy(node: Node, parent: HTMLElement) {
    if (node.nodeType === Node.TEXT_NODE) { parent.appendChild(document.createTextNode(node.textContent || "")); return; }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const tag = (node as Element).tagName;
    if (["SCRIPT", "STYLE", "IFRAME", "OBJECT"].includes(tag)) return;
    const target = allowed.has(tag) ? document.createElement(tag.toLowerCase()) : parent;
    if (target !== parent) parent.appendChild(target);
    node.childNodes.forEach((child) => copy(child, target));
  }
  const output = document.createElement("div");
  doc.body.childNodes.forEach((child) => copy(child, output));
  return output.innerHTML;
}

function clock(seconds: number) { return [Math.floor(seconds / 3600), Math.floor((seconds % 3600) / 60), seconds % 60].map((part) => String(part).padStart(2, "0")).join(":"); }

export function MeetingHome({ meetings, students, canManage, saving, onNew, onOpen, onRecurring, onCancel }: { meetings: Meeting[]; students: Student[]; canManage: boolean; saving: boolean; onNew: () => void; onOpen: (meeting: Meeting) => void; onRecurring: () => void; onCancel: (meeting: Meeting, all: boolean) => void }) {
  const [studentId, setStudentId] = useState("all");
  const [page, setPage] = useState(0);
  const filtered = meetings.filter((m) => studentId === "all" || m.meeting_students?.some((s) => s.student_id === studentId));
  const upcoming = filtered.filter((m) => m.status === "scheduled").sort((a, b) => a.meeting_at.localeCompare(b.meeting_at));
  const completed = filtered.filter((m) => m.status === "complete").sort((a, b) => b.meeting_at.localeCompare(a.meeting_at));
  const names = (m: Meeting) => m.meeting_students?.map((s) => s.student?.full_name || students.find((st) => st.id === s.student_id)?.full_name || "Student").join(", ") || "Mentorship meeting";
  return <><section className={styles.heading}><div><p>MEETINGS</p><h1>Meetings</h1><span>Schedule ahead or start an impromptu meeting now.</span></div></section>
    {canManage && <div className={styles.meetingChoiceGrid}><button type="button" onClick={onRecurring}><span>PLAN AHEAD</span><strong>Schedule a meeting</strong><small>Choose a date for one meeting or a weekly series.</small></button><button type="button" onClick={onNew}><span>MEET NOW</span><strong>Start an impromptu meeting</strong><small>Open the stopwatch, notes, goals, and curriculum.</small></button></div>}
    <section className={styles.meetingOrganize}><div className={styles.sectionTitle}><div><p>CALENDAR</p><h2>Scheduled meetings</h2></div></div>{upcoming.length ? <div className={styles.scheduleGrid}>{upcoming.map((meeting) => <article key={meeting.id}><time>{displayDate(meeting.meeting_at)} · {displayTime(meeting.meeting_at)}</time><h3>{names(meeting)}</h3><p>{meeting.location.replaceAll("_", " ")}{meeting.recurrence_id ? " · weekly" : ""}</p><div><button className={styles.textButton} onClick={() => onOpen(meeting)}>Open / start</button>{canManage && <button className={styles.cancelButton} disabled={saving} onClick={() => onCancel(meeting, false)}>Cancel meeting</button>}{canManage && meeting.recurrence_id && <button className={styles.textButton} disabled={saving} onClick={() => onCancel(meeting, true)}>Cancel series</button>}</div></article>)}</div> : <p className={styles.empty}>No meetings scheduled.</p>}</section>
    <section className={styles.meetingOrganize}><div className={styles.sectionTitle}><div><p>HISTORY</p><h2>Meeting records</h2></div><label className={styles.recordFilter}>Student <select value={studentId} onChange={(e) => { setStudentId(e.target.value); setPage(0); }}><option value="all">All students</option>{students.map((student) => <option key={student.id} value={student.id}>{student.full_name}</option>)}</select></label></div>{completed.length ? <><div className={styles.recordGrid}>{completed.slice(page * 6, page * 6 + 6).map((meeting) => <button key={meeting.id} onClick={() => onOpen(meeting)}><span>{displayDate(meeting.meeting_at)}</span><strong>{names(meeting)}</strong><small>{meeting.duration_seconds != null ? clock(meeting.duration_seconds) : `${meeting.duration_minutes} minutes`}</small><em>View record</em></button>)}</div><div className={styles.pageControls}><button disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page + 1} of {Math.max(1, Math.ceil(completed.length / 6))}</span><button disabled={(page + 1) * 6 >= completed.length} onClick={() => setPage(page + 1)}>Next</button></div></> : <p className={styles.empty}>No completed meetings for this selection.</p>}</section></>;
}

function Guide({ item }: { item: CurriculumItem }) {
  const [section, setSection] = useState<"start" | "discuss" | "activity" | "resources" | "followup">("start");
  const [question, setQuestion] = useState(0);
  const links = linkedGuideResources(item.resources);
  const sections = [
    { id: "start", label: "Start", count: "" },
    { id: "discuss", label: "Discuss", count: String(item.discussion_questions.length) },
    { id: "activity", label: "Activity", count: "" },
    { id: "resources", label: "Resources", count: String(links.length) },
    { id: "followup", label: "Next steps", count: "" },
  ] as const;
  const activity = splitGuideSteps(item.activity);
  const followup = splitGuideSteps(item.action_item);
  return <div className={styles.visualGuide}>
    <nav className={styles.guideTabs} aria-label="Guide sections">{sections.map((entry) => <button key={entry.id} type="button" aria-pressed={section === entry.id} onClick={() => setSection(entry.id)}>{entry.label}{entry.count && <span>{entry.count}</span>}</button>)}</nav>
    {section === "start" && <section className={`${styles.guidePanel} ${styles.guideStart}`}><span className={styles.guideEyebrow}>GETTING STARTED</span><h3>Set up the conversation</h3><p>{item.start_prompt || "No opening notes for this guide."}</p><button type="button" onClick={() => setSection("discuss")}>Open discussion prompts</button></section>}
    {section === "discuss" && <section className={`${styles.guidePanel} ${styles.guideDiscuss}`}><span className={styles.guideEyebrow}>CONVERSATION PROMPTS</span><h3>Talk it through</h3>{item.discussion_questions.length ? <><div className={styles.questionCard}><span>QUESTION {question + 1} OF {item.discussion_questions.length}</span><p>{item.discussion_questions[question]}</p></div><div className={styles.questionControls}><button type="button" disabled={question === 0} onClick={() => setQuestion(question - 1)}>Previous</button><button type="button" disabled={question >= item.discussion_questions.length - 1} onClick={() => setQuestion(question + 1)}>Next question</button></div><details className={styles.allQuestions}><summary>See all questions</summary><ol>{item.discussion_questions.map((prompt, index) => <li key={index}>{prompt}</li>)}</ol></details></> : <p>No discussion questions listed.</p>}</section>}
    {section === "activity" && <section className={`${styles.guidePanel} ${styles.guideActivity}`}><span className={styles.guideEyebrow}>DO THIS TOGETHER</span><h3>Activity</h3>{activity.length ? <div className={styles.activitySteps}>{activity.map((step, index) => <div key={index}>{activity.length > 1 && <span>{index === 0 && item.activity.split("\n")[0]?.endsWith(":") ? "PLAN" : String(index + (item.activity.split("\n")[0]?.endsWith(":") ? 0 : 1)).padStart(2, "0")}</span>}<p>{step}</p></div>)}</div> : <p>No activity listed.</p>}</section>}
    {section === "resources" && <section className={`${styles.guidePanel} ${styles.guideResources}`}><span className={styles.guideEyebrow}>HELPFUL LINKS</span><h3>Resources</h3>{links.length ? <div className={styles.guideResourceList}>{links.map((resource, index) => <a key={index} href={resource.url} target="_blank" rel="noopener noreferrer"><span>{resource.label}</span><small>Open resource ↗</small></a>)}</div> : <p>No resource links for this activity yet. See the Activity section for the steps.</p>}</section>}
    {section === "followup" && <section className={`${styles.guidePanel} ${styles.guideFollowup}`}><span className={styles.guideEyebrow}>AFTER YOUR MEETING</span><h3>Next steps</h3>{followup.length ? <div className={styles.followupSteps}>{followup.map((step, index) => <p key={index}>{step}</p>)}</div> : <p>No next steps listed.</p>}</section>}
  </div>;
}

export function CurriculumBrowser({ items }: { items: CurriculumItem[] }) {
  const tracks = Array.from(new Set(items.map((item) => item.track)));
  const [track, setTrack] = useState(tracks[0] || "");
  const [guideId, setGuideId] = useState("");
  const available = items.filter((item) => item.track === track).sort((a, b) => a.meeting_number - b.meeting_number);
  const current = available.find((item) => item.id === guideId) || available[0];
  return <><section className={styles.heading}><div><p>CURRICULUM LIBRARY</p><h1>Mentor guide</h1><span>Choose a topic and explore the conversation, activity, and resources at your own pace.</span></div></section><section className={styles.curriculumLibrary}><div className={styles.libraryControls}><label>Program area<select value={track} onChange={(event) => { setTrack(event.target.value); setGuideId(""); }}>{tracks.map((name) => <option key={name} value={name}>{name}</option>)}</select></label><label>Topic<select value={current?.id || ""} onChange={(event) => setGuideId(event.target.value)}>{available.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label></div>{current ? <><div className={styles.libraryTitle}><span>{current.track}</span><h2>{current.title}</h2></div><Guide key={current.id} item={current} /></> : <p className={styles.empty}>No guides are available in this area yet.</p>}</section></>;
}

export function MeetingRoom({ data, draft, setDraft, saving, onSave, onClose }: { data: WorkspaceData; draft: Draft; setDraft: (next: Draft) => void; saving: boolean; onSave: (event: FormEvent, draft: Draft) => void; onClose: () => void }) {
  const [running, setRunning] = useState(!draft.id && draft.status === "complete");
  const [seconds, setSeconds] = useState(draft.duration_seconds);
  const editor = useRef<HTMLDivElement>(null);
  const original = useRef(draft.private_notes);
  useEffect(() => { if (!editor.current) return; const value = original.current; if (value.startsWith(prefix)) editor.current.innerHTML = cleanHtml(value.slice(prefix.length)); else editor.current.innerText = value; }, []);
  useEffect(() => { if (!running) return; const start = Date.now(); let prior = 0; const timer = window.setInterval(() => { const elapsed = Math.floor((Date.now() - start) / 1000); if (elapsed > prior) { const delta = elapsed - prior; prior = elapsed; setSeconds((current) => current + delta); } }, 250); return () => window.clearInterval(timer); }, [running]);
  const selected = data.students.filter((student) => draft.studentIds.includes(student.id));
  const [studentTab, setStudentTab] = useState(draft.studentIds[0] || "");
  const [guideId, setGuideId] = useState("");
  const currentStudent = selected.find((student) => student.id === studentTab) || selected[0];
  const guideNumber = currentStudent ? (draft.individual[currentStudent.id]?.meeting_number || meetingNumberForStudent(currentStudent.id, data.meetings)) : 1;
  const guides = currentStudent ? curriculumForStudent(currentStudent, guideNumber, data.curriculum) : [];
  const guide = guides.find((item) => item.id === guideId) || guides[0];
  function toggle(id: string) { const exists = draft.studentIds.includes(id); const ids = exists ? draft.studentIds.filter((value) => value !== id) : [...draft.studentIds, id]; const individual = { ...draft.individual }; if (!exists && !individual[id]) individual[id] = { meeting_number: meetingNumberForStudent(id, data.meetings), attendance: "present", personal_notes: "", goal: "", progress: "on_track" }; setDraft({ ...draft, studentIds: ids, individual }); }
  function format(command: string, value?: string) { editor.current?.focus(); document.execCommand(command, false, value); }
  function save(event: FormEvent) { const html = editor.current ? cleanHtml(editor.current.innerHTML) : ""; onSave(event, { ...draft, status: "complete", duration_seconds: seconds, duration_minutes: Math.round(seconds / 60), private_notes: html ? prefix + html : "" }); }
  return <><section className={styles.editorHeading}><div><button className={styles.textButton} type="button" onClick={onClose}>← Meetings</button><p>MEETING WORKSPACE</p><h1>{draft.id ? "Meeting record" : "Impromptu meeting"}</h1><span>Private notes stay here. Goals are visible to the student.</span></div></section><form className={styles.meetingLayout} onSubmit={save}><section className={styles.editor}><div className={styles.meetingTimerPanel}><div><span>MEETING TIME</span><strong>{clock(seconds)}</strong></div><div className={styles.timerControls}><button type="button" onClick={() => setRunning(!running)}>{running ? "Pause" : "Start"}</button><button type="button" onClick={() => { setRunning(false); setSeconds(0); }}>Reset</button></div></div><div className={styles.editorTop}><label>Date & time<input required type="datetime-local" value={draft.meeting_at} onChange={(event) => setDraft({ ...draft, meeting_at: event.target.value })} /></label><label>Location<select value={draft.location} onChange={(event) => setDraft({ ...draft, location: event.target.value as Draft["location"] })}><option value="virtual">Virtual</option><option value="in_person">In person</option><option value="phone">Phone</option></select></label></div><fieldset className={styles.studentPicker}><legend>PARTICIPANTS</legend><div className={styles.participantTable}>{data.students.filter((student) => student.active).map((student) => <label key={student.id}><input type="checkbox" checked={draft.studentIds.includes(student.id)} onChange={() => toggle(student.id)} /><span><strong>{student.full_name}</strong><small>{student.school}</small></span></label>)}</div></fieldset><section className={styles.privateNotes}><header><div><p>PRIVATE STAFF NOTES</p><h2>Meeting notes</h2><span>Visible only to the meeting mentor and administrators.</span></div></header><div className={styles.documentToolbar} role="toolbar" aria-label="Note formatting">{[["bold", "Bold", "B"], ["italic", "Italic", "I"], ["underline", "Underline", "U"], ["insertUnorderedList", "Bulleted list", "• List"], ["insertOrderedList", "Numbered list", "1. List"], ["undo", "Undo", "Undo"], ["redo", "Redo", "Redo"]].map(([command, label, text]) => <button key={command} type="button" aria-label={label} onMouseDown={(event) => event.preventDefault()} onClick={() => format(command)}>{text}</button>)}</div><div ref={editor} className={styles.documentEditor} contentEditable suppressContentEditableWarning role="textbox" aria-label="Private meeting notes" aria-multiline="true" data-placeholder="Write your meeting notes here…" /></section><section className={styles.meetingGoals}><p>SHARED WITH STUDENT</p><h2>Goals & next steps</h2>{selected.map((student) => <label key={student.id}>{student.full_name}<input value={draft.individual[student.id]?.goal || ""} onChange={(event) => setDraft({ ...draft, individual: { ...draft.individual, [student.id]: { ...draft.individual[student.id], goal: event.target.value } } })} placeholder="Add a goal or next step" /></label>)}{!selected.length && <p className={styles.empty}>Choose a student to add a goal.</p>}</section><div className={styles.saveRow}><button type="button" className={styles.secondaryButton} onClick={onClose}>Close</button><button className={styles.primaryButton} disabled={saving}>{saving ? "Saving…" : "Save meeting"}</button></div></section><aside className={styles.curriculumRail}><p>CURRICULUM</p><h2>Mentor guide</h2>{selected.length > 1 && <label className={styles.guideSelect}>Student<select value={currentStudent?.id || ""} onChange={(event) => { setStudentTab(event.target.value); setGuideId(""); }}>{selected.map((student) => <option key={student.id} value={student.id}>{student.full_name}</option>)}</select></label>}{currentStudent && <><label className={styles.guideSelect}>Program area<select value={guide?.id || ""} onChange={(event) => setGuideId(event.target.value)}>{guides.map((item) => <option key={item.id} value={item.id}>{item.track}</option>)}</select></label>{guide && <><h3>{guide.title}</h3><Guide key={guide.id} item={guide} /></>}</>}{currentStudent && <StudentPlanSummary student={currentStudent} />}{currentStudent && <StudentGuidedNotesSummary key={currentStudent.id} student={currentStudent} items={data.curriculum} meetingNumber={guideNumber} />}{!currentStudent && <p className={styles.empty}>Select a participant to open their guide.</p>}</aside></form></>;
}
