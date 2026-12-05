const partners = [
  {name:"Jennings School District",href:"https://www.jenningsk12.org/",description:"Music and creative technology opportunities for Jennings students.",image:"/partners/jennings-school-district.png"},
  {name:"CreatorLaunch",href:"https://www.youthcreatorlaunch.org/",description:"Music, entrepreneurship, and support for young creators.",image:"/partners/creatorlaunch.png"},
  {name:"Next Prep",href:"https://theopportunitytrust.org/our-work/nextprep/",description:"College, career, and professional readiness.",image:"/partners/next-prep.png"},
  {name:"Missouri Arts Council",href:"https://missouriartscouncil.org/",description:"Arts support in Missouri.",image:"/partners/missouri-arts-council.webp"},
  {name:"Girl Scouts of Eastern Missouri",href:"https://www.girlscoutsem.org/",description:"Youth leadership in eastern Missouri.",image:"/partners/girl-scouts-eastern-missouri-official.png"},
  {name:"Beyond Housing",href:"https://beyondhousing.org/",description:"Community development in the St. Louis region.",image:"/partners/beyond-housing.webp"},
];
export default function PartnerCarousel() {
  return <section className="editorial-container editorial-section" aria-labelledby="partner-heading">
    <div className="editorial-section-heading"><p className="editorial-kicker">Our community</p><h2 id="partner-heading">Funders &amp; Partners</h2><p>Our funders and community partners help make opportunities possible for young people.</p></div>
    <div className="editorial-partners">{partners.map(partner=><a href={partner.href} target="_blank" rel="noopener noreferrer" key={partner.name}>{partner.image ? <><div className={`partner-logo${partner.name === "Next Prep" ? " next-prep" : ""}`}><img src={partner.image} alt={`${partner.name} logo`} loading="lazy" /></div><h3>{partner.name}</h3></> : <div className="partner-logo"><h3>{partner.name}</h3></div>}</a>)}</div>
    <p>With public support from the Missouri Arts Council, a state agency.</p>
    <a className="text-link" href="mailto:info@fomusic.org?subject=Future%20of%20Music%20Partnership">Ask about a partnership</a>
  </section>;
}
