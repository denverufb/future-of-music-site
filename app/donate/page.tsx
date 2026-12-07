import type { Metadata } from "next";
import { external, PageShell } from "../components/SiteChrome";
import ZeffyEmbed from "./ZeffyEmbed";
import styles from "./donate.module.css";

export const metadata: Metadata = {
  title: "Donate | Future of Music",
  description: "Support free youth music education and mentorship at Future of Music. Donate securely through Zeffy.",
};

export default function DonatePage() {
  return <PageShell active="donate" mainClassName="editorial-page">
    <section className={styles.donationSection} id="give" aria-labelledby="donate-title">
      <div className={styles.layout}>
        <div className={styles.intro}>
          <p className={styles.kicker}>Support Future of Music</p>
          <h1 id="donate-title">Make a donation.</h1>
          <p className={styles.lede}>Your gift helps young people access free music education, equipment, and mentorship in St. Louis.</p>
          <a className={styles.storyLink} href="/about">About our organization</a>
        </div>
        <div className={styles.formArea}>
          <div className={styles.formHeading}>
            <div><h2>Give securely</h2><p>Donations are processed through Zeffy.</p></div>
          </div>
          <ZeffyEmbed />
          <p className={styles.fallback}>Having trouble with the form? <a href="https://www.zeffy.com/embed/donation-form/future-of-music" {...external}>Open it in a new tab</a>.</p>
        </div>
      </div>
    </section>
    <section className={styles.about} aria-label="About your gift">
      <div><h2>Music is just the beginning.</h2><p>Future of Music uses music and mentorship to help young people build confidence, communication, and leadership skills.</p><a href="/about">Read our story</a></div>
      <div><h2>Questions about giving?</h2><p>We’re happy to talk about donations, equipment support, and partnerships.</p><a href="mailto:info@fomusic.org?subject=Donation%20Question">Contact our team</a><p className={styles.tax}>Future of Music is a 501(c)(3) nonprofit.<br />EIN: 33-4753021</p></div>
    </section>
  </PageShell>;
}
