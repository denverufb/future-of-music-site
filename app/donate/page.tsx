import type { Metadata } from "next";
import { external, PageShell } from "../components/SiteChrome";
import ZeffyEmbed from "./ZeffyEmbed";
import styles from "./donate.module.css";

export const metadata: Metadata = {
  title: "Donate | Future of Music",
  description: "Help St. Louis youth access free music education, professional equipment, and mentorship through Future of Music.",
};

export default function DonatePage() {
  return <PageShell active="donate" mainClassName="editorial-page">
    <section className={styles.donationSection} aria-labelledby="donate-title">
      <div className={styles.layout}>
        <div className={styles.intro}>
          <p className={styles.kicker}>Give young people access</p>
          <h1 id="donate-title">Talent is everywhere.<br /><span>Access isn’t.</span></h1>
          <p className={styles.lede}>Every young person deserves the chance to discover what they can do. Your gift helps bring free music education, professional equipment, and mentorship to St. Louis youth.</p>
          <p className={styles.heroFact}><strong>About $20</strong> can support one student in a four-week DJ program.</p>
          <a className={styles.giveLink} href="#give">Make a donation</a>
          <figure className={styles.heroPhoto}>
            <img src="/images/programs/jennings-students-controls-1600.webp" alt="Students exploring DJ controllers together with their instructor" width="1600" height="1067" fetchPriority="high" />
            <figcaption>Learning together at the DJ controller.</figcaption>
          </figure>
        </div>
        <div className={styles.formArea} id="give">
          <div className={styles.formHeading}>
            <p className={styles.formKicker}>Make an opportunity possible</p>
            <h2>Give to Future of Music</h2>
            <p>Choose an amount that feels right for you, or <a href="/20/">explore the 20 for 20 campaign</a>.</p>
          </div>
          <ZeffyEmbed />
          <a className={styles.mobileFormLink} href="https://www.zeffy.com/embed/donation-form/future-of-music" {...external}>Open the secure donation form</a>
          <p className={styles.mobileTrust}>Donations are securely processed through Zeffy.</p>
          <p className={styles.fallback}>Secure donations are processed through Zeffy. Having trouble? <a href="https://www.zeffy.com/embed/donation-form/future-of-music" {...external}>Open the form in a new tab</a>.</p>
        </div>
      </div>
    </section>

    <section className={styles.impactBand} aria-label="Our reach">
      <div className={styles.impactInner}>
        <div><strong>200+</strong><span>young people served</span></div>
        <div><strong>Free</strong><span>programs for students</span></div>
        <div><strong>St. Louis</strong><span>youth and community</span></div>
      </div>
    </section>

    <section className={styles.campaign} aria-labelledby="campaign-title">
      <div className={styles.campaignInner}>
        <div><p className={styles.campaignKicker}>The 20 for 20 campaign</p><h2 id="campaign-title">Fund a class together.</h2><p>When 20 people give $20, together they could help bring a free four-week DJ program to a class of approximately 20 students. Our goal is to support two school programs.</p><a href="/20/">Explore the 20 for 20 campaign</a><p className={styles.estimate}>Based on an estimated $20 per student in a class of 20. Actual program costs and class sizes may vary. Donations support Future of Music’s programs.</p></div>
        <div className={styles.campaignMath} aria-label="20 gifts of 20 dollars equals 400 dollars"><div><strong>20</strong><span>people</span></div><b aria-hidden="true">×</b><div><strong>$20</strong><span>each</span></div><b aria-hidden="true">=</b><div><strong>$400</strong><span>together</span></div></div>
      </div>
    </section>

    <section className={styles.whySection} aria-label="About your gift">
      <div className={styles.whyHeading}>
        <div><p className={styles.kicker}>Why your support matters</p><h2>Why access matters.</h2></div>
        <div><p>Not every child has a music studio, professional equipment, or someone to show them where to begin. Future of Music brings those opportunities into the spaces where young people learn.</p><p>Our programs are free to participating students. Your support helps us continue offering them without cost to families.</p></div>
      </div>
      <div className={styles.impactStory}>
        <figure><img src="/images/programs/students-together-800.webp" alt="Two young Future of Music students together behind a DJ controller" width="800" height="987" loading="lazy" /></figure>
        <div className={styles.studentImpact}>
          <p className={styles.kicker}>What this can mean for one student</p>
          <h2>What your gift means for a student.</h2>
          <p>For about $20, a student can have four weeks to put on headphones, learn the controls, and make a first mix with classmates. Along the way, they practice how to lead, communicate, and try something unfamiliar.</p>
          <p>Music is the starting point. The confidence and connections students build can carry beyond the classroom.</p>
          <a href="/programs/dj/">See the youth DJ program</a>
        </div>
      </div>
    </section>

    <section className={styles.fundingSection} aria-labelledby="funding-title">
      <div className={styles.fundingInner}>
        <div className={styles.fundingIntro}><p className={styles.lightKicker}>Where your support goes</p><h2 id="funding-title">The tools and people behind each opportunity.</h2><p>Gifts help support the resources that make our programs possible.</p></div>
        <div className={styles.fundingItems}>
          <article><span aria-hidden="true"><svg viewBox="0 0 32 32" fill="none"><rect x="3" y="7" width="26" height="18" rx="2"/><circle cx="10" cy="16" r="4"/><circle cx="22" cy="16" r="4"/><path d="M16 10v12"/></svg></span><div><h3>Equipment &amp; technology</h3><p>DJ controllers, headphones, and the tools students use to learn and create.</p></div></article>
          <article><span aria-hidden="true"><svg viewBox="0 0 32 32" fill="none"><path d="M12 23V8l13-3v15M12 12l13-3"/><ellipse cx="8.5" cy="23.5" rx="3.5" ry="2.5"/><ellipse cx="21.5" cy="20.5" rx="3.5" ry="2.5"/></svg></span><div><h3>Hands-on instruction</h3><p>Educators, learning materials, and activities that bring music and teamwork together.</p></div></article>
          <article><span aria-hidden="true"><svg viewBox="0 0 32 32" fill="none"><circle cx="16" cy="10" r="4"/><path d="M8 26c0-5 3-8 8-8s8 3 8 8M5 12a3 3 0 0 0 0 6M27 12a3 3 0 0 1 0 6M3 25c0-3 1-5 4-6M29 25c0-3-1-5-4-6"/></svg></span><div><h3>Mentorship &amp; youth development</h3><p>Guidance and experiences that help young people explore their goals and build confidence.</p></div></article>
        </div>
      </div>
    </section>

    <section className={styles.closing}>
      <div><p className={styles.kicker}>About Future of Music</p><h2>Why Future of Music?</h2><p>Founded by Aereon Robinson, Future of Music creates opportunities for young people to explore music, leadership, and entrepreneurship. We believe access to the right tools and support can open new possibilities.</p><a href="/about">Get to know our story</a></div>
      <div className={styles.closingGive}><h3>Support young people in St. Louis.</h3><p>Help make more moments like these possible.</p><a className={styles.giveLink} href="#give">Donate today</a><p className={styles.tax}>Future of Music is a 501(c)(3) nonprofit.<br />EIN: 33-4753021</p><p className={styles.contact}>Questions? <a href="mailto:info@fomusic.org?subject=Donation%20Question">Contact our team</a>.</p></div>
    </section>
  </PageShell>;
}
