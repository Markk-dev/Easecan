/* The figures on the Accuracy page, every one of them counted, none rounded up.
   Easecan's come from tests/compare.ts and tests/samples.ts: run them again after any change to lib/omr/scan.ts and copy the new
   counts here. compare.ts draws its papers (photo.ts) on seeds the reader was never tuned on (the --from numbers below); use fresh
   seeds again after tuning on these. samples.ts reads the real phone photos in Sample/.
   The other apps' counts are copied from the tables of the studies linked beside them (checked against the papers in December 2026). */

export const STUDY = {
  zipgrade: 'https://doi.org/10.51847/8PjaeAguEN',
  gradescope: 'https://eprints.whiterose.ac.uk/id/eprint/229013/',
  apps: 'https://arxiv.org/abs/1711.00972',
};

/** "Evaluating ZipGrade for automated multiple-choice scoring", J Adv Pharm Educ Res 2025;15(2):95-9, Table 1: 180 exams of 100
    four-choice questions, each graded twice. A paper counts when its score matched the reference exactly: 80 + 95 the first time,
    78 + 93 the second (its default sheet, n = 80, and its custom sheet, n = 100, put together).
    Easecan: npx tsx tests/compare.ts repeat --from 1000 --n 1180 (180 papers, each scanned twice). "exact" papers had every answer
    read right; "silent" answers were wrong with no flag; "toCheck" answers were flagged for the teacher. */
export const ZIPGRADE = {
  papers: 180, questions: 100,
  zipgrade: { right: [175, 171] },
  easecan: { right: [178, 179], silent: [0, 0], toCheck: [257, 257], answers: 18000 },
};

/** Ruddle and Naqvi, "An Evaluation of AI-Based Grading of Multiple Choice Assessments" (2026), Table 1, the better of its two
    office scanners (Konica Minolta Bizhub c458, 300 dpi): 53 people each shaded one sheet in pen, one in heavy pencil and one in
    light pencil, 100 questions of five choices with one to five right answers (5,300 answers a sheet type). Correct / error /
    uncertain (left for a person to grade).
    Easecan: npx tsx tests/compare.ts pencil --from 1000 --n 1053, the same sheet, read with a phone camera instead of a scanner. */
export const GRADESCOPE = {
  answers: 5300, shades: ['Pen', 'Heavy pencil', 'Light pencil'],
  gradescope: { right: [5257, 4937, 3239], wrong: [0, 13, 259], toCheck: [43, 350, 1802] },
  easecan: { right: [5286, 5294, 5161], wrong: [0, 0, 0], toCheck: [14, 6, 139] },
};

/** npx tsx tests/samples.ts: four real phone photos of real answer sheets (Sample/), each read at its own size and again shrunk to
    what a phone gives from farther away (down to 480 px on the long side), softened with noise and JPEG, and turned 12°. answers is
    the shaded or blank rows on the sheet (crosses and slashes, which have no one right reading, are left out); reads is how many of
    those pictures the sheet was found in. Pictures where it was not found (under about 2 px per mm) give no score at all: the app
    asks you to come closer. */
export const PHOTOS: { name: string; paper: string; answers: number; reads: number; tried: number; wrong: number }[] = [
  { name: 'Close up', paper: 'A4, 65 items', answers: 62, reads: 18, tried: 21, wrong: 0 },
  { name: 'Held far', paper: 'A4, 65 items', answers: 62, reads: 15, tried: 21, wrong: 0 },
  { name: 'Half sheet', paper: 'Long, 65 items', answers: 51, reads: 21, tried: 21, wrong: 0 },
  { name: 'Quarter sheet', paper: 'A6, 65 items', answers: 65, reads: 15, tried: 15, wrong: 0 },
];

/** Afifi and Hussain, arXiv 1711.00972 (v9, 2019), section 3: ZipGrade, MCTest Corrector, MCScanner and Exam Reader on phone
    cameras, 20 sheets in the first test. One average per test, nothing per app. No test with published numbers was found for EvalBee,
    GradeCam, Akindi or Remark Office OMR (searched December 2026). */
export const APPS = { neat: 87.7, messy: 70.2 };

/** npx tsx tests/stress.ts --n 300: drawn sheets of every paper size, 20 to 100 items, turned up to 14°, tilted, curled up to
    3 mm, half of them with a shadow across, one in twelve with a corner (three corner marks) out of the shot. */
export const FOUND = { sheets: 300, found: 300 };

/** npx tsx tests/speed.ts, the median over the four real photos in Sample/, on a laptop processor with nothing else running
    (a phone takes longer): find, one look for the sheet in the 720 px preview; read, the whole sheet from the 1920 px frame.
    looks: how often the camera looks, at most (Scanner.tsx, TRACK_EVERY = 60 ms). */
export const SPEED = { find: 17, read: 309, looks: 15 };

/** npx tsx tests/compare.ts distance --from 2000 --n 2060: 60 quarter sheets of 20 to 60 items at each distance, from a phone
    camera with a 26 mm lens and a 1920 × 1080 picture. read: answers read right, of all the answers at that distance (none read
    wrong at any distance). At 80 cm the sheet was found in only 5 of the 60 pictures: the camera asks you to come closer there. */
export const DISTANCE = { sheets: 60, cm: [20, 30, 40, 50, 60, 70, 80], read: [100, 100, 100, 100, 100, 99.9, 6] };
