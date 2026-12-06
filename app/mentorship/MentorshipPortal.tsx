"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { Session } from "@supabase/supabase-js";
import { getMentorshipClient } from "./client";
import {
  curriculumForStudent,
  displayDate,
  displayTime,
  gradePoint,
  meetingNumberForRecord,
  meetingNumberForStudent,
  toDateTimeLocal,
  type Assignment,
  type ApplicationStatus,
  type Cohort,
  type CurriculumItem,
  type Goal,
  type Grade,
  type Meeting,
  type MeetingStudent,
  type MentorshipApplication,
  type PrivateMeetingNote,
  type PortalRole,
  type Profile,
  type Student,
  type WorkspaceData,
} from "./model";
import { fullCurriculum } from "./curriculum-data";
import { RecurringMeetingModal, StudentDashboard } from "./MentorshipDashboardViews";
import { MeetingHome, MeetingRoom, CurriculumBrowser } from "./MeetingExperience";
import MenteeCenter, { StudentPlanSummary } from "./MenteeCenter";
import { StudentGpaSummary } from "./StudentAcademics";
import { SharedGoals } from "./StudentJourney";
import { MentorRequestInbox, StudentGuidedNotesSummary } from "./MentorJourney";
import { StudentQuestionManager } from "./StudentQuestionManager";
import { createRecoveryFlow, isRecoveryHash } from "./password-recovery";
import styles from "./mentorship.module.css";

type View = "today" | "meetings" | "students" | "curriculum" | "questions" | "reports" | "applications" | "setup";
type PortalMode = "administration" | "mentor";
type MeetingDraft = {
  id?: string;
  meeting_at: string;
  duration_minutes: number;
  duration_seconds: number;
  location: "virtual" | "in_person" | "phone";
  private_notes: string;
  status: "scheduled" | "complete" | "cancelled";
  studentIds: string[];
  individual: Record<string, Pick<MeetingStudent, "meeting_number" | "attendance" | "personal_notes" | "goal" | "progress">>;
};

function blankIndividual(meetingNumber = 1): MeetingDraft["individual"][string] {
  return { meeting_number: meetingNumber, attendance: "present", personal_notes: "", goal: "", progress: "on_track" };
}

function freshDraft(students: Student[], meetings: Meeting[], meeting?: Meeting, privateNotes: PrivateMeetingNote[] = []): MeetingDraft {
  const current = meeting?.meeting_students || [];
  const studentIds = current.length ? current.map((item) => item.student_id) : students.slice(0, 1).map((student) => student.id);
  const individual: MeetingDraft["individual"] = {};
  studentIds.forEach((studentId) => {
    const saved = current.find((item) => item.student_id === studentId);
    individual[studentId] = saved
      ? { meeting_number: saved.meeting_number || (meeting ? meetingNumberForRecord(studentId, meeting.id, meetings) : meetingNumberForStudent(studentId, meetings)), attendance: saved.attendance, personal_notes: saved.personal_notes, goal: saved.goal, progress: saved.progress }
      : blankIndividual(meetingNumberForStudent(studentId, meetings));
  });
  return {
    id: meeting?.id,
    meeting_at: toDateTimeLocal(meeting?.meeting_at || new Date().toISOString()),
    duration_minutes: meeting?.duration_minutes || 45,
    duration_seconds: meeting?.duration_seconds ?? (meeting?.status === "complete" ? (meeting.duration_minutes || 0) * 60 : 0),
    location: meeting?.location || "virtual",
    private_notes: meeting ? (privateNotes.find((note) => note.meeting_id === meeting.id)?.content || meeting.shared_notes || "") : "",
    status: meeting?.status || "complete",
    studentIds,
    individual,
  };
}

function relationshipRows(rows: unknown[] | null | undefined): Assignment[] {
  return (rows || []).map((row) => row as Assignment);
}

function meetingRows(rows: unknown[] | null | undefined): Meeting[] {
  return (rows || []).map((row) => ({
    ...(row as Meeting),
    meeting_students: ((row as Meeting).meeting_students || []).map((item) => item as MeetingStudent),
  }));
}

function errorText(issue: unknown) {
  const error = issue as { code?: string; message?: string };
  if (error.code === "42P01" || error.code === "PGRST205") {
    return "The mentorship workspace needs its one-time private setup before it can open records.";
  }
  if (error.code === "42501") return "This account does not have permission for that action.";
  if (error.message?.includes("Invalid login")) return "That email and password do not match a mentor account.";
  if (error.message?.includes("Failed to fetch")) return "The workspace could not reach its secure records. Check your connection and try again.";
  return error.message || "Something went wrong. Please try again.";
}

function csvCell(value: string | number | null | undefined) {
  return `"${String(value ?? "").replaceAll('"', '""')}"`;
}

