import type { Juror, Question } from '../types';

export interface ParsedJurorData {
  jurorNumber: string;
  fullName: string;
  birthYear?: string;
  age?: string;
  gender?: string;
  raceEthnicity?: string;
  occupation?: string;
  employer?: string;
  cityOrZip?: string;
  maritalStatus?: string;
  education?: string;
  notes?: string;
}

export function calculateAgeFromBirthYear(birthYear: number | string | undefined): number | undefined {
  if (!birthYear) return undefined;
  const cleaned = String(birthYear).replace(/[^0-9]/g, '').trim();
  const num = parseInt(cleaned, 10);
  if (isNaN(num)) return undefined;
  const currentYear = new Date().getFullYear();
  let fullYear = num;
  if (num < 100) {
    const currentTwoDigit = currentYear % 100;
    fullYear = num <= currentTwoDigit ? 2000 + num : 1900 + num;
  }
  const age = currentYear - fullYear;
  return age >= 0 && age <= 125 ? age : undefined;
}

export function parseJurorAgeAndBirthYear(raw: string | number | undefined): { age?: string; birthYear?: string } {
  if (raw === undefined || raw === null) return {};
  const str = String(raw).trim();
  if (!str) return {};

  const now = new Date();
  const currentYear = now.getFullYear();

  // 1. Check full date strings first (e.g. "04/15/1980", "4-15-80", "1980-04-15", "1980/04/15")
  const isoMatch = str.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
  if (isoMatch) {
    const year = parseInt(isoMatch[1], 10);
    const month = parseInt(isoMatch[2], 10);
    const day = parseInt(isoMatch[3], 10);
    if (year >= 1900 && year <= currentYear) {
      let age = currentYear - year;
      if (
        month >= 1 &&
        month <= 12 &&
        (now.getMonth() + 1 < month || (now.getMonth() + 1 === month && now.getDate() < day))
      ) {
        age--;
      }
      return {
        birthYear: String(year),
        age: age >= 0 && age <= 125 ? String(age) : undefined,
      };
    }
  }

  const usDateMatch = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
  if (usDateMatch) {
    const month = parseInt(usDateMatch[1], 10);
    const day = parseInt(usDateMatch[2], 10);
    let year = parseInt(usDateMatch[3], 10);
    if (year < 100) {
      const twoDigitCurrent = currentYear % 100;
      year = year <= twoDigitCurrent ? 2000 + year : 1900 + year;
    }
    if (year >= 1900 && year <= currentYear) {
      let age = currentYear - year;
      if (
        month >= 1 &&
        month <= 12 &&
        (now.getMonth() + 1 < month || (now.getMonth() + 1 === month && now.getDate() < day))
      ) {
        age--;
      }
      return {
        birthYear: String(year),
        age: age >= 0 && age <= 125 ? String(age) : undefined,
      };
    }
  }

  const num = parseInt(str.replace(/[^0-9]/g, ''), 10);
  if (isNaN(num)) return { age: str };

  // 2. 4-digit birth year (e.g. 1975)
  if (num >= 1900 && num <= currentYear) {
    const calcAge = currentYear - num;
    return {
      birthYear: String(num),
      age: calcAge >= 0 && calcAge <= 125 ? String(calcAge) : undefined,
    };
  }

  // 3. Direct age (e.g. 18 to 110)
  if (num >= 18 && num <= 110 && !/^'\d{2}$/.test(str)) {
    return {
      age: String(num),
      birthYear: String(currentYear - num),
    };
  }

  // 4. 2-digit year (e.g. '85 or 05 -> 2005)
  const calcAge = calculateAgeFromBirthYear(num);
  if (calcAge !== undefined && num < 100) {
    const twoDigitCurrent = currentYear % 100;
    const fullYear = num <= twoDigitCurrent ? 2000 + num : 1900 + num;
    return {
      birthYear: String(fullYear),
      age: String(calcAge),
    };
  }

  return { age: str };
}

/**
 * Robust CSV/TSV parser supporting quotes, commas, tabs, and line breaks.
 */
