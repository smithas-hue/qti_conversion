/*
 * Heuristic parser for loosely-formatted quiz text.
 * Turns pasted plain text into an array of question objects:
 *   { id, type, stem, comment, choices: [{ text, correct, comment }], warning }
 * type is one of: 'multiple_choice_question', 'multiple_answers_question', 'true_false_question'
 *
 * Supports several input styles, auto-detected per question:
 *  1. Simple marker style — correct choice flagged with a leading/trailing "*",
 *     "(correct)", "[correct]", "✓", "✅", or an explicit "Answer: B" line. Choices may
 *     be lettered ("A."), bulleted ("-"), or plain unlabeled lines.
 *  2. "Incorrect Answer Response" style (e.g. exported from Canvas item banks) — every
 *     wrong choice is followed by an "Incorrect Answer Response:" block explaining why
 *     it's wrong; the choice with no such block is the correct one. A trailing
 *     "Explanation:" (optionally bulleted with "•") line supplies general feedback
 *     for the whole question. The Portuguese equivalents ("Resposta para alternativa
 *     incorreta:" / "Explicação:") are recognized the same way.
 * If a question has no correct answer indicated in any style, the first choice is
 * assumed correct and a warning is attached so it can be checked in the preview.
 */

const CHOICE_LETTER_RE = /^[\(\[]?([A-Za-z])[\)\.\]:]\s+(.*)$/;
const CHOICE_BULLET_RE = /^[-*•]\s+(.*)$/;
const BARE_TRUE_FALSE_RE = /^(true|false)$/i;
const ANSWER_LINE_RE = /^(?:answers?|correct answers?)\s*:\s*(.+)$/i;
const ANSWER_RESPONSE_RE =
  /^(?:(incorrect|correct)\s+answer\s+response|(?:resposta|feedback)(?:\s+para\s+(?:a\s+)?(?:alternativa|resposta))?\s+(incorreta|correta))\s*:?\s*(.*)$/i;
const EXPLANATION_RE = /^[•*\-]?\s*(?:explanation|explica[çc][ãa]o)\s*:?\s*(.*)$/i;
const LEADING_NUM_RE = /^(?:q(?:uestion)?\.?\s*)?\d+[\.\):]\s*/i;
const TRAILING_MARK_RE = /\s*(\*|\(correct\)|\[correct\]|✓|✅)\s*$/i;
const LEADING_MARK_RE = /^\s*(\*|\(correct\)|\[correct\]|✓|✅)\s*/i;

let nextId = 1;

function stripCorrectMarker(text) {
  let correct = false;
  let t = text;
  if (TRAILING_MARK_RE.test(t)) {
    correct = true;
    t = t.replace(TRAILING_MARK_RE, '');
  }
  if (LEADING_MARK_RE.test(t)) {
    correct = true;
    t = t.replace(LEADING_MARK_RE, '');
  }
  return { text: t.trim(), correct };
}

function newQuestion() {
  return { stemLines: [], choices: [], comment: null, closed: false };
}

function applyAnswerDirective(question, directive) {
  const tokens = directive.split(/\s*(?:,|\/|\band\b)\s*/i).map((t) => t.trim()).filter(Boolean);
  tokens.forEach((token) => {
    const tokenLower = token.toLowerCase().replace(/[.\s]+$/, '');
    question.choices.forEach((c) => {
      if (
        (c.label && c.label.toLowerCase() === tokenLower) ||
        c.text.trim().toLowerCase() === tokenLower
      ) {
        c.markedCorrect = true;
      }
    });
    if (question.choices.length === 0) {
      question.bareAnswerValue = tokenLower;
    }
  });
}

