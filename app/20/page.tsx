import type { Metadata } from "next";
import { external, PageShell } from "../components/SiteChrome";
import ZeffyEmbed from "../donate/ZeffyEmbed";
import styles from "./campaign.module.css";

export const metadata: Metadata = {
  title: "20 for 20 | Future of Music",
  description: "Help bring free, four-week DJ programs to students at two St. Louis schools.",
};

const donateUrl = "https://www.zeffy.com/en-US/donation-form/future-of-music";

export default function TwentyForTwentyPage() {
  return <PageShell active="donate" mainClassName={styles.page}>
    <section className={styles.opening} aria-labelledby="campaign-title">
      <div className={styles.storyColumn}>
        <div className={styles.heroCopy}>
        <p className={styles.eyebrowLight}>Future of Music · 20 for 20</p>
        <h1 id="campaign-title">Help bring DJ programs to two schools.</h1>
        <p className={styles.heroLead}>About $20 can support one student in a four-week DJ program. Together, we can help bring that opportunity to young people who may not otherwise have access.</p>
        <p className={styles.heroNote}>We’re raising an estimated $800 to bring two free programs to schools serving youth with limited access to these opportunities.</p>
        <a className={styles.goldButton} href="#give">Give to the campaign</a>
        </div>
        <figure className={styles.openingPhoto}><img src="/images/programs/jennings-students-controls-1600.webp" alt="Students learning the controls of DJ equipment with their instructor" width="1600" height="1067" fetchPriority="high" /><figcaption>Future of Music students learning together.</figcaption></figure>
      </div>
      <div className={styles.giveColumn} id="give">
        <p className={styles.eyebrow}>Make a difference</p>
        <h2>Give to 20 for 20</h2>
        <p>Choose an amount to help young people access free music education.</p>
        <ZeffyEmbed />
        <a className={styles.mobileGive} href={donateUrl} {...external}>Open the secure donation form</a>
        <p className={styles.mobileGiveNote}>On phones, the form opens on Zeffy so all its fields are easy to use.</p>
        <p className={styles.giveFallback}>Secure donations are processed by Zeffy. If the form doesn’t load, <a href={donateUrl} {...external}>open it on Zeffy</a>.</p>
      </div>
    </section>

    <section className={styles.goalStrip} aria-label="Campaign goal">
      <div><strong>2</strong><span>school programs</span></div><div><strong>4 weeks</strong><span>of music learning</span></div><div><strong>~40</strong><span>student places</span></div><div><strong>$800</strong><span>estimated goal</span></div>
    </section>

    <section className={styles.intro} aria-labelledby="opportunity-title">
      <div><p className={styles.eyebrow}>The opportunity</p><h2 id="opportunity-title">Talent is everywhere.<br />Access isn’t.</h2></div>
      <div><p>Not every young person has access to professional music equipment or a mentor who can show them how to use it. Future of Music brings both into the places where students learn.</p><p>We’re working to fund two free, four-week DJ programs at schools serving youth with limited access to opportunities like these.</p></div>
    </section>

    <section className={styles.goalSection} aria-labelledby="goal-title">
      <div className={styles.goalHeading}><div><p className={styles.eyebrow}>Our campaign goal</p><h2 id="goal-title">Two four-week school programs.</h2></div><p>Based on a class of about 20 students, we estimate $400 for one school program and $800 for two. Actual costs and class sizes may vary.</p></div>
      <div className={styles.goalMath}><div><strong>$20</strong><span>estimated per student</span></div><span className={styles.mathSign} aria-hidden="true">×</span><div><strong>20</strong><span>students per class</span></div><span className={styles.mathSign} aria-hidden="true">×</span><div><strong>2</strong><span>school programs</span></div><span className={styles.mathSign} aria-hidden="true">=</span><div><strong>$800</strong><span>estimated goal</span></div></div>
      <p className={styles.goalFootnote}>This is a campaign goal, not a live fundraising total. Gifts are processed through Future of Music’s 20 for 20 form on Zeffy.</p>
    </section>

    <section className={styles.experience} aria-labelledby="experience-title">
      <figure><img src="/images/programs/student-headphones-1600.webp" alt="A young student listening through headphones while learning to DJ" width="1600" height="1216" loading="lazy" /></figure>
      <div><p className={styles.eyebrow}>Beyond the equipment</p><h2 id="experience-title">Music is where it starts.</h2><p>Students get hands-on experience with professional DJ equipment. They learn to listen, make creative decisions, work with classmates, and share what they’ve made.</p><p>Every lesson is designed to support leadership, communication, teamwork, and the confidence to try something new.</p><a className={styles.textLink} href="/programs/dj/">Explore the youth DJ program</a></div>
    </section>

    <section className={styles.finalCall}><div><p className={styles.eyebrowLight}>20 for 20</p><h2>Help us make the next program possible.</h2><p>Your gift supports Future of Music’s work to provide free music education and youth development in St. Louis.</p></div><div><a className={styles.goldButton} href="#give">Donate to the campaign</a><p>Future of Music is a 501(c)(3) nonprofit, EIN 33-4753021.</p></div></section>
  </PageShell>;
}
