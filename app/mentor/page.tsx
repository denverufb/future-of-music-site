import type { Metadata } from "next";
import { PageShell } from "../components/SiteChrome";

export const metadata: Metadata = {
  title: "Youth Mentorship Application | Future of Music",
  alternates: { canonical: "https://fomusic.org/programs/mentorship/#apply" },
};

export default function MentorApplicationShortcut() {
  return <PageShell active="programs" mainClassName="editorial-page">
    <section className="editorial-container editorial-section">
      <h1>Youth mentorship application</h1>
      <p>Taking you to the application. If it doesn’t open automatically, use the link below.</p>
      <a className="button" href="/programs/mentorship/#apply">Continue to application</a>
      <script dangerouslySetInnerHTML={{ __html: 'window.location.replace("/programs/mentorship/#apply");' }} />
    </section>
  </PageShell>;
}
