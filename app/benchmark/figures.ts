/* The figures on the Benchmark page, every one of them counted, none rounded up.
   Easecan's come from the tests named beside them: run them again after any change to lib/omr/scan.ts or to the camera
   (components/grade/Scanner.tsx) and copy the new counts here. compare.ts draws its papers (photo.ts) on seeds the reader
   was never tuned on (the --from numbers below); use fresh seeds again after tuning on these.
   The other graders' figures are copied from the studies linked beside them (read December 2026). */

export const STUDY = {
  gradescope: 'https://eprints.whiterose.ac.uk/id/eprint/229013/',
  zipgrade: 'https://doi.org/10.51847/8PjaeAguEN',
  apps: 'https://arxiv.org/abs/1711.00972',
  hand: 'https://www.macrothink.org/journal/index.php/ije/article/download/16319/12986',
  zipgradeSpeed: 'https://jalt-publications.org/articles/24969-zipgrade-scan-response-forms-your-phone',
};

/** Ruddle and Naqvi, "An Evaluation of AI-Based Grading of Multiple Choice Assessments" (2026), Table 1, the better of its two
    office scanners (Konica Minolta Bizhub c458, 300 dpi): 53 people each shaded one sheet in pen, one in heavy pencil and one in
    light pencil, 100 questions of five choices with one to five right answers (5,300 answers a sheet type). Correct / error /
    uncertain (left for a person to grade).
    Easecan: npx tsx tests/compare.ts pencil --from 3000 --n 3053, the same sheet, read with a phone camera instead of a scanner,
    frames read the way the app reads them. right: read right and sure; wrong: read wrong with no flag; toCheck: flagged. */
export const GRADESCOPE = {
  answers: 5300, shades: ['Pen', 'Heavy pencil', 'Light pencil'],
  gradescope: { right: [5257, 4937, 3239], wrong: [0, 13, 259], toCheck: [43, 350, 1802] },
  easecan: { right: [5286, 5294, 5161], wrong: [0, 0, 0], toCheck: [14, 6, 139] }, // PENDING: the --from 3000 run
};

/** What the other graders' own published studies found, for the table beside the chart.
    ZipGrade: "Evaluating ZipGrade for automated multiple-choice scoring", J Adv Pharm Educ Res 2025;15(2):95-9, Table 1: 180
    exams of 100 four-choice questions, each graded twice; 175 and 171 papers scored exactly right (80 + 95, then 78 + 93, its
    default sheet, n = 80, and its custom sheet, n = 100).
    Four phone apps: Afifi and Hussain, arXiv 1711.00972 (v9, 2019), section 3: one average per test, nothing per app.
    No test with published numbers was found for GradeCam, Akindi, EvalBee or Remark Office OMR (searched December 2026). */
export const OTHERS: { name: string; test: string; found: string; href?: string }[] = [
  { name: 'ZipGrade', test: '180 exams of 100 questions, each graded twice, 2025', found: '5 papers scored wrong the first time, 9 the second.', href: STUDY.zipgrade },
  { name: 'ZipGrade, MCTest Corrector, MCScanner and Exam Reader', test: 'Four phone apps on neat and messy sheets, 2019', found: '87.7% accurate on neat sheets and 70.2% on messy ones, on average.', href: STUDY.apps },
  { name: 'GradeCam, Akindi, EvalBee and Remark Office OMR', test: 'No published test found', found: 'Nothing to compare yet.' },
];

/** npx tsx tests/compare.ts find --from 0 --n 100: 100 half sheets of 20 to 50 items for each condition, drawn with that
    condition on top of the usual mix (turned up to 14°, tilted, curled up to 3 mm, a shadow on half of them, soft focus,
    noise, JPEG), read the way the app reads them (up to eight frames). found: the sheet was found and read; right: answers
    read right and sure, of the answers on the sheets found. */
