import type { Grade } from "./model";

export type GpaReport = { id: string; student_id: string; gpa: number; reported_on: string; created_at?: string };
export type ChartPoint = { id: string; date: string; value: number };

export function gradeSeries(grades: Grade[], subject: string): ChartPoint[] {
  return grades.filter((grade) => grade.subject === subject && grade.percentage !== null && Number.isFinite(Number(grade.percentage)))
    .map((grade) => ({ id: grade.id, date: grade.reported_on, value: Number(grade.percentage) }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function gpaSeries(reports: GpaReport[]): ChartPoint[] {
  return reports.filter((report) => Number.isFinite(Number(report.gpa)))
    .map((report) => ({ id: report.id, date: report.reported_on, value: Number(report.gpa) }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function localDateLabel(value: string) {
  return new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" }).format(new Date(`${value}T12:00:00`));
}
