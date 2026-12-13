import type { Assessment, Student } from './program-model';

export type StudentSurveyProgress = {
  student: Student;
  pre: boolean;
  post: boolean;
  skills: boolean;
};

/** Count people, not submissions. Legacy surveys remain in records but do not
 * satisfy the current four-question forms. */
export function siteSurveyProgress(siteId: string, students: Student[], assessments: Assessment[]) {
  const roster: StudentSurveyProgress[] = students
    .filter(student => student.active && student.site_id === siteId)
    .map(student => {
      const current = assessments.filter(record => record.student_id === student.id && record.payload.form_version === 2);
      return {
        student,
        pre: current.some(record => record.kind === 'pre'),
        post: current.some(record => record.kind === 'post'),
        skills: current.some(record => record.kind === 'skills'),
      };
    })
    .sort((a, b) => a.student.name.localeCompare(b.student.name));
  return {
    roster,
    total: roster.length,
    pre: roster.filter(row => row.pre).length,
    post: roster.filter(row => row.post).length,
    skills: roster.filter(row => row.skills).length,
    needSurveys: roster.filter(row => !row.pre || !row.post).length,
  };
}