function finalizeQuestion(q) {
  const stem = q.stemLines.join(' ').trim().replace(LEADING_NUM_RE, '');

  const usingResponseFormat = q.choices.some((c) => c.hasResponseInfo);
  q.choices.forEach((c) => {
    if (usingResponseFormat) {
      c.correct = c.markedCorrect === true ? true : !c.hasResponseInfo;
    } else {
      c.correct = c.markedCorrect === true;
    }
  });

  const normalizedChoiceTexts = q.choices.map((c) => c.text.trim().toLowerCase());
  const isExplicitTrueFalse =
    q.choices.length === 2 &&
    normalizedChoiceTexts.includes('true') &&
    normalizedChoiceTexts.includes('false');
  const isBareTrueFalse =
    q.choices.length === 0 && q.bareAnswerValue && ['true', 'false'].includes(q.bareAnswerValue);

  let type;
  let finalChoices;
  let warning = null;

  if (isExplicitTrueFalse || isBareTrueFalse) {
    type = 'true_false_question';
    let correctVal = isBareTrueFalse
      ? q.bareAnswerValue
      : normalizedChoiceTexts.find((t, i) => q.choices[i].correct) || null;
    if (correctVal === null || correctVal === undefined) {
      correctVal = 'true';
      warning = 'No correct answer was indicated — defaulted to "True". Please verify.';
    }
    finalChoices = [
      { text: 'True', correct: correctVal === 'true', comment: null },
      { text: 'False', correct: correctVal === 'false', comment: null },
    ];
  } else {
    finalChoices = q.choices;
    const correctCount = q.choices.filter((c) => c.correct).length;
    if (q.choices.length === 0) {
      warning = 'No answer choices detected for this question.';
      type = 'multiple_choice_question';
    } else if (correctCount === 0) {
      finalChoices[0].correct = true;
      warning = 'No correct answer was indicated — defaulted to the first choice. Please verify.';
      type = 'multiple_choice_question';
    } else if (correctCount > 1) {
      type = 'multiple_answers_question';
    } else {
      type = 'multiple_choice_question';
    }
  }

  return {
    id: nextId++,
    type,
    stem,
    comment: q.comment || null,
    choices: finalChoices.map((c) => ({ text: c.text, correct: !!c.correct, comment: c.comment || null })),
    warning,
  };
}

