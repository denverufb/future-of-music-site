"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { getPublicApplicationClient } from "../mentorship/client";
import { submitPublicApplication } from "../mentorship/public-application-submit";
import styles from "./team.module.css";

export function YouthDevelopmentMentorApplication() {
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error" | "uncertain">("idle");
  const [message, setMessage] = useState("");
  const submitting = useRef(false);
  const confirmation = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (status === "sent" && confirmation.current) {
      confirmation.current.scrollIntoView({ block: "center" });
      confirmation.current.focus({ preventScroll: true });
    }
  }, [status]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current) return;
    submitting.current = true;
    const form = new FormData(event.currentTarget);
    setStatus("sending");
    setMessage("");

    const payload = {
      full_name: String(form.get("full_name") || "").trim(),
      date_of_birth: String(form.get("date_of_birth") || ""),
      phone: String(form.get("phone") || "").trim(),
      email: String(form.get("email") || "").trim().toLowerCase(),
      school: String(form.get("school") || "").trim(),
      salutation: String(form.get("salutation") || "").trim(),
      career_path: String(form.get("career_path") || "").trim(),
      why_mentor: String(form.get("why_mentor") || "").trim(),
    };
    const result = await submitPublicApplication(
      () => getPublicApplicationClient().from("mentorship_mentor_applications").insert(payload),
      () => {
        setStatus("uncertain");
        setMessage("We’re still waiting for confirmation. Your application may have been received. Please contact info@fomusic.org before submitting again.");
      },
    );

    if (result === "rejected") {
      submitting.current = false;
      setStatus("error");
      setMessage("We could not send your application. Please check each answer and try again.");
      return;
    }
    if (result === "uncertain") {
      setStatus("uncertain");
      setMessage("We couldn’t confirm whether your application was received. Please contact info@fomusic.org before submitting again.");
      return;
    }
    setStatus("sent");
    setMessage("Thank you—your Youth Development Mentor application was received securely.");
  }

  return <section className={styles.mentorApplication} aria-labelledby="mentor-application-title">
    <div className={styles.applicationIntro}>
      <p>Apply now</p>
      <h3 id="mentor-application-title">Bring your time,<br />care, and perspective.</h3>
      <span>Every field is required except salutation. Applications are reviewed privately by Future of Music.</span>
    </div>
    {status === "sent" ? <div className={styles.mentorForm}><div ref={confirmation} className={styles.formSuccess} role="status" tabIndex={-1}><strong>Application sent!</strong><p>{message}</p></div></div> : <form className={styles.mentorForm} onSubmit={submit}>
      <label>Full name<input required name="full_name" autoComplete="name" maxLength={200} /></label>
      <label>Date of birth<input required name="date_of_birth" type="date" autoComplete="bday" /></label>
      <label>Phone number<input required name="phone" type="tel" autoComplete="tel" maxLength={40} /></label>
      <label>Email address<input required name="email" type="email" autoComplete="email" maxLength={320} /></label>
      <label>School<input required name="school" maxLength={240} /></label>
      <label>Salutation <small>(if any)</small><input name="salutation" autoComplete="honorific-prefix" maxLength={50} /></label>
      <label className={styles.wideField}>Intended career path<input required name="career_path" maxLength={500} /></label>
      <label className={styles.wideField}>Why would you be a strong Youth Development Mentor?<textarea required name="why_mentor" minLength={20} maxLength={2000} /></label>
      {message && <p className={styles.formError} role="status">{message}</p>}
      <button type="submit" className={styles.submitApplication} disabled={status === "sending" || status === "uncertain"}>{status === "sending" ? "Sending application…" : status === "uncertain" ? "Confirmation unavailable" : "Submit application"}<span aria-hidden="true">→</span></button>
    </form>}
  </section>;
}
