"use client";

import { siteSurveyProgress } from './program-progress';
import type { Assessment, Feedback, Site, Student } from './program-model';
import styles from './site-progress.module.css';

type Props = {
  site: Site;
  students: Student[];
  assessments: Assessment[];
  feedback: Feedback[];
  onStudent: (student: Student) => void;
};

export default function SiteProgress({ site, students, assessments, feedback, onStudent }: Props) {
  const progress = siteSurveyProgress(site.id, students, assessments);
  const reviews = feedback.filter(row => row.site_id === site.id && row.form_version === 2);
  const teacher = reviews.filter(row => (row.target || 'dj_teacher') === 'dj_teacher').length;
  const coach = reviews.filter(row => row.target === 'coach_jeremiah').length;
  return <article className={styles.site}>
    <div className={styles.siteHeader}>
      <div><h4>{site.name}{site.active === false ? ' (archived)' : ''}</h4><p>{site.program}</p></div>
      <span>{progress.total} active student{progress.total === 1 ? '' : 's'}</span>
    </div>
    <div className={styles.progressGrid}>
      {([
        ['Pre-program survey', progress.pre],
        ['Post-program survey', progress.post],
        ['Skills checklist', progress.skills],
      ] as [string, number][]).map(([label, count]) => <div key={label}>
        <div className={styles.progressHeading}><span>{label}</span><strong>{count} / {progress.total}</strong></div>
        <progress max={progress.total || 1} value={count} aria-label={`${site.name}: ${count} of ${progress.total} completed ${label}`} />
      </div>)}
    </div>
    {progress.total ? <details className={styles.details}>
      <summary>{progress.needSurveys ? `${progress.needSurveys} student${progress.needSurveys === 1 ? '' : 's'} still need a pre- or post-survey` : 'All students have both surveys'} <span>View student progress</span></summary>
      <div className={styles.tableWrap}><table><thead><tr><th scope="col">Student</th><th scope="col">Pre-survey</th><th scope="col">Post-survey</th><th scope="col">Coach checklist</th></tr></thead>
        <tbody>{progress.roster.map(row => <tr key={row.student.id}><th scope="row"><button type="button" onClick={() => onStudent(row.student)}>{row.student.name}</button></th>
          {[row.pre, row.post, row.skills].map((complete, index) => <td key={index}><span className={complete ? styles.complete : styles.pending}>{complete ? 'Complete' : index === 2 ? 'Not recorded' : 'Needed'}</span></td>)}
        </tr>)}</tbody>
      </table></div>
    </details> : <p className={styles.empty}>No active students at this site.</p>}
    <p className={styles.feedback}>Anonymous feedback: {teacher} DJ teacher response{teacher === 1 ? '' : 's'} · {coach} Coach Jeremiah response{coach === 1 ? '' : 's'}. Responses aren’t linked to student names.</p>
  </article>;
}