function downloadCsv(filename: string, columns: string[], rows: (string | number | null | undefined)[][]) {
  const output = [columns.map(csvCell).join(","), ...rows.map((row) => row.map(csvCell).join(","))].join("\n");
  const url = URL.createObjectURL(new Blob([output], { type: "text/csv" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
}

export default function MentorshipPortal() {
  const [session, setSession] = useState<Session | null>(null);
  // Show the sign-in screen immediately. A restored session replaces it as
  // soon as Supabase responds, rather than ever leaving a fresh browser blank.
  const [ready, setReady] = useState(true);
  const [data, setData] = useState<WorkspaceData | null>(null);
  const [view, setView] = useState<View>("today");
  const [portalMode, setPortalMode] = useState<PortalMode | null>(null);
  const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);
  const [meetingDraft, setMeetingDraft] = useState<MeetingDraft | null>(null);
  const [showRecurringMeeting, setShowRecurringMeeting] = useState(false);
  const [showStudentForm, setShowStudentForm] = useState(false);
  const [showLoginHelp, setShowLoginHelp] = useState(false);
  const [passwordSetupUser, setPasswordSetupUser] = useState<string | null>(null);
  const finishPasswordSetup = useRef<() => void>(() => {});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const recovery = createRecoveryFlow(window.location.hash);
    const client = getMentorshipClient();
    let mounted = true;
    let authRevision = 0;
    const finish = () => {
      recovery.finish();
      window.sessionStorage.removeItem("fom-mentorship-password-setup");
      if (isRecoveryHash(window.location.hash)) window.history.replaceState(window.history.state, "", window.location.pathname + window.location.search);
      if (mounted) setPasswordSetupUser(null);
    };
    finishPasswordSetup.current = finish;
    // A fresh browser has no session to restore. Never leave that person on a
    // loading state while the auth SDK finishes its background check.
    const readyFallback = window.setTimeout(() => {
      if (mounted) setReady(true);
    }, 600);
    const { data: listener } = client.auth.onAuthStateChange((event, nextSession) => {
      if (!mounted) return;
      authRevision += 1;
      if (recovery.shouldPrompt(event, nextSession, window.sessionStorage.getItem("fom-mentorship-password-setup")) && nextSession) {
        window.sessionStorage.setItem("fom-mentorship-password-setup", nextSession.user.id);
        setPasswordSetupUser(nextSession.user.id);
      }
      if (event === "SIGNED_OUT") finish();
      setSession(nextSession);
      setReady(true);
      if (!nextSession) {
        setData(null);
        setView("today");
        setPortalMode(null);
        setMeetingDraft(null);
        setSelectedStudentId(null);
      }
    });
    const restoreRevision = authRevision;
    void client.auth.getSession().then(({ data: result }) => {
      if (!mounted || authRevision !== restoreRevision) return;
      if (recovery.shouldPrompt("RESTORE", result.session, window.sessionStorage.getItem("fom-mentorship-password-setup")) && result.session) {
        window.sessionStorage.setItem("fom-mentorship-password-setup", result.session.user.id);
        setPasswordSetupUser(result.session.user.id);
      }
      setSession(result.session);
      setReady(true);
    }).catch(() => {
      if (mounted) setReady(true);
    });
    return () => {
      mounted = false;
      window.clearTimeout(readyFallback);
      listener.subscription.unsubscribe();
    };
  }, []);

  const load = useCallback(async () => {
    if (!session) return;
    setLoading(true);
    setError("");
    try {
      const client = getMentorshipClient();
      // The existing Finance/Administration owner becomes the first
      // mentorship administrator automatically. Other accounts simply get
      // false back until an administrator adds their profile.
      const { error: bootstrapError } = await client.rpc("mentorship_bootstrap_owner");
      if (bootstrapError && bootstrapError.code !== "PGRST202") throw bootstrapError;
      const { data: profileData, error: profileError } = await client
        .from("mentorship_profiles")
        .select("user_id,display_name,email,role,active")
        .eq("user_id", session.user.id)
        .maybeSingle();
      if (profileError) throw profileError;
      if (!profileData?.active) throw new Error("Your mentorship account is not active yet. Contact Future of Music for access.");
      const profile = profileData as Profile;

      const curriculumRequest = profile.role === "mentee" ? Promise.resolve({ data: [], error: null }) : client
        .from("mentorship_curriculum")
        .select("id,track,meeting_number,title,start_prompt,discussion_questions,activity,resources,action_item,published")
        .eq("published", true)
        .order("track")
        .order("meeting_number");
      const cohortsRequest = profile.role === "mentee" ? Promise.resolve({ data: [], error: null }) : client
        .from("mentorship_cohorts")
        .select("id,title,starts_on,ends_on,active")
        .order("starts_on", { ascending: false });

      let students: Student[] = [];
      let assignments: Assignment[] = [];
      let meetings: Meeting[] = [];
      let grades: Grade[] = [];
      let goals: Goal[] = [];
      let applications: MentorshipApplication[] = [];
      let team: Profile[] = [profile];
      let privateNotes: PrivateMeetingNote[] = [];
      let latestMeetingGoal: { text: string; when: string } | null = null;
      const isProgramLead = profile.role === "admin";

      if (isProgramLead) {
        const [studentsResult, assignmentsResult, meetingsResult, gradesResult, goalsResult, applicationsResult] = await Promise.all([
          client.from("mentorship_students").select("id,account_id,full_name,school,grade,guardian_name,guardian_email,guardian_phone,active,created_at").order("full_name"),
          client.from("mentorship_assignments").select("id,mentor_id,student_id,cohort_id,student:mentorship_students(id,account_id,full_name,school,grade,guardian_name,guardian_email,guardian_phone,active,created_at),cohort:mentorship_cohorts(id,title,starts_on,ends_on,active)"),
          client.from("mentorship_meetings").select("id,mentor_id,cohort_id,meeting_at,duration_minutes,duration_seconds,location,shared_notes,status,recurrence_id,recurrence_label,created_at,updated_at,meeting_students:mentorship_meeting_students(id,student_id,attendance,personal_notes,goal,progress,student:mentorship_students(id,account_id,full_name,school,grade,guardian_name,guardian_email,guardian_phone,active,created_at))").order("meeting_at", { ascending: false }),
          client.from("mentorship_grades").select("id,student_id,subject,letter_grade,percentage,missing_assignments,reported_on").order("reported_on", { ascending: false }),
          client.from("mentorship_goals").select("id,student_id,title,detail,status,target_date,updated_at").order("updated_at", { ascending: false }),
          profile.role === "admin"
            ? client.from("mentorship_applications").select("id,full_name,student_phone,student_email,school,guardian_name,guardian_phone,why_participate,status,submitted_at,updated_at").order("submitted_at", { ascending: false })
            : Promise.resolve({ data: [], error: null }),
        ]);
        for (const result of [studentsResult, assignmentsResult, meetingsResult, gradesResult, goalsResult, applicationsResult]) if (result.error) throw result.error;
        students = (studentsResult.data || []) as Student[];
        assignments = relationshipRows(assignmentsResult.data);
        meetings = meetingRows(meetingsResult.data);
        grades = (gradesResult.data || []) as Grade[];
        goals = (goalsResult.data || []) as Goal[];
        applications = (applicationsResult.data || []) as MentorshipApplication[];
        const { data: teamData, error: teamError } = await client.from("mentorship_profiles").select("user_id,display_name,email,role,active").eq("active", true).order("display_name");
        if (teamError) throw teamError;
        team = (teamData || [profile]) as Profile[];
      } else if (profile.role === "mentor") {
        const { data: assignmentData, error: assignmentError } = await client
          .from("mentorship_assignments")
          .select("id,mentor_id,student_id,cohort_id,student:mentorship_students(id,account_id,full_name,school,grade,guardian_name,guardian_email,guardian_phone,active,created_at),cohort:mentorship_cohorts(id,title,starts_on,ends_on,active)")
          .eq("mentor_id", session.user.id);
        if (assignmentError) throw assignmentError;
        assignments = relationshipRows(assignmentData);
        students = assignments.map((assignment) => assignment.student).filter((student): student is Student => Boolean(student));
        const studentIds = students.map((student) => student.id);
        const [meetingsResult, gradesResult, goalsResult] = await Promise.all([
          client.from("mentorship_meetings").select("id,mentor_id,cohort_id,meeting_at,duration_minutes,duration_seconds,location,shared_notes,status,recurrence_id,recurrence_label,created_at,updated_at,meeting_students:mentorship_meeting_students(id,student_id,attendance,personal_notes,goal,progress,student:mentorship_students(id,account_id,full_name,school,grade,guardian_name,guardian_email,guardian_phone,active,created_at))").eq("mentor_id", session.user.id).order("meeting_at", { ascending: false }),
          studentIds.length ? client.from("mentorship_grades").select("id,student_id,subject,letter_grade,percentage,missing_assignments,reported_on").in("student_id", studentIds).order("reported_on", { ascending: false }) : Promise.resolve({ data: [], error: null }),
          studentIds.length ? client.from("mentorship_goals").select("id,student_id,title,detail,status,target_date,updated_at").in("student_id", studentIds).order("updated_at", { ascending: false }) : Promise.resolve({ data: [], error: null }),
        ]);
        for (const result of [meetingsResult, gradesResult, goalsResult]) if (result.error) throw result.error;
        meetings = meetingRows(meetingsResult.data);
        grades = (gradesResult.data || []) as Grade[];
        goals = (goalsResult.data || []) as Goal[];
      } else {
        const { data: studentData, error: studentError } = await client
          .from("mentorship_students")
          .select("id,account_id,full_name,school,grade,guardian_name,guardian_email,guardian_phone,active,created_at")
          .eq("account_id", session.user.id)
          .maybeSingle();
        if (studentError) throw studentError;
        students = studentData ? [studentData as Student] : [];
        const studentId = studentData?.id;
        if (studentId) {
          const [meetingsResult, gradesResult, goalsResult, assignmentResult, meetingGoalResult] = await Promise.all([
            client.from("mentorship_meetings").select("id,mentor_id,meeting_at,duration_minutes,location,status,meeting_students:mentorship_meeting_students!inner(student_id)").eq("meeting_students.student_id", studentId).eq("status", "scheduled").gte("meeting_at", new Date().toISOString()).order("meeting_at").limit(1),
            client.from("mentorship_grades").select("id,student_id,subject,letter_grade,percentage,missing_assignments,reported_on").eq("student_id", studentId).order("reported_on", { ascending: false }),
            client.from("mentorship_goals").select("id,student_id,title,detail,status,target_date,updated_at").eq("student_id", studentId).order("updated_at", { ascending: false }),
            client.from("mentorship_assignments").select("id,mentor_id,student_id,cohort_id,cohort:mentorship_cohorts(id,title,starts_on,ends_on,active)").eq("student_id", studentId),
            client.from("mentorship_meeting_students").select("goal,meeting:mentorship_meetings!inner(meeting_at,status)").eq("student_id", studentId).eq("meeting.status", "complete").neq("goal", ""),
          ]);
          for (const result of [meetingsResult, gradesResult, goalsResult, assignmentResult, meetingGoalResult]) if (result.error) throw result.error;
          meetings = meetingRows(meetingsResult.data);
          grades = (gradesResult.data || []) as Grade[];
          goals = (goalsResult.data || []) as Goal[];
          assignments = relationshipRows(assignmentResult.data);
          const goalRows = (meetingGoalResult.data || []) as unknown as { goal: string; meeting: { meeting_at: string } | null }[];
          latestMeetingGoal = goalRows.filter((entry) => entry.goal?.trim() && entry.meeting?.meeting_at).map((entry) => ({ text: entry.goal.trim(), when: entry.meeting!.meeting_at })).sort((a,b) => b.when.localeCompare(a.when))[0] || null;
        }
      }

      if ((profile.role === "admin" || profile.role === "mentor") && students.length) {
        // Older databases may not have the optional contact columns yet.
        const { data: contactData, error: contactError } = await client.from("mentorship_students")
          .select("id,student_phone,contact_email").in("id", students.map(student => student.id));
        if (!contactError && contactData) {
          const contacts = new Map(contactData.map(contact => [contact.id, contact]));
          students = students.map(student => ({ ...student, ...contacts.get(student.id) }));
        }
      }

      if (profile.role === "admin" || profile.role === "mentor") {
        const { data: notesData, error: notesError } = await client
          .from("mentorship_private_notes")
          .select("id,meeting_id,author_id,content,created_at,updated_at")
          .order("updated_at", { ascending: false });
        if (notesError && notesError.code !== "42P01" && notesError.code !== "PGRST205") throw notesError;
        privateNotes = (notesData || []) as PrivateMeetingNote[];
      }

      const [curriculumResult, cohortsResult] = await Promise.all([curriculumRequest, cohortsRequest]);
      if (curriculumResult.error) throw curriculumResult.error;
      if (cohortsResult.error) throw cohortsResult.error;
      setData({
        profile,
        team,
        students,
        cohorts: (cohortsResult.data || []) as Cohort[],
        assignments,
        meetings,
        grades,
        goals,
        curriculum: (profile.role === "mentee" ? [] : (curriculumResult.data?.length || 0) >= fullCurriculum.length ? curriculumResult.data : fullCurriculum) as CurriculumItem[],
        applications,
        privateNotes,
        latestMeetingGoal,
      });
    } catch (issue) {
      setData(null);
      setError(errorText(issue));
    } finally {
      setLoading(false);
    }
  }, [session]);

  useEffect(() => { void load(); }, [load]);

  function openMeeting(meeting?: Meeting, source = data) {
    if (!source) return;
    setMeetingDraft(freshDraft(source.students.filter((student) => student.active), source.meetings, meeting, source.privateNotes));
    setView("meetings");
    setError("");
    setNotice("");
  }

  function changeView(next: View) {
    setMeetingDraft(null);
    setView(next);
    setError("");
    setNotice("");
  }

  async function signOut() {
    await getMentorshipClient().auth.signOut({ scope: "local" });
  }

  async function saveMeeting(event: FormEvent, draftForSave?: MeetingDraft) {
    event.preventDefault();
    const activeDraft = draftForSave || meetingDraft;
    if (!data || !activeDraft || !session || !canManage || activeDraft.studentIds.length === 0) {
      setError("Choose at least one student before saving the meeting.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const client = getMentorshipClient();
      const cohortId = data.assignments.find((assignment) => assignment.student_id === activeDraft.studentIds[0])?.cohort_id || null;
      const payload = {
        mentor_id: data.meetings.find((meeting) => meeting.id === activeDraft.id)?.mentor_id || session.user.id,
        cohort_id: cohortId,
        meeting_at: new Date(activeDraft.meeting_at).toISOString(),
        duration_minutes: Number(activeDraft.duration_minutes) || 0,
        duration_seconds: Math.max(0, Math.round(Number(activeDraft.duration_seconds) || 0)),
        location: activeDraft.location,
        // Student-facing meeting records never receive staff notes.
        shared_notes: data.meetings.find((meeting) => meeting.id === activeDraft.id)?.shared_notes || "",
        status: activeDraft.status,
      };
      const query = activeDraft.id
        ? client.from("mentorship_meetings").update(payload).eq("id", activeDraft.id).select().single()
        : client.from("mentorship_meetings").insert(payload).select().single();
      const { data: savedMeeting, error: saveError } = await query;
      if (saveError) throw saveError;
      const attendanceRows = activeDraft.studentIds.map((studentId) => {
        const studentRecord = activeDraft.individual[studentId] || blankIndividual();
        return { meeting_id: savedMeeting.id, student_id: studentId, attendance: studentRecord.attendance, goal: studentRecord.goal, progress: studentRecord.progress, personal_notes: studentRecord.personal_notes };
      });
      const { error: attendeeError } = await client.from("mentorship_meeting_students").upsert(attendanceRows, { onConflict: "meeting_id,student_id" });
      if (attendeeError) throw attendeeError;
      const note = activeDraft.private_notes.trim();
      if (note) {
        const { error: noteError } = await client.from("mentorship_private_notes").upsert({
          meeting_id: savedMeeting.id,
          author_id: session.user.id,
          content: note,
        }, { onConflict: "meeting_id" });
        if (noteError) throw noteError;
      } else if (activeDraft.id) {
        const { error: removeNoteError } = await client.from("mentorship_private_notes").delete().eq("meeting_id", activeDraft.id);
        if (removeNoteError) throw removeNoteError;
      }
      const removedStudentIds = (data.meetings.find((meeting) => meeting.id === activeDraft.id)?.meeting_students || [])
        .map((entry) => entry.student_id).filter((studentId) => !activeDraft.studentIds.includes(studentId));
      if (removedStudentIds.length) {
        const { error: removeError } = await client.from("mentorship_meeting_students").delete().eq("meeting_id", savedMeeting.id).in("student_id", removedStudentIds);
        if (removeError) throw removeError;
      }
      setMeetingDraft(null);
      setNotice("Meeting saved. You can reopen it any time to update the notes.");
      await load();
    } catch (issue) {
      setError(errorText(issue));
    } finally {
      setSaving(false);
    }
  }

  async function createStudent(event: FormEvent) {
    event.preventDefault();
    if (data?.profile.role !== "admin") return;
    const form = new FormData(event.currentTarget as HTMLFormElement);
    setSaving(true);
    setError("");
    try {
      const { error: saveError } = await getMentorshipClient().from("mentorship_students").insert({
        full_name: String(form.get("full_name") || "").trim(),
        school: String(form.get("school") || "").trim(),
        grade: String(form.get("grade") || "").trim(),
        guardian_name: String(form.get("guardian_name") || "").trim(),
        guardian_email: String(form.get("guardian_email") || "").trim(),
        guardian_phone: String(form.get("guardian_phone") || "").trim(),
      });
      if (saveError) throw saveError;
      setShowStudentForm(false);
      setNotice("Student added.");
      await load();
    } catch (issue) {
      setError(errorText(issue));
    } finally {
      setSaving(false);
    }
  }

  async function saveGrade(event: FormEvent) {
    event.preventDefault();
    if (!selectedStudent || !canManage) return;
    const form = new FormData(event.currentTarget as HTMLFormElement);
    setSaving(true);
    setError("");
    try {
      const selectedSubject = String(form.get("subject") || "").trim();
      const subject = selectedSubject === "__new" ? String(form.get("new_subject") || "").trim() : selectedSubject;
      if (!subject) throw new Error("Choose an existing course or enter a new course name.");
      const rawGrade = String(form.get("letter_grade") || "").trim();
      const rawPercentage = String(form.get("percentage") || "").trim();
      const numericGrade = rawPercentage ? Number(rawPercentage) : /^\d+(\.\d+)?$/.test(rawGrade) ? Number(rawGrade) : null;
      if (numericGrade !== null && (numericGrade < 0 || numericGrade > 100)) throw new Error("Please enter a percentage between 0 and 100.");
      const letterGrade = /^\d/.test(rawGrade) && numericGrade !== null
        ? numericGrade >= 90 ? "A" : numericGrade >= 80 ? "B" : numericGrade >= 70 ? "C" : numericGrade >= 60 ? "D" : "F"
        : rawGrade;
      const { error: saveError } = await getMentorshipClient().from("mentorship_grades").insert({
        student_id: selectedStudent.id,
        subject,
        letter_grade: letterGrade,
        percentage: numericGrade,
        missing_assignments: Number(form.get("missing_assignments") || 0),
        reported_on: new Date().toISOString().slice(0, 10),
      });
      if (saveError) throw saveError;
      setNotice("Grade update saved.");
      await load();
    } catch (issue) {
      setError(errorText(issue));
    } finally {
      setSaving(false);
    }
  }

  async function createRecurringMeetings(event: FormEvent) {
    event.preventDefault();
    if (!data || !session) return;
    const form = new FormData(event.currentTarget as HTMLFormElement);
    const studentId = String(form.get("student_id") || "");
    const firstMeeting = String(form.get("meeting_at") || "");
    const count = Math.min(12, Math.max(1, Number(form.get("count") || 1)));
    if (!studentId || !firstMeeting) {
      setError("Choose a participant and first meeting date.");
      return;
    }
    setSaving(true); setError("");
    try {
      const client = getMentorshipClient();
      const firstDate = new Date(firstMeeting);
      const recurrenceId = crypto.randomUUID();
      const cohortId = data.assignments.find((assignment) => assignment.student_id === studentId && assignment.mentor_id === session.user.id)?.cohort_id || null;
      const minutes = Number(form.get("duration_minutes") || 30);
      const series = Array.from({ length: count }, (_, index) => {
        const date = new Date(firstDate);
        date.setDate(date.getDate() + index * 7);
        return {
          mentor_id: session.user.id,
          cohort_id: cohortId,
          meeting_at: date.toISOString(),
          duration_minutes: minutes,
          duration_seconds: 0,
          location: String(form.get("location") || "virtual"),
          shared_notes: "",
          status: "scheduled",
          recurrence_id: count > 1 ? recurrenceId : null,
          recurrence_label: count > 1 ? "Weekly meeting" : "",
        };
      });
      const { data: savedMeetings, error: saveError } = await client.from("mentorship_meetings").insert(series).select("id");
      if (saveError) throw saveError;
      const attendanceRows = (savedMeetings || []).map((meeting) => ({
        meeting_id: meeting.id,
        student_id: studentId,
        attendance: "rescheduled",
        goal: "",
        progress: "on_track",
        personal_notes: "",
      }));
      const { error: attendeeError } = await client.from("mentorship_meeting_students").insert(attendanceRows);
      if (attendeeError) throw attendeeError;
      setShowRecurringMeeting(false);
      setNotice(`${count} weekly meeting${count === 1 ? "" : "s"} scheduled.`);
      await load();
    } catch (issue) {
      setError(errorText(issue));
    } finally {
      setSaving(false);
    }
  }

  async function cancelMeeting(meeting: Meeting, entireSeries = false) {
    if (!window.confirm(entireSeries ? "Cancel every upcoming meeting in this weekly series?" : "Cancel this meeting?")) return;
    setSaving(true); setError("");
    try {
      const client = getMentorshipClient();
      const query = entireSeries && meeting.recurrence_id
        ? client.from("mentorship_meetings").update({ status: "cancelled" }).eq("recurrence_id", meeting.recurrence_id).eq("status", "scheduled")
        : client.from("mentorship_meetings").update({ status: "cancelled" }).eq("id", meeting.id);
      const { error: cancelError } = await query;
      if (cancelError) throw cancelError;
      setNotice(entireSeries ? "Upcoming meetings in that series were cancelled." : "Meeting cancelled.");
      await load();
    } catch (issue) {
      setError(errorText(issue));
    } finally {
      setSaving(false);
    }
  }

  if (!ready) return <main className={styles.loading}><p>Opening mentorship workspace…</p></main>;
  if (!session) return <SignInPanel error={error} onError={setError} onHelp={showLoginHelp} setHelp={setShowLoginHelp} />;
  if (passwordSetupUser === session.user.id) return <PasswordSetup onComplete={() => finishPasswordSetup.current()} onBackToSignIn={async () => { const { error: issue } = await getMentorshipClient().auth.signOut({ scope: "local" }); if (issue) throw issue; finishPasswordSetup.current(); }} />;
  if (loading && !data) return <main className={styles.loading}><p>Loading your workspace…</p></main>;
  if (!data) return <SetupState error={error} onRetry={() => void load()} onSignOut={() => void signOut()} />;

  if (data.profile.role === "mentee") {
    const student = data.students[0];
    if (!student) return <SetupState error="Your account isn’t linked to a student profile yet. Please contact Future of Music." onRetry={() => void load()} onSignOut={() => void signOut()} />;
    const assignedMentors = [...new Set(data.assignments.map((assignment) => assignment.mentor_id))];
    return <MenteeCenter student={student} meetings={data.meetings} grades={data.grades} goals={data.goals} mentorId={assignedMentors.length === 1 ? assignedMentors[0] : undefined} latestMeetingGoal={data.latestMeetingGoal} onSignOut={() => void signOut()} />;
  }

  const role = data.profile.role;
  const isAdministrationPortal = role === "admin" && portalMode === "administration";
  const mentorAssignments = data.assignments.filter((assignment) => assignment.mentor_id === data.profile.user_id);
  const mentorStudentIds = new Set(mentorAssignments.map((assignment) => assignment.student_id));
  const mentorWorkspaceData: WorkspaceData = role === "admin"
    ? {
      ...data,
      team: [data.profile],
      assignments: mentorAssignments,
      students: data.students.filter((student) => mentorStudentIds.has(student.id)),
      meetings: data.meetings.filter((meeting) => meeting.mentor_id === data.profile.user_id),
      grades: data.grades.filter((grade) => mentorStudentIds.has(grade.student_id)),
      goals: data.goals.filter((goal) => mentorStudentIds.has(goal.student_id)),
      applications: [],
      privateNotes: data.privateNotes.filter((note) => data.meetings.some((meeting) => meeting.id === note.meeting_id && meeting.mentor_id === data.profile.user_id)),
    }
    : data;
  const workspaceData = isAdministrationPortal ? data : mentorWorkspaceData;
  const workspaceRole: PortalRole = isAdministrationPortal ? "admin" : role === "admin" ? "mentor" : role;
  const canManage = workspaceRole === "admin" || workspaceRole === "mentor";
  const isAdmin = isAdministrationPortal;
  const selectedStudent = workspaceData.students.find((student) => student.id === selectedStudentId) || null;
  const profileName = data.profile.display_name.split(" ")[0] || "there";

  function choosePortal(next: PortalMode) {
    setPortalMode(next);
    setView("today");
    setSelectedStudentId(null);
    setMeetingDraft(null);
    setError("");
    setNotice("");
  }

  if (role === "admin" && !portalMode) return <PortalPicker profile={data.profile} onChoose={choosePortal} onSignOut={() => void signOut()} />;

  const navItems: { id: View; label: string; visible: boolean }[] = [
    { id: "today", label: "Home", visible: true },
    { id: "meetings", label: "Meetings", visible: true },
    { id: "students", label: "Students", visible: true },
    { id: "curriculum", label: "Curriculum", visible: true },
    { id: "questions", label: "Student questions", visible: isAdministrationPortal },
    { id: "reports", label: "Reports", visible: isAdministrationPortal },
    { id: "applications", label: "Applications", visible: isAdministrationPortal },
    { id: "setup", label: "People & matching", visible: isAdministrationPortal },
  ];

  return <div className={styles.portal}>
    <a className={styles.skip} href="#workspace">Skip to workspace</a>
    <header className={styles.header}>
      <a href="/" className={styles.brand} aria-label="Future of Music home"><img src="/images/logo-square.png" alt="" /><span>Future of Music<small>Mentorship</small></span></a>
      <div className={styles.profile}><span className={styles.avatar}>{data.profile.display_name.split(" ").map((part) => part[0]).slice(0, 2).join("")}</span><span><strong>{data.profile.display_name}</strong><small>{isAdministrationPortal ? "Administration portal" : workspaceRole}</small></span>{role === "admin" && <button type="button" onClick={() => setPortalMode(null)}>Switch portal</button>}<button type="button" onClick={() => void signOut()}>Sign out</button></div>
    </header>
    <div className={styles.shell}>
      <aside className={styles.sidebar} aria-label="Mentorship navigation">
        <p>WORKSPACE</p>
        <nav>{navItems.filter((item) => item.visible).map((item) => <button key={item.id} type="button" aria-current={view === item.id ? "page" : undefined} onClick={() => changeView(item.id)}>{item.label}</button>)}</nav>
        <a href="/programs" className={styles.backLink}>← Future of Music programs</a>
      </aside>
      <main id="workspace" className={styles.workspace}>
        {error && <div className={styles.error} role="alert">{error}</div>}
        {notice && <div className={styles.notice} role="status">{notice}</div>}
        {view === "today" && <><TodayView name={profileName} role={workspaceRole} students={workspaceData.students} meetings={workspaceData.meetings} goals={workspaceData.goals} onNewMeeting={() => openMeeting(undefined, workspaceData)} onOpenMeeting={(meeting) => openMeeting(meeting, workspaceData)} onStudents={() => changeView("students")} /><MentorRequestInbox students={workspaceData.students} admin={isAdmin} userId={data.profile.user_id} /></>}
        {view === "meetings" && (meetingDraft ? <MeetingRoom data={workspaceData} draft={meetingDraft} setDraft={setMeetingDraft} saving={saving} onSave={saveMeeting} onClose={() => setMeetingDraft(null)} /> : <MeetingHome meetings={workspaceData.meetings} students={workspaceData.students} canManage={canManage} saving={saving} onNew={() => openMeeting(undefined, workspaceData)} onOpen={(meeting) => openMeeting(meeting, workspaceData)} onRecurring={() => setShowRecurringMeeting(true)} onCancel={(meeting, entireSeries) => void cancelMeeting(meeting, entireSeries)} />)}
        {view === "students" && <><StudentDashboard students={workspaceData.students} assignments={workspaceData.assignments} meetings={workspaceData.meetings} grades={workspaceData.grades} goals={workspaceData.goals} canManage={canManage} isAdmin={isAdmin} selected={selectedStudent} setSelected={setSelectedStudentId} onNew={() => setShowStudentForm(true)} onSaveGrade={saveGrade} saving={saving} />{selectedStudent && <StudentPlanSummary student={selectedStudent} />}{selectedStudent && <StudentGpaSummary student={selectedStudent} />}{selectedStudent && <section style={{background:"#f4f9f6",padding:"24px",borderRadius:"12px",color:"#172d38"}}><SharedGoals studentId={selectedStudent.id} /></section>}{selectedStudent && <StudentGuidedNotesSummary key={selectedStudent.id} student={selectedStudent} items={workspaceData.curriculum} meetingNumber={meetingNumberForStudent(selectedStudent.id,workspaceData.meetings)} />}{selectedStudent && <section className={styles.meetingGoals}><p>SHARED GOALS FROM MEETINGS</p><h2>Next steps</h2>{workspaceData.meetings.filter((meeting) => meeting.status === "complete").map((meeting) => ({ meeting, goal: meeting.meeting_students?.find((entry) => entry.student_id === selectedStudent.id)?.goal })).filter((entry) => entry.goal).map(({ meeting, goal }) => <p key={meeting.id}><strong>{displayDate(meeting.meeting_at)}</strong> · {goal}</p>)}</section>}</>}
        {view === "curriculum" && <CurriculumBrowser items={workspaceData.curriculum} />}
        {view === "questions" && isAdministrationPortal && <StudentQuestionManager items={workspaceData.curriculum} />}
        {view === "reports" && isAdministrationPortal && <ReportingView data={data} />}
        {view === "applications" && isAdministrationPortal && <ApplicationsView data={data} onRefresh={load} setError={setError} setNotice={setNotice} />}
        {view === "setup" && isAdministrationPortal && <SetupView data={data} onRefresh={load} setError={setError} setNotice={setNotice} />}
      </main>
    </div>
    {showStudentForm && <Modal title="Add a student" onClose={() => setShowStudentForm(false)}><form className={styles.form} onSubmit={createStudent}><label>Student name<input required name="full_name" autoComplete="name" /></label><label>School<input required name="school" /></label><label>Grade<input required name="grade" placeholder="Example: 8th grade" /></label><label>Guardian name<input name="guardian_name" /></label><label>Guardian phone<input name="guardian_phone" type="tel" /></label><label>Guardian email<input name="guardian_email" type="email" /></label><button className={styles.primaryButton} disabled={saving}>{saving ? "Saving…" : "Add student"}</button></form></Modal>}
    {showRecurringMeeting && <RecurringMeetingModal students={workspaceData.students} saving={saving} onClose={() => setShowRecurringMeeting(false)} onSubmit={createRecurringMeetings} />}
  </div>;
}

function PasswordSetup({ onComplete, onBackToSignIn }: { onComplete: () => void; onBackToSignIn: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const password = String(fields.get("password") || "");
    if (password.length < 8) { setError("Choose a password with at least 8 characters."); return; }
    if (password !== fields.get("confirm")) { setError("The passwords do not match. Please try again."); return; }
    setBusy(true); setError("");
    try {
      const { error: issue } = await getMentorshipClient().auth.updateUser({ password });
      if (issue) throw issue;
      onComplete();
    } catch (issue) { setError(errorText(issue)); } finally { setBusy(false); }
  }
  async function backToSignIn() { setBusy(true); setError(""); try { await onBackToSignIn(); } catch { setError("Couldn’t return to sign-in. Please close this tab and open the mentorship site again."); } finally { setBusy(false); } }
  return <main className={styles.loginPage}><section className={styles.loginCard}><p>MENTORSHIP ACCESS</p><h1>Choose your password</h1><span>Create a password for your mentorship account. Keep it private.</span>{error && <div className={styles.error} role="alert">{error}</div>}<form className={styles.form} onSubmit={save}><label>New password<input name="password" type="password" autoComplete="new-password" minLength={8} required /></label><label>Confirm password<input name="confirm" type="password" autoComplete="new-password" minLength={8} required /></label><button className={styles.primaryButton} disabled={busy}>{busy ? "Saving…" : "Save password"}</button></form><button type="button" className={styles.textButton} disabled={busy} onClick={() => void backToSignIn()}>Already set your password? Back to sign in</button></section></main>;
}

function PortalPicker({ profile, onChoose, onSignOut }: { profile: Profile; onChoose: (mode: PortalMode) => void; onSignOut: () => void }) {
  return <main className={styles.portalPickerPage}>
    <header className={styles.pickerHeader}><a href="/" className={styles.loginBrand}><img src="/images/logo-square.png" alt="Future of Music" />Future of Music <span>Mentorship</span></a><button className={styles.textButton} type="button" onClick={onSignOut}>Sign out</button></header>
    <section className={styles.portalPicker}>
      <p>WELCOME BACK</p>
      <h1>Choose your<br /><em>workspace.</em></h1>
      <span>{profile.display_name}, select the space you need right now. You can switch at any time without signing out.</span>
      <div className={styles.portalChoices}>
        <button type="button" onClick={() => onChoose("administration")}><span>01</span><div><strong>Administration portal</strong><small>Review applications, enrollment, mentor pairings, all meetings, and reports.</small></div><b>→</b></button>
        <button type="button" onClick={() => onChoose("mentor")}><span>02</span><div><strong>Mentor portal</strong><small>Work with your assigned mentees, meetings, notes, grades, and curriculum.</small></div><b>→</b></button>
      </div>
    </section>
  </main>;
}

function SignInPanel({ error, onError, onHelp, setHelp }: { error: string; onError: (message: string) => void; onHelp: boolean; setHelp: (value: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  async function submit(event: FormEvent) {
    event.preventDefault();
    const form = new FormData(event.currentTarget as HTMLFormElement);
    setBusy(true); setNotice(""); onError("");
    const { error: issue } = await getMentorshipClient().auth.signInWithPassword({ email: String(form.get("email") || "").trim(), password: String(form.get("password") || "") });
    if (issue) onError(errorText(issue)); else window.sessionStorage.removeItem("fom-mentorship-password-setup");
    setBusy(false);
  }
  async function reset(event: FormEvent) {
    event.preventDefault();
    const email = String(new FormData(event.currentTarget as HTMLFormElement).get("email") || "").trim();
    setBusy(true); setNotice(""); onError("");
    const { error: issue } = await getMentorshipClient().auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/mentorship/` });
    if (issue) onError(errorText(issue)); else setNotice("If that email has a mentorship account, a password reset link is on its way.");
    setBusy(false);
  }
  return <main className={styles.loginPage}><a href="/" className={styles.loginBrand}><img src="/images/logo-square.png" alt="Future of Music" />Future of Music <span>Mentorship</span></a><section className={styles.loginCard}><p>MENTORSHIP ACCESS</p><h1>{onHelp ? "Reset your password" : "Sign in"}</h1><span>Mentors, mentees, and staff use their own secure account.</span>{error && <div className={styles.error} role="alert">{error}</div>}{notice && <div className={styles.notice} role="status">{notice}</div>}{onHelp ? <form className={styles.form} onSubmit={reset}><label>Email<input required name="email" type="email" autoComplete="email" /></label><button className={styles.primaryButton} disabled={busy}>{busy ? "Sending…" : "Send reset link"}</button></form> : <form className={styles.form} onSubmit={submit}><label>Email<input required name="email" type="email" autoComplete="email" /></label><label>Password<input required name="password" type="password" autoComplete="current-password" /></label><button className={styles.primaryButton} disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button></form>}<button className={styles.textButton} type="button" onClick={() => { setHelp(!onHelp); onError(""); setNotice(""); }}>{onHelp ? "Back to sign in" : "Forgot your password?"}</button><small>Need an account? Contact Future of Music. There is no public registration.</small></section></main>;
}

function SetupState({ error, onRetry, onSignOut }: { error: string; onRetry: () => void; onSignOut: () => void }) {
  return <main className={styles.loginPage}><section className={styles.loginCard}><p>MENTORSHIP ACCESS</p><h1>Account setup is not finished.</h1><span>{error || "Your secure workspace is being prepared."}</span><div className={styles.actions}><button className={styles.primaryButton} onClick={onRetry}>Try again</button><button className={styles.textButton} onClick={onSignOut}>Sign out</button></div></section></main>;
}

function TodayView({ name, role, students, meetings, goals, onNewMeeting, onOpenMeeting, onStudents }: { name: string; role: PortalRole; students: Student[]; meetings: Meeting[]; goals: Goal[]; onNewMeeting: () => void; onOpenMeeting: (meeting: Meeting) => void; onStudents: () => void }) {
  const nextMeeting = meetings.filter((meeting) => new Date(meeting.meeting_at) >= new Date() && meeting.status !== "cancelled").sort((a, b) => a.meeting_at.localeCompare(b.meeting_at))[0];
  const activeGoals = goals.filter((goal) => goal.status === "active");
  const staffView = role !== "mentee";
  return <><section className={styles.heading}><div><p>HOME</p><h1>{role === "mentee" ? `Welcome back, ${name}.` : `Good to see you, ${name}.`}</h1><span>{staffView ? "Start a meeting, review students, or pick up where you left off." : "Your mentorship space, in one place."}</span></div>{staffView && <button className={styles.primaryButton} onClick={onNewMeeting}>Start a meeting <b>→</b></button>}</section><section className={styles.focusGrid}><article className={styles.focus}><p>NEXT MEETING</p>{nextMeeting ? <><strong>{displayDate(nextMeeting.meeting_at)}</strong><h2>{nextMeeting.meeting_students?.map((item) => item.student?.full_name || "Student").join(" + ") || "Mentorship meeting"}</h2><span>{displayTime(nextMeeting.meeting_at)} · {nextMeeting.duration_minutes} minutes</span><button className={styles.textButton} onClick={() => onOpenMeeting(nextMeeting)}>Open meeting →</button></> : <><h2>No meeting scheduled.</h2><span>When one is scheduled, it will appear here.</span></>}</article><article className={styles.summary}><p>{staffView ? "ACTIVE STUDENTS" : "YOUR PROGRESS"}</p><strong>{staffView ? students.length : meetings.filter((meeting) => meeting.status === "complete").length}</strong><span>{staffView ? "students in the current workspace" : "meetings completed"}</span><button className={styles.textButton} onClick={onStudents}>{staffView ? "Open students →" : "View my profile →"}</button></article><article className={styles.summary}><p>ACTIVE GOALS</p><strong>{activeGoals.length}</strong><span>{activeGoals[0]?.title || "No goal needs attention right now."}</span></article></section><section className={styles.listSection}><div className={styles.sectionTitle}><div><p>MEETINGS</p><h2>Recent and upcoming</h2></div></div><MeetingRows meetings={meetings.slice(0, 6)} onOpen={onOpenMeeting} /></section></>;
}

function MeetingsView({ meetings, students, canManage, onNew, onOpen }: { meetings: Meeting[]; students: Student[]; canManage: boolean; onNew: () => void; onOpen: (meeting: Meeting) => void }) {
  return <><section className={styles.heading}><div><p>MEETINGS</p><h1>Student meetings.</h1><span>Every meeting holds shared notes plus the individual follow-up for each student.</span></div>{canManage && <button className={styles.primaryButton} onClick={onNew}>Start a meeting <b>→</b></button>}</section><section className={styles.listSection}><MeetingRows meetings={meetings} students={students} onOpen={onOpen} /></section></>;
}

function MeetingRows({ meetings, students, onOpen }: { meetings: Meeting[]; students?: Student[]; onOpen: (meeting: Meeting) => void }) {
  if (!meetings.length) return <p className={styles.empty}>No meetings are here yet.</p>;
  return <div className={styles.meetingRows}>{meetings.map((meeting) => <button key={meeting.id} type="button" onClick={() => onOpen(meeting)}><time>{displayDate(meeting.meeting_at)}<small>{displayTime(meeting.meeting_at)}</small></time><span><strong>{meeting.meeting_students?.map((item) => item.student?.full_name || students?.find((student) => student.id === item.student_id)?.full_name || "Student").join(" + ") || "Mentorship meeting"}</strong><small>{meeting.duration_minutes} minutes · {meeting.location.replaceAll("_", " ")}</small></span><em>{meeting.status}</em><b>→</b></button>)}</div>;
}

function MeetingEditor({ data, draft, setDraft, saving, onSave, onClose }: { data: WorkspaceData; draft: MeetingDraft; setDraft: (next: MeetingDraft) => void; saving: boolean; onSave: (event: FormEvent) => void; onClose: () => void }) {
  function toggleStudent(studentId: string) {
    const selected = draft.studentIds.includes(studentId);
    const studentIds = selected ? draft.studentIds.filter((id) => id !== studentId) : [...draft.studentIds, studentId];
    const individual = { ...draft.individual };
    if (!selected) individual[studentId] = blankIndividual(meetingNumberForStudent(studentId, data.meetings));
    setDraft({ ...draft, studentIds, individual });
  }
  function updateIndividual(studentId: string, key: keyof MeetingDraft["individual"][string], value: string) {
    setDraft({ ...draft, individual: { ...draft.individual, [studentId]: { ...(draft.individual[studentId] || blankIndividual()), [key]: value } } });
  }
  const selectedStudents = data.students.filter((student) => draft.studentIds.includes(student.id));
  const curriculum = data.curriculum.length ? data.curriculum : fullCurriculum;
  return <><section className={styles.editorHeading}><div><button className={styles.textButton} type="button" onClick={onClose}>← Back to meetings</button><p>MEETING</p><h1>{draft.id ? "Update meeting" : "Start a meeting"}</h1></div></section><form className={styles.meetingLayout} onSubmit={onSave}><section className={styles.editor}><div className={styles.editorTop}><label>Date & time<input required type="datetime-local" value={draft.meeting_at} onChange={(event) => setDraft({ ...draft, meeting_at: event.target.value })} /></label></div><label className={styles.fullField}>Private meeting notes<textarea value={draft.private_notes} onChange={(event) => setDraft({ ...draft, private_notes: event.target.value })} /></label></section><aside className={styles.curriculumRail}><p>CURRICULUM</p>{selectedStudents.map((student) => { const guideNumber = draft.individual[student.id]?.meeting_number || meetingNumberForStudent(student.id, data.meetings); const guides = curriculumForStudent(student, guideNumber, curriculum); return <section className={styles.curriculumStudent} key={student.id}><header><strong>{student.full_name}</strong><span>Meeting {guideNumber}</span></header>{guides.map((item) => <details key={`${student.id}-${item.id}`}><summary><strong>{item.track}</strong><span>{item.title}</span></summary><div><p>{item.start_prompt}</p></div></details>)}</section>; })}</aside></form></>;
}

function StudentProfileView({ students, assignments, meetings, grades, goals, canManage, isAdmin, selected, setSelected, onNew, onSaveGrade, saving }: { students: Student[]; assignments: Assignment[]; meetings: Meeting[]; grades: Grade[]; goals: Goal[]; canManage: boolean; isAdmin: boolean; selected: Student | null; setSelected: (id: string | null) => void; onNew: () => void; onSaveGrade: (event: FormEvent) => void; saving: boolean }) {
  const studentGrades = selected ? grades.filter((grade) => grade.student_id === selected.id) : [];
  const studentGoals = selected ? goals.filter((goal) => goal.student_id === selected.id) : [];
  const studentMeetings = selected ? meetings.filter((meeting) => meeting.meeting_students?.some((record) => record.student_id === selected.id)).sort((left, right) => right.meeting_at.localeCompare(left.meeting_at)) : [];
  const completedMeetings = studentMeetings.filter((meeting) => meeting.status === "complete");
  const gpa = studentGrades.length ? (studentGrades.reduce((total, grade) => total + gradePoint(grade.letter_grade), 0) / studentGrades.length).toFixed(2) : "—";
  const latestBySubject = Object.values(studentGrades.reduce<Record<string, Grade[]>>((groups, grade) => { (groups[grade.subject] ||= []).push(grade); return groups; }, {})).map((history) => history.sort((left, right) => right.reported_on.localeCompare(left.reported_on)));
  return <><section className={styles.heading}><div><p>{selected ? "STUDENT PROFILE" : "STUDENTS"}</p><h1>{selected ? selected.full_name : "Students."}</h1><span>{selected ? `${selected.grade} · ${selected.school}` : "Open a participant to review their meetings, academic progress, goals, and next curriculum guide."}</span></div>{isAdmin && <button className={styles.primaryButton} onClick={onNew}>Add student <b>+</b></button>}</section>{selected ? <section className={styles.studentProfile}><button className={styles.textButton} onClick={() => setSelected(null)}>← All students</button><div className={styles.studentStats}><div><span>GPA</span><strong>{gpa}</strong></div><div><span>COMPLETED MEETINGS</span><strong>{completedMeetings.length}</strong></div><div><span>NEXT CURRICULUM GUIDE</span><strong>Meeting {meetingNumberForStudent(selected.id, meetings)}</strong></div></div><div className={styles.profileGrid}><section><h2>Academic progress</h2>{latestBySubject.length ? <div className={styles.gradeRows}>{latestBySubject.map((history) => { const current = history[0]; const previous = history[1]; const change = current.percentage !== null && previous?.percentage !== null ? current.percentage - previous.percentage : null; return <div key={current.subject}><strong>{current.subject}</strong><span>{current.letter_grade}{current.percentage !== null ? ` · ${current.percentage}%` : ""}</span><small>{previous && change !== null ? `${change > 0 ? "+" : ""}${change} points since ${displayDate(previous.reported_on)}` : `Reported ${displayDate(current.reported_on)}`} · {current.missing_assignments} missing</small></div>; })}</div> : <p className={styles.empty}>No grades have been added yet.</p>}{canManage && <form className={styles.inlineForm} onSubmit={onSaveGrade}><input required name="subject" placeholder="Subject" /><input required name="letter_grade" placeholder="Grade" /><input name="percentage" type="number" min="0" max="100" placeholder="%" /><input name="missing_assignments" type="number" min="0" placeholder="Missing" /><button disabled={saving}>Add grade</button></form>}</section><section><h2>Goals & follow-up</h2>{studentGoals.length ? <div className={styles.gradeRows}>{studentGoals.map((goal) => <div key={goal.id}><strong>{goal.title}</strong><span>{goal.status.replaceAll("_", " ")}</span><small>{goal.detail || "No details added."}</small></div>)}</div> : <p className={styles.empty}>No goals have been added yet.</p>}<h2 className={styles.profileSubheading}>Meeting history</h2>{studentMeetings.length ? <div className={styles.gradeRows}>{studentMeetings.map((meeting) => { const record = meeting.meeting_students?.find((entry) => entry.student_id === selected.id); return <div key={meeting.id}><strong>Meeting {record?.meeting_number || "—"} · {displayDate(meeting.meeting_at)}</strong><span>{record?.attendance || meeting.status}</span><small>{record?.goal || meeting.shared_notes || "No notes recorded."}</small></div>; })}</div> : <p className={styles.empty}>No meetings have been recorded yet.</p>}</section></div></section> : <section className={styles.studentList}>{students.filter((student) => student.active).map((student) => { const studentMeetings = meetings.filter((meeting) => meeting.meeting_students?.some((entry) => entry.student_id === student.id && meeting.status === "complete")); return <button key={student.id} type="button" onClick={() => setSelected(student.id)}><span className={styles.studentInitials}>{student.full_name.split(" ").map((part) => part[0]).slice(0, 2).join("")}</span><span><strong>{student.full_name}</strong><small>{student.grade} · {student.school} · {studentMeetings.length} meetings completed</small></span><b>→</b></button>; })}{!students.length && <p className={styles.empty}>No students are assigned to this account yet.</p>}</section>}</>;
}

function StudentsView({ students, assignments, grades, goals, canManage, isAdmin, selected, setSelected, onNew, onSaveGrade, saving }: { students: Student[]; assignments: Assignment[]; grades: Grade[]; goals: Goal[]; canManage: boolean; isAdmin: boolean; selected: Student | null; setSelected: (id: string | null) => void; onNew: () => void; onSaveGrade: (event: FormEvent) => void; saving: boolean }) {
  const studentGrades = selected ? grades.filter((grade) => grade.student_id === selected.id) : [];
  const studentGoals = selected ? goals.filter((goal) => goal.student_id === selected.id) : [];
  const gpa = studentGrades.length ? (studentGrades.reduce((total, grade) => total + gradePoint(grade.letter_grade), 0) / studentGrades.length).toFixed(2) : "—";
  return <><section className={styles.heading}><div><p>{selected ? "STUDENT PROFILE" : "STUDENTS"}</p><h1>{selected ? selected.full_name : "Students."}</h1><span>{selected ? `${selected.grade} · ${selected.school}` : "Profiles, current goals, grades, and meeting follow-up."}</span></div>{isAdmin && <button className={styles.primaryButton} onClick={onNew}>Add student <b>+</b></button>}</section>{selected ? <section className={styles.studentProfile}><button className={styles.textButton} onClick={() => setSelected(null)}>← All students</button><div className={styles.studentStats}><div><span>GPA</span><strong>{gpa}</strong></div><div><span>ACTIVE GOALS</span><strong>{studentGoals.filter((goal) => goal.status === "active").length}</strong></div><div><span>MENTOR</span><strong>{assignments.find((assignment) => assignment.student_id === selected.id)?.mentor_id ? "Assigned" : "Not assigned"}</strong></div></div><div className={styles.profileGrid}><section><h2>Grades</h2>{studentGrades.length ? <div className={styles.gradeRows}>{studentGrades.map((grade) => <div key={grade.id}><strong>{grade.subject}</strong><span>{grade.letter_grade}{grade.percentage ? ` · ${grade.percentage}%` : ""}</span><small>{grade.missing_assignments} missing · {displayDate(grade.reported_on)}</small></div>)}</div> : <p className={styles.empty}>No grades have been added yet.</p>}{canManage && <form className={styles.inlineForm} onSubmit={onSaveGrade}><input required name="subject" placeholder="Subject" /><input required name="letter_grade" placeholder="Grade" /><input name="percentage" type="number" min="0" max="100" placeholder="%" /><input name="missing_assignments" type="number" min="0" placeholder="Missing" /><button disabled={saving}>Add grade</button></form>}</section><section><h2>Goals</h2>{studentGoals.length ? <div className={styles.gradeRows}>{studentGoals.map((goal) => <div key={goal.id}><strong>{goal.title}</strong><span>{goal.status.replaceAll("_", " ")}</span><small>{goal.detail || "No details added."}</small></div>)}</div> : <p className={styles.empty}>No goals have been added yet.</p>}</section></div></section> : <section className={styles.studentList}>{students.map((student) => <button key={student.id} type="button" onClick={() => setSelected(student.id)}><span className={styles.studentInitials}>{student.full_name.split(" ").map((part) => part[0]).slice(0, 2).join("")}</span><span><strong>{student.full_name}</strong><small>{student.grade} · {student.school}</small></span><b>→</b></button>)}{!students.length && <p className={styles.empty}>No students are assigned to this account yet.</p>}</section>}</>;
}

function CurriculumView({ items, role }: { items: CurriculumItem[]; role: PortalRole }) {
  const grouped = items.reduce<Record<string, CurriculumItem[]>>((groups, item) => { (groups[item.track] ||= []).push(item); return groups; }, {});
  return <><section className={styles.heading}><div><p>CURRICULUM</p><h1>Ready when the conversation needs it.</h1><span>Open the parts that fit. Mentors are not locked to a single track in a meeting.</span></div>{role === "admin" && <span className={styles.quietNote}>Curriculum edits are managed in the private setup area.</span>}</section><div className={styles.curriculumGrid}>{Object.entries(grouped).map(([track, trackItems]) => <section key={track}><p>{track}</p>{trackItems.map((item) => <details key={item.id}><summary><strong>{String(item.meeting_number).padStart(2, "0")}</strong><span>{item.title}</span></summary><div><h2>Start</h2><p>{item.start_prompt}</p><h2>Discussion questions</h2><ul>{item.discussion_questions.map((question) => <li key={question}>{question}</li>)}</ul><h2>Activity</h2><p>{item.activity}</p><h2>Resources</h2><p>{item.resources.join(" · ") || "None added"}</p><h2>Action item</h2><p>{item.action_item}</p></div></details>)}</section>)}</div></>;
}

function ReportingView({ data }: { data: WorkspaceData }) {
  const completed = data.meetings.filter((meeting) => meeting.status === "complete");
  const hours = completed.reduce((total, meeting) => total + meeting.duration_minutes, 0) / 60;
  const mentors = data.team.filter((person) => person.role === "admin" || person.role === "mentor");
  const meetingStudents = completed.flatMap((meeting) => meeting.meeting_students || []);
  function studentName(studentId: string) { return data.students.find((student) => student.id === studentId)?.full_name || "Student"; }
  function mentorName(mentorId: string) { return data.team.find((person) => person.user_id === mentorId)?.display_name || "Not assigned"; }
  function exportStudents() { downloadCsv("fom-mentorship-student-progress.csv", ["Student", "School", "Grade", "Mentor", "Completed meetings", "Next curriculum guide"], data.students.map((student) => [student.full_name, student.school, student.grade, mentorName(data.assignments.find((assignment) => assignment.student_id === student.id)?.mentor_id || ""), completed.filter((meeting) => meeting.meeting_students?.some((record) => record.student_id === student.id)).length, meetingNumberForStudent(student.id, data.meetings)])); }
  function exportMeetings() { downloadCsv("fom-mentorship-meeting-records.csv", ["Date", "Mentee", "Mentor", "Guide", "Minutes", "Attendance", "Status", "Notes"], completed.flatMap((meeting) => (meeting.meeting_students || []).map((record) => [meeting.meeting_at, studentName(record.student_id), mentorName(meeting.mentor_id), record.meeting_number, meeting.duration_minutes, record.attendance, meeting.status, record.personal_notes || meeting.shared_notes]))); }
  function exportGrades() { downloadCsv("fom-mentorship-grade-history.csv", ["Student", "Reported", "Course", "Grade", "Percent", "Missing assignments"], data.grades.map((grade) => [studentName(grade.student_id), grade.reported_on, grade.subject, grade.letter_grade, grade.percentage, grade.missing_assignments])); }
  return <><section className={styles.heading}><div><p>ADMIN REPORTING</p><h1>Program records, at a glance.</h1><span>Review current enrollment, participation, academic progress, and every meeting from this cycle. Export the records whenever you need them.</span></div></section><section className={styles.metrics}><div><span>MENTEES</span><strong>{data.students.filter((student) => student.active).length}</strong></div><div><span>MENTORS</span><strong>{mentors.length}</strong></div><div><span>MEETINGS</span><strong>{completed.length}</strong></div><div><span>HOURS</span><strong>{hours.toFixed(1)}</strong></div></section><section className={styles.reportActions}><article><p>MENTEE PROGRESS</p><h2>Profiles & academic record</h2><span>Schools, grades, mentor assignment, meeting completion, and the next guide.</span><button className={styles.secondaryButton} onClick={exportStudents}>Export student progress</button></article><article><p>MEETING DETAILS</p><h2>Attendance & follow-up</h2><span>Every participant, individual guide number, attendance, meeting time, and notes.</span><button className={styles.secondaryButton} onClick={exportMeetings}>Export meeting records</button></article><article><p>GRADE HISTORY</p><h2>Academic snapshots</h2><span>Course grades and missing-assignment counts, kept in chronological order.</span><button className={styles.secondaryButton} onClick={exportGrades}>Export grade history</button></article><article><p>CURRICULUM</p><h2>{data.curriculum.length} published guides</h2><span>All tracks are available in the meeting workspace and follow each student’s own meeting number.</span><button className={styles.secondaryButton} onClick={() => downloadCsv("fom-mentorship-curriculum.csv", ["Track", "Meeting", "Title", "Start", "Activity", "Action item"], data.curriculum.map((item) => [item.track, item.meeting_number, item.title, item.start_prompt, item.activity, item.action_item]))}>Export curriculum</button></article></section><section className={styles.reportPanel}><div className={styles.sectionTitle}><div><p>MENTEE PROGRESS</p><h2>Current cycle</h2></div><span className={styles.quietNote}>Meeting numbers advance individually, so one group meeting can still keep every student on track.</span></div><div className={styles.reportTable}><div className={styles.reportTableHead}><span>MENTEE</span><span>MENTOR</span><span>MEETINGS</span><span>HOURS</span><span>NEXT GUIDE</span></div>{data.students.filter((student) => student.active).map((student) => { const studentMeetings = completed.filter((meeting) => meeting.meeting_students?.some((record) => record.student_id === student.id)); const totalMinutes = studentMeetings.reduce((total, meeting) => total + meeting.duration_minutes, 0); return <div className={styles.reportTableRow} key={student.id}><strong>{student.full_name}<small>{student.grade} · {student.school}</small></strong><span>{mentorName(data.assignments.find((assignment) => assignment.student_id === student.id)?.mentor_id || "")}</span><span>{studentMeetings.length}</span><span>{(totalMinutes / 60).toFixed(1)}</span><span>Meeting {meetingNumberForStudent(student.id, data.meetings)}</span></div>; })}</div></section><section className={styles.reportPanel}><div className={styles.sectionTitle}><div><p>MENTOR ACTIVITY</p><h2>Current cycle activity</h2></div></div><div className={styles.reportTable}><div className={styles.reportTableHead}><span>MENTOR</span><span>MENTEES</span><span>COMPLETED</span><span>HOURS</span><span>LAST MEETING</span></div>{mentors.map((mentor) => { const mentorMeetings = completed.filter((meeting) => meeting.mentor_id === mentor.user_id); const assigned = new Set(data.assignments.filter((assignment) => assignment.mentor_id === mentor.user_id).map((assignment) => assignment.student_id)); const last = mentorMeetings.sort((left, right) => right.meeting_at.localeCompare(left.meeting_at))[0]; return <div className={styles.reportTableRow} key={mentor.user_id}><strong>{mentor.display_name}<small>{mentor.role === "admin" ? "Executive Director" : "Mentor"}</small></strong><span>{assigned.size}</span><span>{mentorMeetings.length}</span><span>{(mentorMeetings.reduce((total, meeting) => total + meeting.duration_minutes, 0) / 60).toFixed(1)}</span><span>{last ? displayDate(last.meeting_at) : "Not set"}</span></div>; })}</div></section><section className={styles.reportPanel}><div className={styles.sectionTitle}><div><p>MEETING MANAGEMENT</p><h2>Meeting records</h2></div><span className={styles.quietNote}>{completed.length} completed records</span></div><div className={styles.reportTable}><div className={styles.reportTableHead}><span>DATE</span><span>MENTEE</span><span>MENTOR</span><span>DURATION</span><span>NOTES</span></div>{completed.map((meeting) => <div className={styles.reportTableRow} key={meeting.id}><strong>{displayDate(meeting.meeting_at)}<small>{meeting.meeting_students?.map((record) => `Meeting ${record.meeting_number}`).join(" · ")}</small></strong><span>{meeting.meeting_students?.map((record) => studentName(record.student_id)).join(", ") || "—"}</span><span>{mentorName(meeting.mentor_id)}</span><span>{meeting.duration_minutes ? `${meeting.duration_minutes}m` : "—"}</span><span className={styles.noteCell}>{meeting.shared_notes || meeting.meeting_students?.map((record) => record.personal_notes).filter(Boolean).join(" ") || "No notes"}</span></div>)}</div></section></>;
}

function ReportsView({ data }: { data: WorkspaceData }) {
  const completed = data.meetings.filter((meeting) => meeting.status === "complete");
  const hours = completed.reduce((total, meeting) => total + meeting.duration_minutes, 0) / 60;
  function exportStudents() { downloadCsv("fom-mentorship-students.csv", ["Student", "School", "Grade", "Active"], data.students.map((student) => [student.full_name, student.school, student.grade, student.active ? "Yes" : "No"])); }
  function exportMeetings() { downloadCsv("fom-mentorship-meetings.csv", ["Date", "Students", "Minutes", "Status", "Notes"], data.meetings.map((meeting) => [meeting.meeting_at, meeting.meeting_students?.map((item) => item.student?.full_name || "Student").join(" + "), meeting.duration_minutes, meeting.status, meeting.shared_notes])); }
  return <><section className={styles.heading}><div><p>REPORTS</p><h1>Program snapshot.</h1><span>Current enrollment, meeting activity, and exportable records.</span></div></section><section className={styles.metrics}><div><span>STUDENTS</span><strong>{data.students.length}</strong></div><div><span>MENTORS</span><strong>{new Set(data.assignments.map((assignment) => assignment.mentor_id)).size}</strong></div><div><span>MEETINGS</span><strong>{completed.length}</strong></div><div><span>HOURS</span><strong>{hours.toFixed(1)}</strong></div></section><section className={styles.reportActions}><article><p>STUDENT PROFILES</p><h2>Enrollment & profile records</h2><span>Names, schools, grades, and active status.</span><button className={styles.secondaryButton} onClick={exportStudents}>Export CSV</button></article><article><p>MEETING RECORDS</p><h2>Meeting notes & follow-up</h2><span>Participants, length, status, and shared notes.</span><button className={styles.secondaryButton} onClick={exportMeetings}>Export CSV</button></article></section></>;
}

function ApplicationsView({ data, onRefresh, setError, setNotice }: { data: WorkspaceData; onRefresh: () => Promise<void>; setError: (message: string) => void; setNotice: (message: string) => void }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [inviteRole, setInviteRole] = useState<Exclude<PortalRole, "admin">>("mentee");
  const [busy, setBusy] = useState(false);
  const selected = data.applications.find((application) => application.id === selectedId) || null;

  async function updateStatus(status: ApplicationStatus) {
    if (!selected) return;
    setBusy(true); setError("");
    if (status === "accepted") {
      try {
        const { data: result, error: issue } = await getMentorshipClient().functions.invoke("send-mentorship-acceptance", {
          body: { application_id: selected.id },
        });
        if (issue) {
          let detail = "Could not confirm the acceptance email. Check the email history before trying again.";
          if (issue.context instanceof Response) {
            const body = await issue.context.json().catch(() => null);
            if (typeof body?.error === "string") detail = body.error;
          }
          setError(detail);
        } else if (typeof result?.error === "string") {
          setError(result.error);
        } else {
          setNotice(typeof result?.message === "string" ? result.message : "Application accepted and email submitted to the email provider.");
          await onRefresh();
        }
      } catch {
        setError("Could not confirm the acceptance email. Check the email history before trying again.");
      } finally {
        setBusy(false);
      }
      return;
    }
    const { error: issue } = await getMentorshipClient().from("mentorship_applications").update({ status }).eq("id", selected.id);
    if (issue) setError(errorText(issue)); else { setNotice("Application status updated."); await onRefresh(); }
    setBusy(false);
  }

  async function removeApplication() {
    if (!selected) return;
    if (!window.confirm(`Remove ${selected.full_name}'s application from this inbox? This permanently deletes the submitted application. Their participant record and portal access, if you created either, will stay in place.`)) return;
    setBusy(true); setError("");
    const { error: issue } = await getMentorshipClient().from("mentorship_applications").delete().eq("id", selected.id);
    if (issue) setError(errorText(issue)); else { setSelectedId(null); setNotice("Application removed from the inbox."); await onRefresh(); }
    setBusy(false);
  }

  async function createStudent(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected) return;
    const form = new FormData(event.currentTarget);
    setBusy(true); setError("");
    const { data: created, error: issue } = await getMentorshipClient().from("mentorship_students").insert({
      full_name: selected.full_name,
      school: selected.school,
      grade: String(form.get("grade") || "").trim(),
      guardian_name: selected.guardian_name,
      guardian_email: "",
      guardian_phone: selected.guardian_phone,
    }).select("id").single();
    if (issue) setError(errorText(issue)); else {
      const { error: contactIssue } = await getMentorshipClient().from("mentorship_students")
        .update({ student_phone: selected.student_phone, contact_email: selected.student_email }).eq("id", created.id);
      setNotice(contactIssue
        ? `${selected.full_name} was added, but their student phone and contact email remain only on the application. Complete the contact-fields setup before copying them.`
        : `${selected.full_name} was added with their application contact details.`);
      await onRefresh();
    }
    setBusy(false);
  }

  async function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const studentId = String(form.get("student_id") || "");
    setBusy(true); setError("");
    const { data: result, error: issue } = await getMentorshipClient().functions.invoke("invite-mentorship-user", {
      body: {
        name: String(form.get("name") || "").trim(),
        email: String(form.get("email") || "").trim().toLowerCase(),
        role: inviteRole,
        student_id: inviteRole === "mentee" ? studentId : null,
      },
    });
    const message = issue ? issue.message : (result as { error?: string } | null)?.error;
    if (message) {
      setError(message);
    } else {
      if (selected) await getMentorshipClient().from("mentorship_applications").update({ status: "invited" }).eq("id", selected.id);
      setNotice("Invitation sent. They will receive an email to create their secure sign-in.");
      await onRefresh();
    }
    setBusy(false);
  }

  return <><section className={styles.heading}><div><p>APPLICATIONS</p><h1>New mentorship interest.</h1><span>Review submitted applications, build a participant record, and send secure portal invitations when someone is ready.</span></div></section><section className={styles.applicationsPanel}>{!selected ? <><label className={styles.applicationSearch}>Search applications<input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="Search by name or school" /></label><div className={styles.applicationGrid}>{data.applications.filter(application => `${application.full_name} ${application.school}`.toLowerCase().includes(search.trim().toLowerCase())).map(application => { const parts = application.full_name.trim().split(/\s+/); const initials = (parts[0]?.[0] || "") + (parts.length > 1 ? parts[parts.length - 1][0] : ""); return <button className={styles.applicationCard} key={application.id} type="button" onClick={() => setSelectedId(application.id)}><span className={styles.applicationAvatar} aria-hidden="true">{initials.toUpperCase()}</span><span className={styles.applicationCardText}><strong>{application.full_name}</strong><small>{application.school}</small><small>{displayDate(application.submitted_at)} · {application.status}</small></span></button>; })}{!data.applications.length && <p className={styles.empty}>No applications have been submitted yet.</p>}{data.applications.length > 0 && !data.applications.some(application => `${application.full_name} ${application.school}`.toLowerCase().includes(search.trim().toLowerCase())) && <p className={styles.empty}>No matching applications.</p>}</div></> : <div className={styles.applicationDetail}><button className={styles.textButton} type="button" onClick={() => setSelectedId(null)}>← All applications</button><div className={styles.applicationDetailHeader}><div><p>APPLICATION</p><h2>{selected.full_name}</h2><span>{selected.school} · received {displayDate(selected.submitted_at)}</span></div><div className={styles.applicationDetailControls}><label>Status<select value={selected.status} disabled={busy} onChange={(event) => void updateStatus(event.target.value as ApplicationStatus)}><option value="submitted">Submitted</option><option value="reviewing">Reviewing</option><option value="accepted">Accepted</option><option value="declined">Declined</option><option value="invited">Invited</option></select></label><button type="button" className={styles.primaryButton} disabled={busy} onClick={() => void updateStatus("accepted")}>{busy ? "Sending…" : "Accept & email"}</button><button type="button" className={styles.removeApplicationButton} disabled={busy} onClick={() => void removeApplication()}>Remove from inbox</button></div></div><div className={styles.applicationContact}><div><span>Student phone</span><strong>{selected.student_phone}</strong></div><div><span>Student or parent email</span><strong>{selected.student_email}</strong></div><div><span>Guardian</span><strong>{selected.guardian_name}</strong></div><div><span>Guardian phone</span><strong>{selected.guardian_phone}</strong></div></div><section className={styles.applicationReason}><p>WHY THEY WANT TO PARTICIPATE</p><p>{selected.why_participate}</p></section><div className={styles.applicationActions}><section><p>PARTICIPANT RECORD</p><h3>Add to participant records</h3><span>Create their participant record first. Grade is kept here because it is helpful for matching and progress tracking.</span><form className={styles.inviteForm} onSubmit={createStudent}><label>Current grade<input required name="grade" placeholder="Example: 8th grade" /></label><button className={styles.secondaryButton} disabled={busy}>Add participant</button></form></section><section><p>PORTAL INVITATION</p><h3>Send secure access</h3><span>Supabase emails an invitation so the person can create their own password. Mentees must be linked to an existing participant record.</span><form className={styles.inviteForm} key={`${selected.id}-${inviteRole}`} onSubmit={invite}><label>Name<input required name="name" defaultValue={selected.full_name} /></label><label>Email<input required name="email" type="email" defaultValue={selected.student_email} /></label><label>Access type<select value={inviteRole} onChange={(event) => setInviteRole(event.target.value as Exclude<PortalRole, "admin">)}><option value="mentee">Mentee</option><option value="mentor">Mentor</option><option value="supervisor">Supervisor</option></select></label>{inviteRole === "mentee" && <label>Participant record<select required name="student_id" defaultValue=""><option value="" disabled>Select the student record</option>{data.students.filter((student) => !student.account_id).map((student) => <option key={student.id} value={student.id}>{student.full_name} · {student.grade || "grade not set"}</option>)}</select></label>}<button className={styles.primaryButton} disabled={busy}>{busy ? "Sending…" : "Email invitation"}</button></form></section></div></div>}</section></>;
}

function SetupView({ data, onRefresh, setError, setNotice }: { data: WorkspaceData; onRefresh: () => Promise<void>; setError: (message: string) => void; setNotice: (message: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [inviteRole, setInviteRole] = useState<"mentor" | "mentee">("mentor");
  const [resetStudentId, setResetStudentId] = useState("");
  const [resetLink, setResetLink] = useState<{name:string; url:string} | null>(null);
  const mentors = data.team.filter((person) => person.role === "admin" || person.role === "mentor");
  const activeStudents = data.students.filter((student) => student.active);
  const pendingAccessStudents = activeStudents.filter((student) => !student.account_id);
  const assignmentFor = (studentId: string) => data.assignments.find((assignment) => assignment.student_id === studentId) || null;
  const mentorName = (mentorId: string | null | undefined) => data.team.find((person) => person.user_id === mentorId)?.display_name || "Not paired";

  async function createMenteeReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const student = activeStudents.find((person) => person.id === resetStudentId && person.account_id);
    if (!student) { setError("Choose a mentee with an existing portal account."); return; }
    if (!window.confirm(`Create a private password reset link for ${student.full_name}? Share it only with this mentee or their authorized guardian.`)) return;
    setBusy(true); setError(""); setResetLink(null);
    try {
      const { data: result, error: issue } = await getMentorshipClient().functions.invoke("reset-mentorship-password", { body: { student_id: student.id } });
      if (issue) {
        let detail = "The reset service could not create a link. Please try again.";
        if (issue.context instanceof Response) { const body = await issue.context.json().catch(() => null); if (typeof body?.error === "string") detail = body.error; }
        throw new Error(detail);
      }
      const url = (result as { reset_url?: string } | null)?.reset_url;
      if (!url) throw new Error("The reset service did not return a link. Contact the site administrator.");
      setResetLink({ name: student.full_name, url });
    } catch (issue) { setError(errorText(issue)); } finally { setBusy(false); }
  }

  async function addParticipant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const fullName = String(form.get("full_name") || "").trim();
    setBusy(true); setError("");
    try {
      if (data.students.some((student) => student.full_name.localeCompare(fullName, undefined, { sensitivity: "accent" }) === 0)) {
        throw new Error("That participant is already in the roster.");
      }
      const { error: issue } = await getMentorshipClient().from("mentorship_students").insert({
        full_name: fullName,
        school: String(form.get("school") || "").trim(),
        grade: String(form.get("grade") || "").trim(),
        guardian_name: String(form.get("guardian_name") || "").trim(),
        guardian_email: String(form.get("guardian_email") || "").trim(),
        guardian_phone: String(form.get("guardian_phone") || "").trim(),
        active: true,
      });
      if (issue) throw issue;
      event.currentTarget.reset();
      setNotice(`${fullName} was added to the roster. You can now invite and pair them below.`);
      await onRefresh();
    } catch (issue) {
      setError(errorText(issue));
    } finally {
      setBusy(false);
    }
  }

  async function sendInvitation(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const studentId = String(form.get("student_id") || "");
    setBusy(true); setError("");
    try {
      const { data: result, error: issue } = await getMentorshipClient().functions.invoke("invite-mentorship-user", {
        body: {
          name: String(form.get("name") || "").trim(),
          email: String(form.get("email") || "").trim().toLowerCase(),
          role: inviteRole,
          student_id: inviteRole === "mentee" ? studentId : null,
        },
      });
      const message = issue ? issue.message : (result as { error?: string } | null)?.error;
      if (message) throw new Error(message);
      event.currentTarget.reset();
      setNotice(`${inviteRole === "mentor" ? "Mentor" : "Mentee"} invitation sent. They will receive an email to create their password.`);
      await onRefresh();
    } catch (issue) {
      setError(errorText(issue));
    } finally {
      setBusy(false);
    }
  }

  async function savePairing(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const mentorId = String(form.get("mentor_id") || "");
    const studentId = String(form.get("student_id") || "");
    if (!mentorId || !studentId) {
      setError("Choose a mentor and mentee before saving the pairing.");
      return;
    }
    setBusy(true); setError("");
    try {
      const current = assignmentFor(studentId);
      const query = current
        ? getMentorshipClient().from("mentorship_assignments").update({ mentor_id: mentorId }).eq("id", current.id)
        : getMentorshipClient().from("mentorship_assignments").insert({ mentor_id: mentorId, student_id: studentId, cohort_id: null });
      const { error: issue } = await query;
      if (issue) throw issue;
      const student = data.students.find((item) => item.id === studentId);
      const mentor = data.team.find((item) => item.user_id === mentorId);
      setNotice(`${student?.full_name || "Mentee"} is now paired with ${mentor?.display_name || "their mentor"}.`);
      await onRefresh();
    } catch (issue) {
      setError(errorText(issue));
    } finally {
      setBusy(false);
    }
  }

  async function removeMentorAccess(mentor: Profile) {
    if (mentor.role !== "mentor") return;
    if (!window.confirm(`Remove mentorship access for ${mentor.display_name}? Their meeting history will remain, but they will no longer be able to sign in or receive new mentee pairings.`)) return;
    setBusy(true); setError("");
    try {
      const { error: issue } = await getMentorshipClient().from("mentorship_profiles").update({ active: false }).eq("user_id", mentor.user_id);
      if (issue) throw issue;
      setNotice(`${mentor.display_name}'s mentorship access was removed. Re-pair any active mentees from the matching step above.`);
      await onRefresh();
    } catch (issue) {
      setError(errorText(issue));
    } finally {
      setBusy(false);
    }
  }

  return <>
    <section className={styles.heading}><div><p>PEOPLE & MATCHING</p><h1>Set up your mentorship team.</h1><span>Add participants, invite mentors or mentees, and keep every mentorship match current in one place.</span></div></section>
    <section className={styles.setupOverview}>
      <div><span>MENTORS READY</span><strong>{mentors.length}</strong><small>{mentors.length ? mentors.map((mentor) => mentor.display_name).join(" · ") : "Invite the first mentor below."}</small></div>
      <div><span>ACTIVE MENTEES</span><strong>{activeStudents.length}</strong><small>Participants currently available for meetings and progress tracking.</small></div>
      <div><span>MENTEES TO PAIR</span><strong>{activeStudents.filter((student) => !assignmentFor(student.id)).length}</strong><small>Active roster members without a mentor match.</small></div>
    </section>
    <section className={styles.setupGrid}>
      <section className={styles.setupPanel}>
        <div className={styles.sectionTitle}><div><p>01 · PARTICIPANTS</p><h2>Build the roster</h2></div></div>
        <form className={styles.setupForm} onSubmit={addParticipant}>
          <label>Student name<input required name="full_name" autoComplete="name" /></label>
          <label>School<input required name="school" /></label>
          <label>Grade<input required name="grade" placeholder="Example: 8" /></label>
          <details className={styles.optionalDetails}><summary>Guardian details <span>(optional)</span></summary><div><label>Guardian name<input name="guardian_name" /></label><label>Guardian email<input name="guardian_email" type="email" /></label><label>Guardian phone<input name="guardian_phone" type="tel" /></label></div></details>
          <button className={styles.secondaryButton} disabled={busy}>Add participant</button>
        </form>
      </section>
      <section className={styles.setupPanel}>
        <div className={styles.sectionTitle}><div><p>02 · ACCESS</p><h2>Invite mentors or mentees</h2></div></div>
        <p className={styles.setupHelp}>Each person receives their own secure email invitation to create a password. A mentee must be attached to a roster record first.</p>
        <form className={styles.setupForm} key={inviteRole} onSubmit={sendInvitation}>
          <label>Access type<select value={inviteRole} onChange={(event) => setInviteRole(event.target.value as "mentor" | "mentee")}><option value="mentor">Mentor</option><option value="mentee">Mentee</option></select></label>
          <label>Full name<input required name="name" /></label>
          <label>Email address<input required name="email" type="email" /></label>
          {inviteRole === "mentee" && <label>Roster record<select required name="student_id" defaultValue=""><option value="" disabled>Select a participant</option>{pendingAccessStudents.map((student) => <option key={student.id} value={student.id}>{student.full_name} · grade {student.grade || "not set"}</option>)}</select></label>}
          {inviteRole === "mentee" && !pendingAccessStudents.length && <p className={styles.formHint}>Every active participant already has access, or a participant needs to be added first.</p>}
          <button className={styles.primaryButton} disabled={busy || (inviteRole === "mentee" && !pendingAccessStudents.length)}>{busy ? "Sending…" : "Send invitation"}</button>
        </form>
      </section>
      <section className={styles.setupPanel}>
        <div className={styles.sectionTitle}><div><p>03 · MATCHING</p><h2>Pair mentees</h2></div></div>
        <p className={styles.setupHelp}>Choose a mentee and mentor. Saving again updates an existing match instead of creating a duplicate.</p>
        <form className={styles.setupForm} onSubmit={savePairing}>
          <label>Mentee<select required name="student_id" defaultValue=""><option value="" disabled>Select a participant</option>{activeStudents.map((student) => <option key={student.id} value={student.id}>{student.full_name} · {mentorName(assignmentFor(student.id)?.mentor_id)}</option>)}</select></label>
          <label>Mentor<select required name="mentor_id" defaultValue=""><option value="" disabled>Select a mentor</option>{mentors.map((mentor) => <option key={mentor.user_id} value={mentor.user_id}>{mentor.display_name}{mentor.role === "admin" ? " · admin" : ""}</option>)}</select></label>
          <button className={styles.secondaryButton} disabled={busy || !mentors.length || !activeStudents.length}>Save pairing</button>
        </form>
      </section>
    </section>
    <section className={styles.listSection}>
      <div className={styles.sectionTitle}><div><p>MENTEE ACCESS</p><h2>Reset a mentee password</h2></div></div>
      <p className={styles.setupHelp}>Create a private, one-time link and share it directly with the selected mentee or their authorized guardian. No email is sent automatically.</p>
      <form className={styles.setupForm} onSubmit={createMenteeReset}>
        <label>Mentee<select required value={resetStudentId} onChange={(event) => { setResetStudentId(event.target.value); setResetLink(null); }}><option value="">Select a mentee with an account</option>{activeStudents.filter((student) => student.account_id).map((student) => <option key={student.id} value={student.id}>{student.full_name}</option>)}</select></label>
        <button className={styles.secondaryButton} disabled={busy || !resetStudentId}>{busy ? "Creating link…" : "Create password reset link"}</button>
      </form>
      {resetLink && <div className={styles.notice} role="status"><strong>Private reset link for {resetLink.name}</strong><p>Share only with {resetLink.name} or their authorized guardian. The link can be used to access this account, so do not post it publicly or open it yourself. It expires and can only be used once.</p><label>Reset link<textarea readOnly rows={3} value={resetLink.url} onFocus={(event) => event.currentTarget.select()} /></label><button type="button" onClick={() => setResetLink(null)}>Hide link</button></div>}
    </section>
    <section className={styles.listSection}>
      <div className={styles.sectionTitle}><div><p>MENTOR ACCESS</p><h2>Current mentor accounts</h2></div><span className={styles.quietNote}>Removing access keeps past meeting records intact.</span></div>
      <div className={styles.cohortList}>{mentors.filter((mentor) => mentor.role === "mentor").map((mentor) => <div className={styles.setupRow} key={mentor.user_id}><span><strong>{mentor.display_name}</strong><small>{mentor.email}</small></span><em>Active</em><button type="button" className={styles.textButton} disabled={busy} onClick={() => void removeMentorAccess(mentor)}>Remove access</button></div>)}{!mentors.some((mentor) => mentor.role === "mentor") && <p className={styles.empty}>No mentor accounts are active right now.</p>}</div>
    </section>
    <section className={styles.listSection}><div className={styles.sectionTitle}><div><p>CURRENT ROSTER</p><h2>Who is ready for the next step</h2></div><span className={styles.quietNote}>{activeStudents.length} active participants</span></div><div className={styles.setupRoster}><div className={styles.setupRosterHead}><span>MENTEE</span><span>PORTAL ACCESS</span><span>MENTOR MATCH</span></div>{activeStudents.map((student) => { const assignment = assignmentFor(student.id); return <div key={student.id}><strong>{student.full_name}<small>{student.grade} · {student.school}</small></strong><span>{student.account_id ? "Access ready" : "Not invited"}</span><span>{mentorName(assignment?.mentor_id)}</span></div>; })}</div>{!activeStudents.length && <p className={styles.empty}>Add a participant above to begin the new cycle.</p>}</section>
  </>;
}

function Modal({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  return <div className={styles.modalBackdrop} role="presentation" onMouseDown={(event) => { if (event.currentTarget === event.target) onClose(); }}><section className={styles.modal} role="dialog" aria-modal="true" aria-label={title}><header><h2>{title}</h2><button onClick={onClose} aria-label="Close">×</button></header>{children}</section></div>;
}
