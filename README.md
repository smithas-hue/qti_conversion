# Text to QTI Converter

A single-page, client-side tool for turning plain-text quiz questions into a QTI 1.2 zip file that Canvas imports as a Question Bank.

Everything runs in the browser — no server, no data leaves your machine.

## Usage

1. Open `index.html` (or the GitHub Pages URL for this repo) in a browser.
2. Paste your questions into the text box, or click **Load example** to see the expected format.
3. Click **Parse Questions**.
4. Review the parsed questions. Fix the question type, correct answer(s), or wording directly in the preview — the parser is heuristic and won't always guess correctly.
5. Click **Download QTI Zip**.
6. In Canvas: **Settings → Import Course Content → Content Type: QTI .zip file** → upload the downloaded zip. It imports as a Question Bank, not a quiz.

## Input format

Separate each question with a blank line.

```
What is the capital of France?
A. London
B. Paris *
C. Berlin
D. Madrid

Which of these are prime numbers?
A. 2 *
B. 4
C. 5 *
D. 9

The earth revolves around the sun.
True *
False
```

- Mark the correct choice with a trailing `*`, `(correct)`, `[correct]`, or `✓`.
- Marking more than one choice correct turns the question into a "multiple answer" question.
- A question is detected as True/False when its two choices are literally `True` and `False`.
- Instead of inline markers, you can add an explicit answer line, e.g. `Answer: B` or `Answer: B, D`.

## Supported question types

- Multiple choice (single correct answer)
- Multiple answer (several correct answers, all-or-nothing grading — matches Canvas's own scoring)
- True / False

## Hosting on GitHub Pages

Settings → Pages → Deploy from branch → select this branch and `/ (root)`. The page will be available at `https://<username>.github.io/qti_conversion/`.

## Files

- `index.html` — page markup
- `style.css` — styling
- `parser.js` — heuristic text-to-question parser
- `qti.js` — QTI 1.2 XML + zip generation
- `app.js` — UI wiring
- `vendor/jszip.min.js` — [JSZip](https://stuk.github.io/jszip/) library, vendored locally
