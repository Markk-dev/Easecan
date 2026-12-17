# Easecan

Grade multiple-choice tests with your phone. Runs entirely in the browser (no server, no account) and installs as an offline app (PWA).

1. **Add the exam** (`/grade/`): drop the Word file (.docx) you already wrote. Numbered questions and their choices are read from it; a highlighted, bold or underlined choice becomes the answer key. No file? Set the number of items and choices by hand.
2. **Answer key**: click a choice, type its letter on a row, or paste a key like `1 B 2 C` or `BCADA`. Ctrl-click accepts a second right answer.
3. **Answer sheet**: print ¼, ½ or a whole long page, A4 or short bond. Each sheet carries corner markers, a student ID grid and big bubbles.
4. **Scan**: open the camera and hold the phone about 50 cm above one sheet. It finds the markers, reads the bubbles, beeps and saves by itself. Photos taken earlier can be added too.
5. **Results**: every score in one list, the items most of the class missed, a class list that puts names to scanned IDs, and CSV export.

A mark that is faint, erased, doubled or cut off is flagged for a quick look instead of guessed.

## Run
```bash
npm install
npm run dev        # http://localhost:3000
npm test           # answer-sheet reader tests
npm run build      # static site in ./out
```

## Landing page motion
The landing page's movement is written for the Anime.js editor (`components/landing/motion.ts`). Run `npm run editor` beside `npm run dev`, open `http://localhost:3000/?editor`, tune, and SAVE.
