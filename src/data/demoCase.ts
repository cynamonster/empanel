import type { Case, Juror, Question, CauseChallenge, PeremptoryStrikeAction } from '../types';

export function getDemoCaseData(variant: 'criminal' | 'civil' = 'criminal'): {
  caseData: Case;
  jurors: Juror[];
  questions: Question[];
  causeChallenges: CauseChallenge[];
  peremptoryStrikes: PeremptoryStrikeAction[];
} {
  if (variant === 'civil') {
    return getCivilDemoCaseData();
  }
  const caseId = `demo-case-${Date.now()}`;
  const now = Date.now();

  const caseData: Case = {
    id: caseId,
    name: 'State of Texas v. Marcus Vance (Demo)',
    caseNumber: '24-CR-0842',
    court: '147th Criminal District Court',
    judge: 'Hon. Clifford Alvarez',
    caseType: 'criminal',
    ourSide: 'defense',
    plaintiffStrikesAllowed: 3, // Prosecution in 6-juror criminal trial
    defenseStrikesAllowed: 3,   // Defense in 6-juror criminal trial
    alternateStrikesAllowed: 1,
    layoutMode: 'grid', // Showcase the venire gallery grid by default
    boxSize: 6,         // Six-person criminal jury
    alternateCount: 1,  // 1 alternate juror
    gridRows: 4,
    gridCols: 8,
    galleryGutters: '1', // Default 1 central aisle
    galleryOrigin: 'bottom-left', // Default bottom-left
    autoFillPanel: true,
    createdAt: now,
    updatedAt: now,
  };

  const questions: Question[] = [
    {
      id: `q-demo-1`,
      caseId,
      text: 'Have you, a close family member, or a close friend ever been accused, arrested, or convicted of a criminal offense?',
      category: 'Criminal Justice Experience',
      order: 1,
      createdAt: now,
    },
    {
      id: `q-demo-2`,
      caseId,
      text: 'Do you believe law enforcement officers are naturally more truthful or credible than civilian witnesses simply because they wear a badge?',
      category: 'Police Credibility & Bias',
      order: 2,
      createdAt: now + 1,
    },
    {
      id: `q-demo-3`,
      caseId,
      text: 'If a defendant exercises their constitutional Fifth Amendment right not to testify, would you hold that against them or suspect guilt?',
      category: 'Constitutional Rights',
      order: 3,
      createdAt: now + 2,
    },
    {
      id: `q-demo-4`,
      caseId,
      text: 'Can you hold the State strictly to its high burden of proof beyond a reasonable doubt, and vote Not Guilty if any reasonable doubt remains?',
      category: 'Burden of Proof',
      order: 4,
      createdAt: now + 3,
    },
  ];

  const rawJurors = [
    { num: '1', name: 'Robert Chen', age: '46', g: 'Male', race: 'Asian', occ: 'Mechanical Systems Engineer', emp: 'Applied Materials', area: 'Central Austin', rating: 2, notes: 'Methodical and data-driven. Firm that State must prove each criminal element without assumption.' },
    { num: '2', name: 'Maria Elena Rodriguez', age: '39', g: 'Female', race: 'Hispanic', occ: 'Bilingual Elementary Teacher', emp: 'Austin ISD', area: 'North County', rating: -2, notes: 'Stated she would wonder what defendant is hiding if he does not take the stand.' },
    { num: '3', name: 'David Miller', age: '54', g: 'Male', race: 'Caucasian', occ: 'Commercial Fleet Dispatcher', emp: 'Penske Logistics', area: 'Northwest County', rating: 1, notes: 'Former Army reserve military police. Respects procedural rights and formal chain-of-custody.' },
    { num: '4', name: 'Brianna Hayes', age: '29', g: 'Female', race: 'African American', occ: 'Community Organizer', emp: 'Austin Justice Coalition', area: 'East Austin', rating: 3, notes: 'Vocal about systemic over-policing and faulty eyewitness identifications.' },
    { num: '5', name: 'Marcus Washington', age: '62', g: 'Male', race: 'African American', occ: 'Retired Postal Carrier', emp: 'USPS', area: 'Northeast County', rating: 1, notes: 'Served 30 years with USPS. Calm, deliberative, strongly respects presumption of innocence.' },
    { num: '6', name: 'Sarah Jenkins', age: '33', g: 'Female', race: 'Caucasian', occ: 'Corporate Compliance Specialist', emp: 'Dell Technologies', area: 'North Austin', rating: 2, notes: 'Understands forensic standard operating procedures and reasonable doubt thresholds.' },
    { num: '7', name: 'James O’Connor', age: '50', g: 'Male', race: 'Caucasian', occ: 'Independent General Contractor', emp: 'O’Connor Builders', area: 'West County', rating: 2, notes: 'Expressed strong skepticism of government overreach and overcharging.' },
    { num: '8', name: 'Patricia Bailey', age: '57', g: 'Female', race: 'Caucasian', occ: 'Emergency Room RN', emp: 'St. David’s Medical', area: 'Central Austin', rating: -3, notes: 'Brother is a detective in the arresting division. Admitted she cannot view officer testimony neutrally.' },
    { num: '9', name: 'Carlos Gomez', age: '42', g: 'Male', race: 'Hispanic', occ: 'Heavy Diesel Mechanic', emp: 'Rush Truck Centers', area: 'Southeast County', rating: 2, notes: 'Wants tangible physical/forensic evidence, not just conflicting witness statements.' },
    { num: '10', name: 'Hannah Scott', age: '25', g: 'Female', race: 'Caucasian', occ: 'Graduate Student (Sociology)', emp: 'UT Austin', area: 'Downtown / Campus', rating: 2, notes: 'Researches criminal justice reforms. Very receptive to defense reasonable doubt arguments.' },
    { num: '11', name: 'Thomas Wright', age: '68', g: 'Male', race: 'Caucasian', occ: 'Retired CFO', emp: 'KPMG', area: 'North County', rating: 0, notes: 'Conservative demeanor, but explicitly confirmed he can hold State to beyond a reasonable doubt.' },
    { num: '12', name: 'Angela Brooks', age: '40', g: 'Female', race: 'African American', occ: 'Human Resources Director', emp: 'Whole Foods Market', area: 'South Austin', rating: 1, notes: 'Balanced and attentive. Takes detailed notes; no preconceived opinions.' },
    { num: '13', name: 'Kevin Patel', age: '32', g: 'Male', race: 'South Asian', occ: 'Senior Risk Analyst', emp: 'Charles Schwab', area: 'Northwest County', rating: 2, notes: 'Probability expert. Said 90% certainty is not enough to convict when a person’s liberty is at stake.' },
    { num: '14', name: 'Linda Evans', age: '51', g: 'Female', race: 'Caucasian', occ: 'Executive Legal Assistant', emp: 'Private Law Firm', area: 'South County', rating: 0, notes: 'Familiar with court procedures and juror admonishments.' },
    { num: '15', name: 'Samuel Ramirez', age: '45', g: 'Male', race: 'Hispanic', occ: 'Licensed Commercial Electrician', emp: 'IBEW Local 520', area: 'Southwest County', rating: 1, notes: 'Brother had previous arrest that was dismissed. Believes innocent people get charged.' },
    { num: '16', name: 'Dr. Rebecca Taylor', age: '37', g: 'Female', race: 'Caucasian', occ: 'Pediatric Dentist', emp: 'Cedar Smiles Practice', area: 'Northwest County', rating: 1, notes: 'Demands scientific rigor from expert witnesses and crime lab analysts.' },
    { num: '17', name: 'Devon Richardson', age: '30', g: 'Male', race: 'African American', occ: 'Software DevOps Engineer', emp: 'Atlassian', area: 'East Austin', rating: 1, notes: 'Quiet and attentive. Nodded during burden of proof explanation.' },
    { num: '18', name: 'Chloe Dubois', age: '44', g: 'Female', race: 'Caucasian', occ: 'Insurance Fraud Investigator', emp: 'State Farm', area: 'North County', rating: -2, notes: 'Investigates fraudulent claims. Naturally suspicious of defense excuses.' },
    { num: '19', name: 'Arthur Pendelton', age: '71', g: 'Male', race: 'Caucasian', occ: 'Retired Rancher', emp: 'Self', area: 'West County', rating: -1, notes: 'Stated he trusts police officers unconditionally unless proven corrupt.' },
    { num: '20', name: 'Jasmine Morales', age: '28', g: 'Female', race: 'Hispanic', occ: 'Social Media Marketing Manager', emp: 'Freelance', area: 'South Austin', rating: 1, notes: 'Values fairness and hearing all context before making judgments.' },
    { num: '21', name: 'Victor Vance', age: '59', g: 'Male', race: 'Caucasian', occ: 'Commercial Freight Broker', emp: 'C.H. Robinson', area: 'Central Austin', rating: 1, notes: 'No relation to defendant. Understands strict evidence requirements.' },
    { num: '22', name: 'Brenda Coleman', age: '64', g: 'Female', race: 'African American', occ: 'Retired Bank Teller', emp: 'Wells Fargo', area: 'East County', rating: 0, notes: 'Friendly and grandmotherly demeanor. Ready to perform civic duty.' },
    { num: '23', name: 'Lucas Meyer', age: '36', g: 'Male', race: 'Caucasian', occ: 'High School Athletic Coach', emp: 'Leander ISD', area: 'Northwest County', rating: 1, notes: 'Values fair rules and holding both teams to the exact same standard.' },
    { num: '24', name: 'Amina Al-Mansoor', age: '41', g: 'Female', race: 'Middle Eastern', occ: 'Biostatistician', emp: 'UT Dell Medical', area: 'Central Austin', rating: 2, notes: 'Skeptical of eyewitness recall; demands objective forensic verification.' },
    { num: '25', name: 'Gregory Stone', age: '53', g: 'Male', race: 'Caucasian', occ: 'Long-Haul Truck Driver', emp: 'Swift Transportation', area: 'South County', rating: 0, notes: 'Has common-sense view of evidence and accountability.' },
    { num: '26', name: 'Rachel Foster', age: '35', g: 'Female', race: 'Caucasian', occ: 'Physical Therapist', emp: 'Austin Physical Therapy', area: 'Southwest County', rating: 0, notes: 'Emphasized need to see all facts before drawing conclusions.' },
    { num: '27', name: 'Kenneth Wu', age: '49', g: 'Male', race: 'Asian', occ: 'Hardware Architect', emp: 'Intel', area: 'North Austin', rating: 1, notes: 'Methodical thinker, values logic and verification.' },
    { num: '28', name: 'Evelyn Vasquez', age: '47', g: 'Female', race: 'Hispanic', occ: 'Office Manager', emp: 'Dental Clinic', area: 'South County', rating: -1, notes: 'Expressed mild reservation about why an innocent person wouldn’t speak.' },
    { num: '29', name: 'Donald Hoffman', age: '60', g: 'Male', race: 'Caucasian', occ: 'Commercial Aviation Pilot', emp: 'American Airlines', area: 'West Austin', rating: 0, notes: 'Rigid adherence to protocols, checklists, and statutory standards.' },
    { num: '30', name: 'Stephanie Kim', age: '27', g: 'Female', race: 'Asian', occ: 'UX Interaction Designer', emp: 'Meta', area: 'Central Austin', rating: 1, notes: 'Agrees presumption of innocence is the cornerstone of justice.' },
    { num: '31', name: 'Gary Peterson', age: '58', g: 'Male', race: 'Caucasian', occ: 'Warehouse Logistics Supervisor', emp: 'Amazon Fulfillment', area: 'Southwest County', rating: 1, notes: 'Believes prosecutors must do their job completely without cutting corners.' },
    { num: '32', name: 'Tanya Simmons', age: '43', g: 'Female', race: 'African American', occ: 'Nurse Practitioner', emp: 'Ascension Seton', area: 'Northeast County', rating: 1, notes: 'Observant and careful, understands that initial impressions can be flawed.' },
  ];

  // Specific question responses for demo:
  // Q1 (Accused/arrested experience): 4, 10, 15, 20, 26, 30
  // Q2 (Police inherently more credible): 2, 8, 11, 14, 18, 19, 29
  // Q3 (Hold silence against defendant): 2, 7, 11, 18, 19, 28
  // Q4 (Hold State strictly to beyond reasonable doubt): 1, 3, 4, 5, 6, 9, 10, 12, 13, 16, 21, 23, 24, 25, 27, 31

  const q1Yes = new Set(['4', '10', '15', '20', '26', '30']);
  const q2Yes = new Set(['2', '8', '11', '14', '18', '19', '29']);
  const q3Yes = new Set(['2', '7', '11', '18', '19', '28']);
  const q4Yes = new Set(['1', '3', '4', '5', '6', '9', '10', '12', '13', '16', '21', '23', '24', '25', '27', '31']);

  // For a 6-juror criminal trial with sequential auto-pull:
  // - Juror 2: Struck by Defense (Round 1)
  // - Juror 4: Struck by State (Round 1)
  // - Juror 8: Cause Challenge Granted
  //
  // Because auto-pull shifted the subsequent jurors:
  // Seat 1: Juror 1
  // Seat 2: Juror 3
  // Seat 3: Juror 5
  // Seat 4: Juror 6
  // Seat 5: Juror 7
  // Seat 6: Juror 9
  // Alternate 1: Juror 10

  const seatedMapping: Record<string, { seatNumber: number; isAlternate: boolean }> = {
    '1': { seatNumber: 1, isAlternate: false },
    '3': { seatNumber: 2, isAlternate: false },
    '5': { seatNumber: 3, isAlternate: false },
    '6': { seatNumber: 4, isAlternate: false },
    '7': { seatNumber: 5, isAlternate: false },
    '9': { seatNumber: 6, isAlternate: false },
    '10': { seatNumber: 1, isAlternate: true },
  };

  const jurors: Juror[] = rawJurors.map((item, idx) => {
    const jResponses: Record<string, { answeredYes: boolean; note?: string }> = {
      'q-demo-1': { answeredYes: q1Yes.has(item.num) },
      'q-demo-2': { answeredYes: q2Yes.has(item.num) },
      'q-demo-3': { answeredYes: q3Yes.has(item.num) },
      'q-demo-4': { answeredYes: q4Yes.has(item.num) },
    };

    let status: Juror['status'] = 'active';
    let seatNumber: number | undefined = undefined;
    let isAlternate = false;
    let statusNotes: string | undefined = undefined;

    if (item.num === '2') {
      status = 'struck_defense';
      statusNotes = 'Peremptory Strike Round 1 (Defense)';
    } else if (item.num === '4') {
      status = 'struck_plaintiff';
      statusNotes = 'Peremptory Strike Round 1 (Prosecution)';
    } else if (item.num === '8') {
      status = 'cause_granted';
      statusNotes = 'Cause Challenge Granted: Implied / Actual Bias';
    } else if (seatedMapping[item.num]) {
      status = seatedMapping[item.num].isAlternate ? 'alternate' : 'seated';
      seatNumber = seatedMapping[item.num].seatNumber;
      isAlternate = seatedMapping[item.num].isAlternate;
    }

    let strikeIntent: Juror['strikeIntent'] = 'none';
    let strikeIntentNote: string | undefined = undefined;

    if (item.num === '18') {
      strikeIntent = 'strike_peremptory';
      strikeIntentNote = 'Fraud investigator; predisposed to believe prosecution claims';
    } else if (item.num === '19') {
      strikeIntent = 'strike_cause';
      strikeIntentNote = 'Confirmed unconditional trust in police officers; actual bias';
    } else if (item.num === '28') {
      strikeIntent = 'strike_peremptory';
      strikeIntentNote = 'Skeptical of defendant exercising 5th Amendment right to remain silent';
    }

    return {
      id: `juror-${caseId}-${item.num}`,
      caseId,
      jurorNumber: item.num,
      fullName: item.name,
      age: item.age,
      gender: item.g,
      raceEthnicity: item.race,
      occupation: item.occ,
      employer: item.emp,
      areaOfCounty: item.area,
      cityState: item.area,
      cityOrZip: item.area,
      rating: item.rating,
      status,
      statusNotes,
      strikeIntent,
      strikeIntentNote,
      notes: item.notes,
      seatNumber,
      isAlternate,
      responses: jResponses,
      createdAt: now + idx,
      updatedAt: now + idx,
    };
  });

  const causeChallenges: CauseChallenge[] = [
    {
      id: `cause-demo-1`,
      caseId,
      jurorId: `juror-${caseId}-8`,
      jurorNumber: '8',
      jurorName: 'Patricia Bailey',
      raisedBy: 'our_side',
      grounds: 'Juror confirmed her brother is an active detective in the arresting unit and stated she cannot evaluate officer testimony without inherent partiality.',
      ruling: 'granted',
      judgeComment: 'Excused for cause under Texas Code of Criminal Procedure Art. 35.16 (bias or prejudice).',
      timestamp: now - 3600000,
    },
  ];

  const peremptoryStrikes: PeremptoryStrikeAction[] = [
    {
      id: `strike-demo-1`,
      caseId,
      jurorId: `juror-${caseId}-2`,
      jurorNumber: '2',
      jurorName: 'Maria Elena Rodriguez',
      side: 'defense',
      round: 1,
      timestamp: now - 1800000,
      notes: 'Defense peremptory strike: juror indicated she expects defendant to testify to prove innocence.',
    },
    {
      id: `strike-demo-2`,
      caseId,
      jurorId: `juror-${caseId}-4`,
      jurorNumber: '4',
      jurorName: 'Brianna Hayes',
      side: 'plaintiff_prosecution',
      round: 1,
      timestamp: now - 1200000,
      notes: 'State peremptory strike: juror expressed vocal skepticism toward police search protocols.',
    },
  ];

  return {
    caseData,
    jurors,
    questions,
    causeChallenges,
    peremptoryStrikes,
  };
}

