"use client";
import { useState } from "react";
import { external } from "../components/SiteChrome";
import { calculateImpact, CAMPAIGN_GOAL } from "./impact-model";
import styles from "./campaign.module.css";

const presets = [20, 40, 100, 400];
export default function ImpactCalculator({ donateUrl }: { donateUrl:string }) {
  const [value, setValue] = useState("20");
  const impact = calculateImpact(value);
  const goalPercent = impact ? Math.round(impact.goalPercent * 100) / 100 : 0;
  return <div className={styles.calculator}>
    <div className={styles.calculatorTop}><h3>Choose an amount</h3><span>Estimated impact</span></div>
    <div className={styles.presets} aria-label="Suggested gift amounts">{presets.map(amount=><button type="button" key={amount} aria-pressed={impact?.amount===amount} onClick={()=>setValue(String(amount))}>${amount}</button>)}</div>
    <label className={styles.amountLabel} htmlFor="gift-amount">Or enter another amount <span>($)</span></label>
    <div className={styles.amountField}><span aria-hidden="true">$</span><input id="gift-amount" type="number" inputMode="decimal" min="0" max="1000000" step="0.01" value={value} onChange={e=>setValue(e.target.value)} aria-describedby="gift-explanation" /></div>
    <div className={styles.impactResult} aria-live="polite">
      {impact ? impact.places > 0 ? <><strong>{impact.places.toLocaleString()} {impact.places===1?"student place":"student places"}</strong><p>could be supported for four weeks at an estimated $20 per student.</p></> : <><strong>{impact.studentPercent}%</strong><p>of the estimated cost of one student’s four-week program.</p></> : <p>Enter an amount between $0 and $1,000,000 to see an estimate.</p>}
    </div>
    <div className={styles.calculatorProgress}><div><span>Illustrative portion of the $800 goal</span><strong>{goalPercent}%</strong></div><div className={styles.progressTrack} role="progressbar" aria-label="Illustrative portion of the campaign goal" aria-valuemin={0} aria-valuemax={100} aria-valuenow={goalPercent}><span style={{width:`${impact?.goalPercent||0}%`}} /></div></div>
    <a className={styles.darkButton} href={donateUrl} {...external}>Continue to Zeffy</a>
    <p id="gift-explanation" className={styles.calculatorNote}>Estimates are based on $20 per student. This calculator doesn’t track gifts or transfer your amount; enter it again on Zeffy.</p>
  </div>;
}