export const FIND = {
  sheets: 100,
  rows: [ // PENDING: the find run
    { name: 'Flat and square on', found: 100, right: 100, what: 'A flat sheet, held square, in even light.' },
    { name: 'Turned any way', found: 100, right: 100, what: 'Turned up to 180°, upside down included.' },
    { name: 'Shot at a slant', found: 100, right: 100, what: 'The phone tilted, so one edge is 12 to 25% smaller than the other.' },
    { name: 'Curled', found: 100, right: 100, what: 'The middle of the sheet sagging 4 to 8 mm.' },
    { name: 'Half in shadow', found: 100, right: 100, what: 'A shadow taking 45 to 65% of the light off part of the sheet.' },
    { name: 'Out of focus', found: 100, right: 100, what: 'The whole picture soft: a blur of 1.6 to 2.4 pixels.' },
    { name: 'Dim light', found: 100, right: 100, what: 'Grey paper, grainy and heavily compressed.' },
    { name: 'A corner cut off', found: 100, right: 100, what: 'One corner of the sheet out of the picture, with its marks.' },
  ],
};

/** Seconds to grade one paper, from the paper in view to its score.
    Easecan: npx tsx tests/pace.ts --rate 4 --n 20: the real app in Chrome with a phone's screen, its processor slowed 4x (the
    setting Google's Lighthouse uses for a typical phone) and its reading workers slowed the same, 20 papers of 30 five-choice
    questions on a drawn camera: median 1.34 s to read (the buzz) and 2.52 s to the score on screen, the rest being the paper
    flying into the island. Unslowed on the laptop (a Ryzen 5 5500U): 0.52 and 1.63 s; slowed 2x: 0.79 and 1.94 s.
    By hand and office scanner: Ghazy and Ata, "MCQ Examinations for Large Number of Students: Design and Grading",
    International Journal of Education 2020;12(1), Table 1: 2,500 sheets of 30 five-choice questions; scanning 3 h and reading
    (Remark Office) 1 h, so 5.76 s a sheet; 10% of the sheets (250) checked by hand in 20 h, so 288 s a sheet.
    ZipGrade: Paton, "ZipGrade: Scan Response Forms with your Phone", The Language Teacher 42.6 (2018): 2.3 s a sheet on
    average, from the author's records of over 400 TOEIC Bridge sheets. */
export const SPEED: { name: string; s: number; note: string; me?: boolean }[] = [
  { name: 'Easecan', s: 2.52, me: true, note: 'The app itself, timed in Chrome slowed to a typical phone’s speed: 20 papers of 30 questions. Read in 1.3 s; the rest is the paper flying into the island. 1.6 s on a laptop at full speed.' },
  { name: 'ZipGrade', s: 2.3, note: 'One teacher’s records over 400 answer sheets, 2018.' },
  { name: 'Office scanner', s: 5.76, note: '2,500 sheets of 30 questions, scanned in 3 hours and read by Remark Office in 1 hour, 2020.' },
  { name: 'By hand', s: 288, note: '250 sheets of 30 questions checked by hand in 20 hours, 2020.' },
];

/** npx tsx tests/compare.ts distance --from 3000 --n 3060: 60 quarter sheets of 20 to 60 items at each distance, from a phone
    camera with a 26 mm lens and a 1920 × 1080 picture, read the way the app reads them. found: sheets found, of 60; right: answers
    read right and sure; toCheck: answers flagged for a look (right or not); wrong: read wrong with no flag. At 80 cm the answers
    on the 58 sheets not found count in answers and in nothing else. */
export const DISTANCE = {
  sheets: 60, cm: [20, 30, 40, 50, 60, 70, 80],
  answers: [2335, 2381, 2429, 2476, 2402, 2371, 2376],
  found: [60, 60, 60, 60, 60, 60, 2],
  right: [2330, 2379, 2412, 2437, 2343, 2287, 41],
  toCheck: [5, 2, 17, 39, 59, 84, 1],
  wrong: [0, 0, 0, 0, 0, 0, 0],
};