function getCivilDemoCaseData(): {
  caseData: Case;
  jurors: Juror[];
  questions: Question[];
  causeChallenges: CauseChallenge[];
  peremptoryStrikes: PeremptoryStrikeAction[];
} {
  const caseId = `demo-civil-${Date.now()}`;
  const now = Date.now();

  const caseData: Case = {
    id: caseId,
    name: 'Elena Morales v. Apex Freight & Logistics Corp. (Civil Demo)',
    caseNumber: '24-CV-4190',
    court: '250th Civil District Court',
    judge: 'Hon. Evelyn Sterling',
    caseType: 'civil',
    ourSide: 'plaintiff_prosecution',
    plaintiffStrikesAllowed: 3,
    defenseStrikesAllowed: 3,
    alternateStrikesAllowed: 1,
    layoutMode: 'box',
    boxSize: 12,
    alternateCount: 2,
    gridRows: 4,
    gridCols: 8,
    galleryGutters: '1',
    galleryOrigin: 'bottom-left',
    autoFillPanel: true,
    createdAt: now,
    updatedAt: now,
  };

  const questions: Question[] = [
    {
      id: `q-civ-1-${caseId}`,
      caseId,
      text: 'Do you believe there should be a strict dollar cap on non-economic pain, suffering, or physical impairment damages regardless of the evidence?',
      category: 'Damages & Tort Reform',
      order: 1,
      createdAt: now,
    },
    {
      id: `q-civ-2-${caseId}`,
      caseId,
      text: 'Have you or an immediate family member ever worked in commercial trucking, fleet safety, or casualty insurance claims handling?',
      category: 'Industry & Claims Background',
      order: 2,
      createdAt: now + 1,
    },
    {
      id: `q-civ-3-${caseId}`,
      caseId,
      text: 'Have you or a close family member ever suffered a serious spine or orthopedic injury requiring surgery or long-term rehabilitation?',
      category: 'Medical & Injury Experience',
      order: 3,
      createdAt: now + 2,
    },
    {
      id: `q-civ-4-${caseId}`,
      caseId,
      text: 'Can you apply the civil burden of proof — preponderance of the evidence (more likely true than not, >50%) — rather than criminal beyond a reasonable doubt?',
      category: 'Civil Burden of Proof',
      order: 4,
      createdAt: now + 3,
    },
  ];

  const rawJurors = [
    { num: '1', name: 'Claire Henderson', age: '44', g: 'Female', race: 'Caucasian', occ: 'Occupational Therapist', emp: 'St. David’s Rehab', area: 'Central Austin', rating: 3, notes: 'Treats post-collision spinal injuries daily. Understands chronic pain and lifelong mobility limits.' },
    { num: '2', name: 'gregory Vance', age: '55', g: 'Male', race: 'Caucasian', occ: 'Regional Claims Manager', emp: 'Travelers Insurance', area: 'Northwest County', rating: -3, notes: 'Evaluates commercial auto liability claims. Stated most soft-tissue/spine lawsuits are inflated.' },
    { num: '3', name: 'Mateo Silva', age: '37', g: 'Male', race: 'Hispanic', occ: 'OSHA Safety Inspector', emp: 'State Workplace Safety', area: 'South Austin', rating: 2, notes: 'Strong believer in strict corporate hours-of-service compliance and driver log audits.' },
    { num: '4', name: 'Denise Washington', age: '51', g: 'Female', race: 'African American', occ: 'Public School Principal', emp: 'Austin ISD', area: 'East Austin', rating: 2, notes: 'Empathetic, articulate leader. Confirmed comfortable awarding multi-million damages if proven.' },
    { num: '5', name: 'Richard Sterling', age: '63', g: 'Male', race: 'Caucasian', occ: 'Small Business Owner', emp: 'Sterling HVAC Fleet', area: 'West County', rating: -2, notes: 'Operates 14 service vans; complained vocally about rising commercial fleet insurance premiums.' },
    { num: '6', name: 'Priya Nair', age: '34', g: 'Female', race: 'South Asian', occ: 'Biomedical Product Manager', emp: 'Medtronic', area: 'North Austin', rating: 1, notes: 'Analytical, understands surgical hardware costs and future medical life-care projections.' },
    { num: '7', name: 'Lawrence Boone', age: '59', g: 'Male', race: 'Caucasian', occ: 'VP of Supply Chain', emp: 'Apex Partner Vendor', area: 'Westlake', rating: -3, notes: 'Disclosed ongoing freight brokerage contract with defendant Apex Freight; admitted financial partiality.' },
    { num: '8', name: 'Monica Alvarez', age: '29', g: 'Female', race: 'Hispanic', occ: 'Pediatric ICU Nurse', emp: 'Dell Children’s', area: 'South County', rating: 2, notes: 'Compassion-oriented; father was injured by a fatigued commercial driver in 2018.' },
    { num: '9', name: 'Trevor Jenkins', age: '41', g: 'Male', race: 'Caucasian', occ: 'Civil Structural Engineer', emp: 'AECOM', area: 'Central Austin', rating: 0, notes: 'Wants accident reconstruction physics and ECM black-box braking telemetry before deciding fault.' },
    { num: '10', name: 'Keisha Brooks', age: '46', g: 'Female', race: 'African American', occ: 'Senior Union Steward', emp: 'Communications Workers', area: 'Northeast County', rating: 2, notes: 'Skeptical of companies pressuring drivers to cut safety corners to hit delivery quotas.' },
    { num: '11', name: 'Daniel Kim', age: '32', g: 'Male', race: 'Asian', occ: 'Actuarial Analyst', emp: 'Milliman', area: 'Downtown', rating: -1, notes: 'Comfortable with economic lost-wage tables, hesitant on quantifying intangible pain and suffering.' },
    { num: '12', name: 'Margaret O’Malley', age: '66', g: 'Female', race: 'Caucasian', occ: 'Retired Librarian', emp: 'City of Austin', area: 'Central Austin', rating: 1, notes: 'Attentive note-taker; affirmed >50% preponderance standard without hesitation.' },
    { num: '13', name: 'julian Castro', age: '48', g: 'Male', race: 'Hispanic', occ: 'Commercial Airline Mechanic', emp: 'Southwest Airlines', area: 'Southeast County', rating: 2, notes: 'Strict maintenance-log mindset: if pre-trip brake inspection was skipped, company owns the risk.' },
    { num: '14', name: 'Victoria Chen', age: '39', g: 'Female', race: 'Asian', occ: 'Corporate Controller', emp: 'Oracle', area: 'Northwest County', rating: -1, notes: 'Leans conservative on noneconomic multipliers; prefers itemized medical bills.' },
    { num: '15', name: 'harold Jennings', age: '70', g: 'Male', race: 'Caucasian', occ: 'Retired Long-Haul Driver', emp: 'Teamsters / ABF', area: 'South County', rating: 1, notes: '40 years CDL accident-free. Dislikes reckless carriers that falsify electronic logging devices.' },
    { num: '16', name: 'Samantha Price', age: '31', g: 'Female', race: 'Caucasian', occ: 'UX Researcher', emp: 'Indeed', area: 'East Austin', rating: 1, notes: 'Open-minded, thoughtful questions on human fatigue and reaction times.' },
    { num: '17', name: 'Derrick Coleman', age: '43', g: 'Male', race: 'African American', occ: 'IT Infrastructure Lead', emp: 'UT System', area: 'North County', rating: 1, notes: 'Methodical, zero issue with civil burden of proof.' },
    { num: '18', name: 'brett Holloway', age: '52', g: 'Male', race: 'Caucasian', occ: 'Risk Management Consultant', emp: 'Gallagher', area: 'West County', rating: -2, notes: 'Advises corporate clients on tort exposure; strongly favors damage caps.' },
    { num: '19', name: 'Elena Petrova', age: '36', g: 'Female', race: 'Caucasian', occ: 'Pharmacist', emp: 'H-E-B Health', area: 'Central Austin', rating: 1, notes: 'Familiar with long-term neuropathic pain management regimens.' },
    { num: '20', name: 'Carlos Mendoza', age: '27', g: 'Male', race: 'Hispanic', occ: 'Architectural Designer', emp: 'Gensler', area: 'South Austin', rating: 1, notes: 'Fair, engaged, nodded during discussion of full accountability.' },
    { num: '21', name: 'Sandra Mitchell', age: '58', g: 'Female', race: 'Caucasian', occ: 'Medical Billing Auditor', emp: 'Ascension', area: 'North County', rating: 0, notes: 'Scrutinizes hospital chargemaster rates vs. negotiated insurance rates.' },
    { num: '22', name: 'marcus Bell', age: '49', g: 'Male', race: 'African American', occ: 'Fire Battalion Chief', emp: 'Austin Fire Dept', area: 'East County', rating: 2, notes: 'Has responded to dozens of 18-wheeler highway underride crashes; values highway safety.' },
    { num: '23', name: 'Hannah Abbott', age: '26', g: 'Female', race: 'Caucasian', occ: 'Nonprofit Grant Writer', emp: 'United Way', area: 'Central Austin', rating: 2, notes: 'Compassionate toward permanent quality-of-life losses.' },
    { num: '24', name: 'wei Zhang', age: '45', g: 'Male', race: 'Asian', occ: 'Semiconductor Process Lead', emp: 'Samsung', area: 'Northeast County', rating: 0, notes: 'Data-driven; wants clear causal link from medical experts.' },
  ];

  const q1Id = questions[0].id;
  const q2Id = questions[1].id;
  const q3Id = questions[2].id;
  const q4Id = questions[3].id;

  const q1Yes = new Set(['2', '5', '11', '14', '18']);
  const q2Yes = new Set(['2', '5', '7', '15', '18']);
  const q3Yes = new Set(['1', '6', '8', '13', '19', '22']);
  const q4Yes = new Set(['1', '3', '4', '6', '8', '9', '10', '12', '13', '15', '16', '17', '19', '20', '22', '23', '24']);

  // 12-juror box + 2 alternates after:
  // - #2 Struck by Plaintiff (Round 1)
  // - #4 Struck by Defense (Round 1)
  // - #7 Excused for Cause (Financial connection to Defendant)
  // Seated 1..12: 1, 3, 5, 6, 8, 9, 10, 11, 12, 13, 14, 15 | Alternates 1..2: 16, 17
  const seatedOrder = ['1', '3', '5', '6', '8', '9', '10', '11', '12', '13', '14', '15'];
  const altOrder = ['16', '17'];

  const jurors: Juror[] = rawJurors.map((item, idx) => {
    const cleanName = item.name.replace(/^\w/, c => c.toUpperCase());
    let status: Juror['status'] = 'active';
    let seatNumber: number | undefined;
    let isAlternate = false;
    let statusNotes: string | undefined;

    if (item.num === '2') {
      status = 'struck_plaintiff';
      statusNotes = 'Peremptory Strike Round 1 (Plaintiff)';
    } else if (item.num === '4') {
      status = 'struck_defense';
      statusNotes = 'Peremptory Strike Round 1 (Defense)';
    } else if (item.num === '7') {
      status = 'cause_granted';
      statusNotes = 'Cause Challenge (Our Side): Ongoing vendor contract with Defendant (GRANTED)';
    } else if (seatedOrder.includes(item.num)) {
      status = 'seated';
      seatNumber = seatedOrder.indexOf(item.num) + 1;
    } else if (altOrder.includes(item.num)) {
      status = 'alternate';
      seatNumber = altOrder.indexOf(item.num) + 1;
      isAlternate = true;
    }

    let strikeIntent: Juror['strikeIntent'] = 'none';
    let strikeIntentNote: string | undefined;
    if (item.num === '5') {
      strikeIntent = 'strike_peremptory';
      strikeIntentNote = 'Fleet owner vocal about commercial auto insurance costs; strong defense lean on Seat 3';
    } else if (item.num === '18') {
      strikeIntent = 'strike_cause';
      strikeIntentNote = 'Stated categorical support for hard caps regardless of judge’s instructions';
    }

    return {
      id: `juror-${caseId}-${item.num}`,
      caseId,
      jurorNumber: item.num,
      fullName: cleanName,
      age: item.age,
      gender: item.g,
      raceEthnicity: item.race,
      occupation: item.occ,
      employer: item.emp,
      areaOfCounty: item.area,
      cityState: item.area,
      cityOrZip: item.area,
      rating: item.rating,
      status,
      statusNotes,
      strikeIntent,
      strikeIntentNote,
      notes: item.notes,
      seatNumber,
      isAlternate,
      responses: {
        [q1Id]: { answeredYes: q1Yes.has(item.num) },
        [q2Id]: { answeredYes: q2Yes.has(item.num) },
        [q3Id]: { answeredYes: q3Yes.has(item.num) },
        [q4Id]: { answeredYes: q4Yes.has(item.num) },
      },
      createdAt: now + idx,
      updatedAt: now + idx,
    };
  });

  const causeChallenges: CauseChallenge[] = [
    {
      id: `cause-civ-1-${caseId}`,
      caseId,
      jurorId: `juror-${caseId}-7`,
      jurorNumber: '7',
      jurorName: 'Lawrence Boone',
      raisedBy: 'our_side',
      grounds: 'Disclosed active commercial freight contract with defendant Apex Freight & Logistics Corp. and admitted inability to sit impartially.',
      ruling: 'granted',
      judgeComment: 'Excused for direct pecuniary interest and actual bias.',
      timestamp: now - 3600000,
    },
  ];

  const peremptoryStrikes: PeremptoryStrikeAction[] = [
    {
      id: `strike-civ-1-${caseId}`,
      caseId,
      jurorId: `juror-${caseId}-2`,
      jurorNumber: '2',
      jurorName: 'Gregory Vance',
      side: 'plaintiff_prosecution',
      round: 1,
      timestamp: now - 1800000,
      notes: 'Plaintiff Round 1: Commercial auto casualty claims manager predisposed against spinal injury claims.',
    },
    {
      id: `strike-civ-2-${caseId}`,
      caseId,
      jurorId: `juror-${caseId}-4`,
      jurorNumber: '4',
      jurorName: 'Denise Washington',
      side: 'defense',
      round: 1,
      timestamp: now - 1200000,
      notes: 'Defense Round 1: Strong foreperson profile receptive to full non-economic damages.',
    },
  ];

  return {
    caseData,
    jurors,
    questions,
    causeChallenges,
    peremptoryStrikes,
  };
}
