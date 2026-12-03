"use client";
import { useEffect, useState } from "react";
import { getMentorshipClient } from "./client";
import type { Student } from "./model";
import styles from "./mentee.module.css";

type Request = { id:string;student_id:string;mentor_id:string;requested_for:string;duration_minutes:number;status:string };
type Notes = { id:string;student_id:string;meeting_number:number;track:string;answers:Record<string,string>;notes:string;updated_at:string };
function format(value:string){return new Intl.DateTimeFormat(undefined,{month:"short",day:"numeric",year:"numeric",hour:"numeric",minute:"2-digit"}).format(new Date(value));}

export function MentorRequestInbox({students,admin,userId}:{students:Student[];admin:boolean;userId:string}) {
  const [requests,setRequests]=useState<Request[]>([]),[error,setError]=useState(""),[notice,setNotice]=useState(""),[busy,setBusy]=useState(false);
  async function load(){setError("");const {data,error:issue}=await getMentorshipClient().from("mentorship_student_meeting_requests").select("id,student_id,mentor_id,requested_for,duration_minutes,status").eq("status","pending").order("requested_for");if(issue)setError("Couldn’t load meeting requests.");else setRequests((data||[]) as Request[]);}
  useEffect(()=>{void load();const timer=window.setInterval(()=>void load(),30000);return()=>window.clearInterval(timer);},[]);
  async function respond(id:string,decision:"accepted"|"declined"){setBusy(true);setError("");setNotice("");try{const {data,error:issue}=await getMentorshipClient().rpc("mentorship_respond_to_student_request",{request_id:id,decision});if(issue||!data)throw new Error("This request could not be updated. Refresh and try again.");setRequests(current=>current.filter(item=>item.id!==id));setNotice(decision==="accepted"?"Request accepted. Schedule the meeting separately so it appears on both calendars.":"Request declined.");}catch(issue){setError(issue instanceof Error?issue.message:"Couldn’t update the request.");}finally{setBusy(false);}}
  const relevant=admin?requests:requests.filter(request=>request.mentor_id===userId&&students.some(student=>student.id===request.student_id));
  return <section className={styles.staffTool}><div className={styles.sectionHeading}><h2>Student meeting requests</h2><button type="button" onClick={()=>void load()}>Refresh</button></div><p>Requests appear here for review. Accepting a request doesn’t schedule a meeting automatically.</p>{error&&<p className={styles.error} role="alert">{error}</p>}{notice&&<p className={styles.success} role="status">{notice}</p>}{relevant.map(request=><article className={styles.staffRequest} key={request.id}><div><strong>{students.find(student=>student.id===request.student_id)?.full_name||"Student"}</strong><p>{format(request.requested_for)} · {request.duration_minutes} minutes</p></div><div><button type="button" disabled={busy} onClick={()=>void respond(request.id,"accepted")}>Accept</button><button type="button" disabled={busy} onClick={()=>void respond(request.id,"declined")}>Decline</button></div></article>)}{!relevant.length&&<p>No pending requests.</p>}</section>;
}

export function StudentGuidedNotesSummary({student}:{student:Student}){
 const [notes,setNotes]=useState<Notes[]>([]),[error,setError]=useState("");
 useEffect(()=>{let active=true;async function load(){const {data,error:issue}=await getMentorshipClient().from("mentorship_guided_notes").select("id,student_id,meeting_number,track,answers,notes,updated_at").eq("student_id",student.id).order("meeting_number",{ascending:false});if(active){if(issue)setError("Student meeting notes aren’t available right now.");else{setError("");setNotes((data||[]) as Notes[]);}}}void load();const timer=window.setInterval(()=>void load(),15000);return()=>{active=false;window.clearInterval(timer);};},[student.id]);
 return <section className={styles.staffTool}><h2>Student’s guided notes</h2>{error&&<p role="alert">{error}</p>}{notes.map(note=><details className={styles.staffNotes} key={note.id}><summary>Meeting {note.meeting_number} · {note.track}</summary>{Object.entries(note.answers||{}).filter(([,answer])=>typeof answer==="string" && answer.trim()).map(([question,answer])=><div key={question}><strong>{question}</strong><p>{answer}</p></div>)}{note.notes&&<div><strong>Other notes</strong><p>{note.notes}</p></div>}</details>)}{!notes.length&&!error&&<p>No student notes saved yet.</p>}</section>;
}