export function parseDelimitedText(text: string): string[][] {
  const lines: string[][] = [];
  const rows = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');

  for (const rawLine of rows) {
    if (!rawLine.trim()) continue;
    
    // Check delimiter: tab vs comma
    const isTab = rawLine.includes('\t');
    const delimiter = isTab ? '\t' : ',';
    
    const row: string[] = [];
    let insideQuotes = false;
    let currentCell = '';

    for (let i = 0; i < rawLine.length; i++) {
      const char = rawLine[i];
      if (char === '"') {
        if (insideQuotes && rawLine[i + 1] === '"') {
          currentCell += '"';
          i++; // skip escaped quote
        } else {
          insideQuotes = !insideQuotes;
        }
      } else if (char === delimiter && !insideQuotes) {
        row.push(currentCell.trim());
        currentCell = '';
      } else {
        currentCell += char;
      }
    }
    row.push(currentCell.trim());
    lines.push(row);
  }

  return lines;
}

/**
 * Intelligent field matcher for court roster headers
 */
function findIndex(headers: string[], regexPatterns: RegExp[]): number {
  return headers.findIndex(h => {
    const clean = h.toLowerCase().replace(/[^a-z0-9]/g, '');
    return regexPatterns.some(pattern => pattern.test(clean));
  });
}

export function parseQuestionnaireResponseCell(
  rawCell: string | undefined
): { answeredYes: boolean; note?: string } | null {
  if (!rawCell) return null;
  const trimmed = rawCell.trim();
  if (!trimmed || /^(-|n\/a|none|blank)$/i.test(trimmed)) return null;

  const yesMatch = trimmed.match(/^(?:yes|y|true|1)(?:[\s:—\-–,]+(.*))?$/i);
  if (yesMatch) {
    const extra = yesMatch[1]?.trim();
    return { answeredYes: true, note: extra || undefined };
  }

  const noMatch = trimmed.match(/^(?:no|n|false|0)(?:[\s:—\-–,]+(.*))?$/i);
  if (noMatch) {
    const extra = noMatch[1]?.trim();
    return { answeredYes: false, note: extra || undefined };
  }

  // Substantive written SJQ answer: flag affirmative response with full text preserved as note
  return { answeredYes: true, note: trimmed };
}

