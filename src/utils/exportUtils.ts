import type { Case, Juror, Question, CauseChallenge, PeremptoryStrikeAction } from '../types';

/**
 * Neutralizes spreadsheet formula injection (=, +, -, @, tab, CR) while keeping text readable.
 */
export function sanitizeCsvCell(raw: string | number | undefined | null): string {
  if (raw === undefined || raw === null) return '';
  if (typeof raw === 'number') return String(raw);
  const str = String(raw);
  const trimmed = str.trimStart();
  const safe =
    trimmed.length > 0 && /^[=+\-@]/.test(trimmed) && !/^[+-]?\d+(\.\d+)?$/.test(trimmed)
      ? `'${str}`
      : /^[\t\r]/.test(str)
      ? `'${str}`
      : str;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function buildJurorsCSVContent(
  jurors: Juror[],
  questions: Question[] = []
): string {
  const orderedQuestions = [...questions].sort((a, b) => a.order - b.order);

  const headers = [
    'Juror #',
    'Full Name',
    'Status',
    'Seat Assignment',
    'Rating (-3 to +3)',
    'Strike Plan',
    'Strike Plan Notes',
    'Age',
    'Birth Year',
    'Gender',
    'Race/Ethnicity',
    'Occupation',
    'Employer',
    'Area of County',
    'Education',
    'Marital Status',
    'Prior Jury Service',
    'General Notes',
    'Court Ruling / Strike Details',
    ...orderedQuestions.map((q, idx) => sanitizeCsvCell(`Q${idx + 1}: ${q.text}`)),
  ];

  const rows = jurors.map(j => {
    const seatAssignment =
      j.seatNumber !== undefined
        ? j.isAlternate
          ? `Alt ${j.seatNumber}`
          : `Seat ${j.seatNumber}`
        : '';

    const questionCells = orderedQuestions.map(q => {
      const resp = j.responses?.[q.id];
      if (!resp) return '""';
      if (resp.answeredYes && resp.note) return sanitizeCsvCell(`YES — ${resp.note}`);
      if (resp.answeredYes) return '"YES"';
      if (resp.note) return sanitizeCsvCell(`NO — ${resp.note}`);
      return '"NO"';
    });

    return [
      sanitizeCsvCell(j.jurorNumber),
      sanitizeCsvCell(j.fullName || ''),
      sanitizeCsvCell(j.status),
      sanitizeCsvCell(seatAssignment),
      String(j.rating ?? 0),
      sanitizeCsvCell(j.strikeIntent && j.strikeIntent !== 'none' ? j.strikeIntent : ''),
      sanitizeCsvCell(j.strikeIntentNote || ''),
      sanitizeCsvCell(j.age ?? ''),
      sanitizeCsvCell(j.birthYear ?? ''),
      sanitizeCsvCell(j.gender ?? ''),
      sanitizeCsvCell(j.raceEthnicity ?? ''),
      sanitizeCsvCell(j.occupation || ''),
      sanitizeCsvCell(j.employer || ''),
      sanitizeCsvCell(j.areaOfCounty || j.cityState || j.cityOrZip || ''),
      sanitizeCsvCell(j.education || ''),
      sanitizeCsvCell(j.maritalStatus || ''),
      sanitizeCsvCell(j.priorJuryService || ''),
      sanitizeCsvCell(j.notes || ''),
      sanitizeCsvCell(j.statusNotes || ''),
      ...questionCells,
    ];
  });

  return [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
}

export function exportJurorsToCSV(
  jurors: Juror[],
  caseName: string,
  questions: Question[] = []
) {
  const csvContent = buildJurorsCSVContent(jurors, questions);
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `${caseName.replace(/[^a-zA-Z0-9_-]/g, '_')}_jurors_${Date.now()}.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportCaseBackupJSON(
  caseData: Case,
  jurors: Juror[],
  questions: Question[],
  causeChallenges: CauseChallenge[],
  peremptoryStrikes: PeremptoryStrikeAction[]
) {
  const backup = {
    version: 1,
    exportedAt: new Date().toISOString(),
    caseData,
    jurors,
    questions,
    causeChallenges,
    peremptoryStrikes,
  };

  const jsonContent = JSON.stringify(backup, null, 2);
  const blob = new Blob([jsonContent], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.setAttribute('href', url);
  link.setAttribute('download', `${caseData.name.replace(/[^a-zA-Z0-9_-]/g, '_')}_backup_${Date.now()}.json`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
