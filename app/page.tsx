import { PageShell } from "./components/SiteChrome";
import ProgramPhoto from "./components/ProgramPhoto";
import PartnerCarousel from "./components/PartnerCarousel";
import home from "./home-certificate.module.css";

export default function Home() {
  return <PageShell active="home" mainClassName="editorial-page community-home">
    <section className="home-opening">
      <div><p className="editorial-kicker">Future of Music · St. Louis</p><h1>Learn music.<br /><em>Create together.</em></h1><p className="editorial-lede">A place for young people to try the equipment, find a mentor, and turn their interests into something they can share. Explore our free DJ and mentorship programs.</p><div className={home.callout}><strong>Learn to DJ and earn a certificate</strong><p>Complete the DJ program and receive a certificate of completion.</p><a href="/programs/dj/#credential">Explore DJ program credentials</a></div><div className="button-row"><a className="button" href="/programs/dj/#registration">Join a free DJ class</a><a className="text-link" href="/about">Get to know us</a></div></div>
      <figure className="editorial-photo"><img src="/images/homepage-dj-students.jpg" alt="Young people smiling together behind DJ equipment" width="1280" height="635" loading="eager" fetchPriority="high" /></figure>
    </section>
    <section className="editorial-container impact-summary" aria-label="Our work in brief"><div><strong>200+</strong><span>young people served</span></div><div><strong>Free</strong><span>programs for participating students</span></div><div><strong>St. Louis</strong><span>youth-led and community-based</span></div></section>
    <section className="editorial-container editorial-section" id="programs">
      <div className="editorial-section-heading"><p className="editorial-kicker">Find your starting point</p><h2>Try something new.<br />Have people in your corner.</h2></div>
      <div className="editorial-programs">
        <article className="program-story"><ProgramPhoto name="hands-on-instruction" alt="An instructor and young students exploring a DJ controller together" /><div><p className="editorial-kicker">01 / Music & technology · Ages 8–18</p><h3>Youth DJ Program</h3><p>Learn to DJ with professional equipment while building communication and leadership skills. Students who complete the program receive a certificate of completion.</p><div className="editorial-links"><a href="/programs/dj">About the DJ program</a><a href="/programs/dj/#registration">Free class registration</a></div></div></article>
        <article className="program-story"><figure className="editorial-photo"><img src="/images/group-work.webp" alt="A mentor guiding a group of students as they explore music technology together" width="1600" height="1014" loading="lazy" /></figure><div><p className="editorial-kicker">02 / Guidance & development</p><h3>Mentorship Program</h3><p>A three-month, weekly commitment for St. Louis youth in grades 5–12. Build goals, communication, and direction alongside a mentor.</p><ul><li>30-minute weekly mentor meetings</li><li>Support for academics, career, leadership, and ideas</li><li>$50 completion stipend for meeting the commitment</li></ul><a className="button" href="/programs/mentorship/">Explore mentorship</a></div></article>
      </div>
    </section>
    <section className="editorial-band"><div className="editorial-container editorial-split"><ProgramPhoto name="class-community" alt="Future of Music students and their instructor gathered behind DJ equipment" /><div><p className="editorial-kicker">About Future of Music</p><h2>Started by a young creator.<br />Built for others.</h2><p>Aereon Robinson founded Future of Music after experiencing how hard it could be to find guidance as a young entrepreneur. Today, our team brings equipment, instruction, and mentorship to young people in St. Louis.</p><div className="editorial-links"><a href="/about">Read our story</a><a href="/team">Meet the team</a></div></div></div></section>
    <PartnerCarousel />
    <section className="editorial-container editorial-section home-support"><div><p className="editorial-kicker">Support our work</p><h2>Help keep these opportunities accessible.</h2><p>Donations support equipment, student resources, workshops, and mentorship. Future of Music is a 501(c)(3) nonprofit.</p><a className="button" href="/donate">Donate to Future of Music</a></div><div><p className="editorial-kicker">From our organization</p><h3>Stories & findings</h3><p>Read about our work, our approach to youth education, and what we learn along the way.</p><a className="text-link" href="/blog">Visit the blog</a></div></section>
  </PageShell>;
}
