"use client";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import type { User } from "@supabase/supabase-js";
import { getParentClient } from "./client";
import styles from "../portal-preview/preview.module.css";

type Request = { id: string; student_name: string; status: "pending"|"approved"|"declined"|"revoked" };
type Child = { name: string; site: string; program: string; pre_complete: boolean; post_complete: boolean };
type News = { id: string; title: string; body: string; category: string; event_date: string|null; event_time: string; location: string; created_at: string; image_data:string; image_alt:string };
type FamilyData = { requests: Request[]; students: Child[]; news: News[] };
const empty: FamilyData = { requests: [], students: [], news: [] };

function eventDate(date: string) { return new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(`${date}T12:00:00Z`)); }
function timeLabel(time: string) { const [hour, minute] = time.split(":").map(Number); return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour >= 12 ? "PM" : "AM"} CT`; }
function problem(error: unknown) { return (error as { message?: string })?.message || "Something went wrong. Please try again."; }

export default function ParentPortal() {
  const [user, setUser] = useState<User|null>(null), [ready, setReady] = useState(false), [mode, setMode] = useState<"sign-in"|"sign-up">("sign-in");
  const [data, setData] = useState<FamilyData>(empty), [loading, setLoading] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [tab,setTab]=useState<"overview"|"students"|"updates"|"photos">("overview"),[connecting,setConnecting]=useState(false);
  const generation = useRef(0);
  const load = useCallback(async () => {
    const current = ++generation.current;
    setLoading(true); setError("");
    try {
      const { data: result, error: issue } = await getParentClient().rpc("program_parent_my_data");
      if (issue) throw issue;
      if (current === generation.current) setData(result as FamilyData);
    } catch (issue) {
      if (current === generation.current) { setData(empty); setError(problem(issue)); }
    } finally { if (current === generation.current) setLoading(false); }
  }, []);
  useEffect(() => {
    const client = getParentClient(); let live = true;
    void client.auth.getSession().then(({ data, error: issue }) => { if (live) { if (issue) setError(problem(issue)); setUser(data.session?.user || null); setReady(true); } }).catch(issue => { if (live) { setError(problem(issue)); setReady(true); } });
    const { data: sub } = client.auth.onAuthStateChange((_event, session) => { if (live) { setUser(session?.user || null); setReady(true); } });
    return () => { live = false; sub.subscription.unsubscribe(); };
  }, []);
  useEffect(() => { setData(empty); if (user) void load(); else { generation.current++; setLoading(false); } return () => { generation.current++; }; }, [user?.id, load]);

  async function authenticate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    const form = new FormData(event.currentTarget), email = String(form.get("email")||"").trim(), password = String(form.get("password")||"");
    setBusy(true); setError(""); setNotice("");
    try {
      if (mode === "sign-up") {
        const { data: response, error: issue } = await getParentClient().auth.signUp({ email, password, options: { emailRedirectTo: `${window.location.origin}/parent-portal/` } });
        if (issue) throw issue;
        if (!response.session) { setNotice("Check your email for a confirmation link, then return here to sign in. If you already have an account, sign in instead."); setMode("sign-in"); }
        else setNotice("Account created. You can now request a student match.");
      } else {
        const { error: issue } = await getParentClient().auth.signInWithPassword({ email, password });
        if (issue) throw issue;
      }
    } catch (issue) { setError(problem(issue)); } finally { setBusy(false); }
  }
  async function requestMatch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (busy) return;
    const form = event.currentTarget, values = new FormData(form);
    setBusy(true); setError(""); setNotice("");
    try {
      const { error: issue } = await getParentClient().rpc("program_parent_submit_request", { parent_name_input: String(values.get("parent_name")||"").trim(), student_name_input: String(values.get("student_name")||"").trim() });
      if (issue) throw issue;
      form.reset(); setConnecting(false); await load(); setNotice("Your request was sent. A Future of Music administrator will review it before connecting your student's profile.");
    } catch (issue) { setError(problem(issue)); } finally { setBusy(false); }
  }
  async function signOut() { const { error: issue } = await getParentClient().auth.signOut(); if (issue) setError(problem(issue)); else { setNotice(""); setError(""); } }

  return <div className={styles.shell}><header className={styles.header}><a href="/" className={styles.brand}><img src="/images/logo.png" alt="Future of Music"/><i/><b>Family portal</b></a>{user&&<button className={styles.secondary} onClick={()=>void signOut()}>Sign out</button>}</header><main className={styles.container}>
    <div className={styles.topline}><div><p className={styles.eyebrow}>FUTURE OF MUSIC</p><h1>Family portal</h1><p>Your student’s program and the latest from Future of Music.</p></div>{user&&<button className={styles.secondary} onClick={()=>setConnecting(true)}>Connect a student</button>}</div>
    {error&&<div className={styles.notice} role="alert">{error}</div>}{notice&&<div className={styles.notice} role="status">{notice}</div>}
    {!ready?<p>Opening your family portal…</p>:!user?<section className={styles.section}><h2>{mode==="sign-in"?"Sign in":"Create your account"}</h2><p>Create a family account and request a student connection. Our team will verify it before opening the profile.</p><form className={styles.form} onSubmit={event=>void authenticate(event)}><label>Email address<input name="email" type="email" required autoComplete="email" maxLength={320}/></label><label>Password<input name="password" type="password" required minLength={6} autoComplete={mode==="sign-up"?"new-password":"current-password"}/></label><div className={styles.formActions}><button className={styles.primary} disabled={busy}>{busy?"Please wait…":mode==="sign-in"?"Sign in":"Create account"}</button><button type="button" className={styles.secondary} onClick={()=>{setMode(mode==="sign-in"?"sign-up":"sign-in");setError("");setNotice("");}}>{mode==="sign-in"?"Create account":"Sign in instead"}</button></div></form></section>:<>{loading&&<p>Loading your family updates…</p>}{data.students.length>0&&<nav className={styles.tabs} aria-label="Portal sections">{([["overview","Overview"],["students","My student"],["updates","News & events"],["photos","Photos"]] as const).map(([id,label])=><button key={id} aria-current={tab===id?"page":undefined} onClick={()=>setTab(id)}>{label}</button>)}</nav>}
    {!data.students.length&&<section className={styles.section}><h2>Connect your student</h2><p>Enter your student’s name and our team will verify your connection before their profile opens.</p><button className={styles.primary} onClick={()=>setConnecting(true)}>Request connection</button>{data.requests.map(r=><p key={r.id}>{r.student_name}: {r.status==="pending"?"Awaiting review":r.status}</p>)}</section>}
    {data.students.length>0&&(tab==="overview"||tab==="students")&&<section className={styles.section}><div className={styles.sectionHead}><div><p className={styles.eyebrow}>YOUR STUDENT</p><h2>Program profile</h2></div></div>{data.students.map((child,index)=><article key={`${child.name}-${index}`}><div className={styles.profile}><div className={styles.avatar}>{child.name.trim().split(/\s+/).slice(0,2).map(p=>p[0]).join("").toUpperCase()}</div><div className={styles.profileName}><h3>{child.name}</h3><p>{child.program} · {child.site}</p></div><div className={styles.profileNote}><strong>Program site</strong><span>{child.site}</span></div></div><div className={styles.surveyRow}><div><span className={styles.dot}/><span>Pre-program survey</span><strong>{child.pre_complete?"Complete":"Not yet complete"}</strong></div><div><span className={styles.dotMuted}/><span>Post-program survey</span><strong>{child.post_complete?"Complete":"Not yet complete"}</strong></div></div></article>)}<p className={styles.privacy}>Only survey completion is shown, never your student’s answers.</p></section>}
    {data.students.length>0&&(tab==="overview"||tab==="updates")&&<section className={styles.section}><div className={styles.sectionHead}><div><p className={styles.eyebrow}>STAY CONNECTED</p><h2>News & upcoming events</h2></div>{tab==="overview"&&<button className={styles.link} onClick={()=>setTab("updates")}>View all updates</button>}</div>{data.news.length?<div className={styles.newsGrid}>{data.news.map(item=><article className={styles.newsItem} key={item.id}>{item.image_data&&<img className={styles.updatePhoto} src={item.image_data} alt={item.image_alt}/>}<span className={styles.tag}>{item.category.toUpperCase()}</span><h3>{item.title}</h3>{(item.event_date||item.event_time||item.location)&&<p>{[item.event_date?eventDate(item.event_date):"",item.event_time?timeLabel(item.event_time):"",item.location].filter(Boolean).join(" · ")}</p>}<p>{item.body}</p></article>)}</div>:<div className={styles.empty}>No updates have been posted yet. Check back soon.</div>}</section>}{data.students.length>0&&tab==="photos"&&<section className={styles.section}><div className={styles.sectionHead}><div><p className={styles.eyebrow}>YOUR PROGRAM</p><h2>Photos</h2><p>Photos shared with your family in published updates.</p></div></div>{data.news.some(item=>item.image_data)?<div className={styles.photoGrid}>{data.news.filter(item=>item.image_data).map(item=><figure key={item.id}><img src={item.image_data} alt={item.image_alt}/><figcaption>{item.title}</figcaption></figure>)}</div>:<div className={styles.empty}>No photos have been shared with your family yet.</div>}</section>}</>}
    <footer className={styles.footer}>Future of Music · Questions? <a href="mailto:info@fomusic.org">info@fomusic.org</a></footer></main>
    {connecting&&<div className={styles.overlay} onClick={()=>setConnecting(false)}><div className={styles.modal} role="dialog" aria-modal="true" aria-labelledby="family-form-title" onClick={event=>event.stopPropagation()}><div className={styles.modalHead}><h2 id="family-form-title">Connect a student</h2><button className={styles.close} aria-label="Close" onClick={()=>setConnecting(false)}>×</button></div><p className={styles.formIntro}>Our team will verify your connection before the student’s profile opens.</p>{error&&<p className={styles.formError} role="alert">{error}</p>}<form className={styles.form} onSubmit={event=>void requestMatch(event)}><label>Your name<input name="parent_name" required maxLength={160} autoComplete="name"/></label><label>Student’s full name<input name="student_name" required maxLength={200}/></label><div className={styles.formActions}><button className={styles.primary} disabled={busy}>{busy?"Sending…":"Request connection"}</button><button type="button" className={styles.secondary} onClick={()=>setConnecting(false)}>Cancel</button></div></form></div></div>}
  </div>;
}