export function parseRosterWithQuestions(
  matrix: string[][],
  caseId: string,
  startingQuestionOrder = 1
): { jurors: Juror[]; importedQuestions: Question[] } {
  if (matrix.length === 0) return { jurors: [], importedQuestions: [] };

  const firstRow = matrix[0];
  const hasHeader = firstRow.some(cell =>
    /^(juror|number|no|name|age|dob|birth|occ|job|city|zip|gender|race|sex|status|seat|q\d)/i.test(cell.trim())
  );

  let headers: string[] = [];
  let dataRows: string[][] = [];

  if (hasHeader) {
    headers = firstRow;
    dataRows = matrix.slice(1);
  } else {
    headers = ['Juror #', 'Full Name', 'Occupation', 'Birth Year', 'Gender', 'Area of County'];
    dataRows = matrix;
  }

  const numIdx = findIndex(headers, [/jurorno/, /jurornum/, /badge/, /^juror$/, /^no$/, /^number$/, /^id$/]);
  const nameIdx = findIndex(headers, [/fullname/, /^name$/, /jurorname/, /prospectivejuror/]);
  const birthYearIdx = findIndex(headers, [/birthyear/, /^birth$/, /dobyear/, /^yob$/, /yearofbirth/]);
  const ageIdx = findIndex(headers, [/^age$/, /^dob$/, /dateofbirth/]);
  const genderIdx = findIndex(headers, [/^gender$/, /^sex$/]);
  const raceIdx = findIndex(headers, [/^race/, /ethnicity/]);
  const occIdx = findIndex(headers, [/occupation/, /^job$/, /^title$/, /profession/]);
  const empIdx = findIndex(headers, [/employer/, /company/]);
  const cityIdx = findIndex(headers, [/^area/, /county/, /precinct/, /district/, /^city/, /^state$/, /residence/, /address/, /zip/]);
  const maritalIdx = findIndex(headers, [/marital/, /spouse/]);
  const eduIdx = findIndex(headers, [/education/, /degree/, /school/]);
  const priorJuryIdx = findIndex(headers, [/priorjury/, /juryservice/]);
  const notesIdx = findIndex(headers, [/^notes$/, /generalnotes/, /^comments$/]);

  const claimedIndices = new Set(
    [
      numIdx,
      nameIdx,
      birthYearIdx,
      ageIdx,
      genderIdx,
      raceIdx,
      occIdx,
      empIdx,
      cityIdx,
      maritalIdx,
      eduIdx,
      priorJuryIdx,
      notesIdx,
    ].filter(i => i !== -1)
  );

  const timestamp = Date.now();
  const importedQuestions: Question[] = [];
  const questionColMap: { colIdx: number; questionId: string }[] = [];

  if (hasHeader) {
    headers.forEach((rawHeader, colIdx) => {
      if (claimedIndices.has(colIdx)) return;
      const cleanHeader = rawHeader.trim();
      if (!cleanHeader) return;
      // Skip system export metadata columns so re-importing an Empanel CSV doesn't duplicate internal fields as questions
      if (/^(status|seat\s*number|seat\s*assignment|rating|strike\s*plan|court\s*ruling|cause\s*\/)/i.test(cleanHeader)) {
        return;
      }
      const qText = cleanHeader.replace(/^Q\d+\s*[:.\-]\s*/i, '').trim() || cleanHeader;
      const qId = `q-sjq-${timestamp}-${colIdx}`;
      importedQuestions.push({
        id: qId,
        caseId,
        text: qText,
        category: 'Questionnaire',
        order: startingQuestionOrder + importedQuestions.length,
        createdAt: timestamp + colIdx,
      });
      questionColMap.push({ colIdx, questionId: qId });
    });
  }

  const jurors: Juror[] = dataRows.map((row, index) => {
    const rawNumber = numIdx !== -1 && row[numIdx] ? row[numIdx] : String(index + 1);
    const jurorNumber = rawNumber.replace(/[^0-9A-Za-z-]/g, '').trim() || String(index + 1);

    let fullName = '';
    if (nameIdx !== -1 && row[nameIdx]) {
      fullName = row[nameIdx];
    } else if (row.length > 1 && numIdx === 0) {
      fullName = row[1];
    } else {
      fullName = `Juror #${jurorNumber}`;
    }

    const rawAgeOrBirth = birthYearIdx !== -1 ? row[birthYearIdx] : ageIdx !== -1 ? row[ageIdx] : undefined;
    const { age, birthYear } = parseJurorAgeAndBirthYear(rawAgeOrBirth);
    const gender = genderIdx !== -1 ? row[genderIdx] : undefined;
    const raceEthnicity = raceIdx !== -1 ? row[raceIdx] : undefined;
    const occupation = occIdx !== -1 ? row[occIdx] : undefined;
    const employer = empIdx !== -1 ? row[empIdx] : undefined;
    const cityOrZip = cityIdx !== -1 ? row[cityIdx] : undefined;
    const maritalStatus = maritalIdx !== -1 ? row[maritalIdx] : undefined;
    const education = eduIdx !== -1 ? row[eduIdx] : undefined;
    const priorJuryService = priorJuryIdx !== -1 ? row[priorJuryIdx] : undefined;
    const notes = notesIdx !== -1 && row[notesIdx] ? row[notesIdx].trim() : '';

    const responses: Record<string, { answeredYes: boolean; note?: string }> = {};
    for (const { colIdx, questionId } of questionColMap) {
      const parsedResp = parseQuestionnaireResponseCell(row[colIdx]);
      if (parsedResp) {
        responses[questionId] = parsedResp;
      }
    }

    return {
      id: `juror-${caseId}-${jurorNumber}-${Math.random().toString(36).substring(2, 6)}`,
      caseId,
      jurorNumber,
      fullName: fullName.trim(),
      birthYear: birthYear || undefined,
      age: age || undefined,
      gender: gender ? gender.trim() : undefined,
      raceEthnicity: raceEthnicity ? raceEthnicity.trim() : undefined,
      occupation: occupation ? occupation.trim() : undefined,
      employer: employer ? employer.trim() : undefined,
      areaOfCounty: cityOrZip ? cityOrZip.trim() : undefined,
      cityState: cityOrZip ? cityOrZip.trim() : undefined,
      cityOrZip: cityOrZip ? cityOrZip.trim() : undefined,
      maritalStatus: maritalStatus ? maritalStatus.trim() : undefined,
      education: education ? education.trim() : undefined,
      priorJuryService: priorJuryService ? priorJuryService.trim() : undefined,
      rating: 0,
      status: 'active',
      notes,
      responses,
      createdAt: timestamp + index,
      updatedAt: timestamp + index,
    };
  });

  return { jurors, importedQuestions };
}

export function mapRowsToJurors(matrix: string[][], caseId: string): Juror[] {
  return parseRosterWithQuestions(matrix, caseId).jurors;
}
