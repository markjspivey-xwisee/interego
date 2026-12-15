type ExportAttempt = {
  registration: string; courseId: string; version: number;
  outcome: { completed: boolean; passed: boolean; score: number } | null;
};

/** RFC 4180 quoting plus text-forcing prefix for formula-capable spreadsheet cells. */
export function csvCell(value: string | number | boolean | null): string {
  let text = String(value ?? '').replace(/[\u0000-\u001f\u007f-\u009f]/g, ' ');
  if (typeof value === 'string' && /^[=+\-@\uFF1D\uFF0B\uFF0D\uFF20]/.test(text.trimStart())) text = "'" + text;
  return '"' + text.replaceAll('"', '""') + '"';
}

export function renderLearningLinkExport(attempts: readonly ExportAttempt[]): string {
  return [
    ['registration', 'course_revision', 'version', 'result_recorded', 'completed', 'passed', 'score'],
    ...attempts.map(a => [a.registration, a.courseId, a.version, a.outcome !== null,
      a.outcome?.completed ?? null, a.outcome?.passed ?? null, a.outcome?.score ?? null]),
  ].map(row => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
