/* The figures on the Accuracy page. Easecan's come from tests/compare.ts (run it again after any change to
   lib/omr/scan.ts, and copy the new ones here). They are from papers the reader was never tuned on (the numbers in each command):
   use fresh numbers again after tuning it on these. The others are copied from the studies linked beside them. */
export const STUDY = { zipgrade: 'https://doi.org/10.51847/8PjaeAguEN', gradescope: 'https://eprints.whiterose.ac.uk/id/eprint/229013/' };

/** npx tsx tests/compare.ts repeat --from 1000 --n 1180. ZipGrade and marking by hand are in page.tsx: the study's two sheet designs (80 and
    100 papers) put together, 175 and 171 of 180 papers, and 134 and 158 of 180 by hand. */
export const REPEAT = {
  title: 'Scan the same papers twice',
  copy: [
    'A grader you can rely on gives the same paper the same score every time. Easecan misread one answer on 2 of the 180 papers in the first scan and on 1 paper in the second, and flagged each for the teacher.',
    'People marking by hand got about three papers in four fully right the first time.',
  ],
  easecan: [98.9, 99.4],
};

/** npx tsx tests/compare.ts pencil --from 1000 --n 1053. Gradescope: 5257, 4937 and 3239 of 5300 answers (its Bizhub c458 scanner). */
export const PENCIL = {
  title: 'Light pencil still counts',
  copy: [
    'Some students barely press. On lightly shaded papers Gradescope read 61% of the answers by itself. The rest it passed to a person or got wrong. Easecan read 97%.',
    'None of Easecan’s 15,900 readings here was wrong without being flagged.',
  ],
  easecan: [99.7, 99.9, 97.4],
};

/** npx tsx tests/compare.ts distance --from 2000 --n 2060 (1000 to 1059 set the far limit) */
export const DISTANCE = {
  title: 'It reads the same from 20 to 70 cm',
  copy: [
    'Hold the phone wherever it is comfortable. Up to 70 cm away, Easecan read all but 3 of 14,443 answers.',
    'A real hand shakes, so past about 45 cm the camera asks you to come closer. A photo you add from farther than about 75 cm is turned down, and Easecan asks for a closer one.',
  ],
  cm: [20, 30, 40, 50, 60, 70],
  easecan: [100, 100, 100, 100, 100, 99.9],
};

export const OTHERS: { name: string; test: string; result: string; href?: string; from?: string; mine?: boolean }[] = [
  { name: 'ZipGrade', test: '180 real exams of 100 questions, each scanned twice with a phone', result: '97.2% of papers had every answer right on the first scan and 95% on the second.', href: STUDY.zipgrade, from: 'Study, 2025' },
  { name: 'Gradescope', test: '159 real papers shaded by 53 people, on an office scanner', result: '99.2% of answers read by itself in pen, 93.2% in dark pencil and 61.1% in light pencil.', href: STUDY.gradescope, from: 'Study, 2026' },
  { name: 'ZipGrade, MCTest Corrector, MCScanner and Exam Reader', test: 'Two tests with phone cameras, the first with 20 sheets', result: 'The four averaged 87.7% when the sheets were filled in as instructed, and 70.2% with crossed-out answers and other marks.', href: 'https://arxiv.org/abs/1711.00972', from: 'Study, 2019' },
  { name: 'OMRChecker', test: 'Its makers’ own estimate, with no test described', result: 'About 90% on phone photos and nearly 100% on good scans.', href: 'https://github.com/Udayraj123/OMRChecker', from: 'Project page' },
  { name: 'EvalBee, GradeCam and Remark Office OMR', test: 'We searched in December 2026', result: 'We found no published accuracy figure.' },
];