function parseQuestions(rawText) {
  nextId = 1;
  const questions = [];
  let currentQuestion = null;
  let collectingResponseFor = null;
  let lastLineWasBlank = false;

  const lines = rawText.replace(/\r\n/g, '\n').split(/\n/);

  const finalizeAndPush = () => {
    if (currentQuestion && (currentQuestion.stemLines.length > 0 || currentQuestion.choices.length > 0)) {
      questions.push(finalizeQuestion(currentQuestion));
    }
  };

  lines.forEach((rawLine) => {
    const line = rawLine.trim();
    if (!line) {
      lastLineWasBlank = true;
      return;
    }

    const wasCollecting = collectingResponseFor;
    collectingResponseFor = null;

    const responseMatch = line.match(ANSWER_RESPONSE_RE);
    if (responseMatch) {
      const lastChoice = currentQuestion && currentQuestion.choices[currentQuestion.choices.length - 1];
      if (lastChoice) {
        const kind = (responseMatch[1] || responseMatch[2] || '').toLowerCase();
        if (kind.startsWith('incorrect') || kind.startsWith('incorreta')) {
          lastChoice.hasResponseInfo = true;
        } else {
          lastChoice.markedCorrect = true;
        }
        const inline = responseMatch[3].trim();
        if (inline) {
          lastChoice.comment = inline;
        } else {
          collectingResponseFor = lastChoice;
        }
      }
      lastLineWasBlank = false;
      return;
    }

    const explanationMatch = line.match(EXPLANATION_RE);
    if (explanationMatch) {
      if (currentQuestion) {
        currentQuestion.comment = explanationMatch[1].trim() || null;
        currentQuestion.closed = true;
      }
      lastLineWasBlank = false;
      return;
    }

    const answerMatch = line.match(ANSWER_LINE_RE);
    if (answerMatch && currentQuestion) {
      applyAnswerDirective(currentQuestion, answerMatch[1]);
      lastLineWasBlank = false;
      return;
    }

    const letterMatch = line.match(CHOICE_LETTER_RE);
    const bulletMatch = !letterMatch ? line.match(CHOICE_BULLET_RE) : null;
    const strippedWhole = !letterMatch && !bulletMatch ? stripCorrectMarker(line) : null;
    const bareTrueFalseMatch = strippedWhole && BARE_TRUE_FALSE_RE.test(strippedWhole.text);

    if (letterMatch || bulletMatch || bareTrueFalseMatch) {
      if (!currentQuestion || currentQuestion.closed) {
        finalizeAndPush();
        currentQuestion = newQuestion();
      }
      let label = null;
      let text;
      let markedCorrect = null;
      if (letterMatch) {
        label = letterMatch[1].toUpperCase();
        const r = stripCorrectMarker(letterMatch[2]);
        text = r.text;
        if (r.correct) markedCorrect = true;
      } else if (bulletMatch) {
        const r = stripCorrectMarker(bulletMatch[1]);
        text = r.text;
        if (r.correct) markedCorrect = true;
      } else {
        text = strippedWhole.text;
        if (strippedWhole.correct) markedCorrect = true;
      }
      currentQuestion.choices.push({ label, text, markedCorrect, hasResponseInfo: false, comment: null });
      lastLineWasBlank = false;
      return;
    }

    // Plain prose line: stem text, comment continuation, or the start of a new question.
    if (!currentQuestion) {
      currentQuestion = newQuestion();
      currentQuestion.stemLines.push(line);
      lastLineWasBlank = false;
      return;
    }

    if (wasCollecting) {
      // Response/explanation comments are a single paragraph in every format seen so far;
      // consume exactly one continuation line so a following unlabeled choice (which has
      // no marker of its own) isn't swallowed into the comment.
      wasCollecting.comment = wasCollecting.comment ? `${wasCollecting.comment} ${line}` : line;
      lastLineWasBlank = false;
      return;
    }

    if (currentQuestion.closed) {
      finalizeAndPush();
      currentQuestion = newQuestion();
      currentQuestion.stemLines.push(line);
      lastLineWasBlank = false;
      return;
    }

    if (currentQuestion.choices.length === 0) {
      if (lastLineWasBlank && currentQuestion.stemLines.length > 0) {
        // Unlabeled choice list: no letter/bullet prefix, just separated from the
        // stem by a blank line (e.g. "Coal" / "Oil" / "Solar (correct)").
        const r = stripCorrectMarker(line);
        currentQuestion.unlabeledMode = true;
        currentQuestion.choices.push({ label: null, text: r.text, markedCorrect: r.correct || null, hasResponseInfo: false, comment: null });
      } else {
        currentQuestion.stemLines.push(line);
      }
      lastLineWasBlank = false;
      return;
    }

    if (currentQuestion.unlabeledMode) {
      if (lastLineWasBlank && /\?\s*$/.test(line)) {
        // A blank line followed by a line ending in "?" reads as the next question.
        finalizeAndPush();
        currentQuestion = newQuestion();
        currentQuestion.stemLines.push(line);
      } else {
        const r = stripCorrectMarker(line);
        currentQuestion.choices.push({ label: null, text: r.text, markedCorrect: r.correct || null, hasResponseInfo: false, comment: null });
      }
      lastLineWasBlank = false;
      return;
    }

    if (lastLineWasBlank) {
      finalizeAndPush();
      currentQuestion = newQuestion();
      currentQuestion.stemLines.push(line);
    } else {
      const lastChoice = currentQuestion.choices[currentQuestion.choices.length - 1];
      lastChoice.text += ` ${line}`;
    }
    lastLineWasBlank = false;
  });

  finalizeAndPush();
  return questions;
}
