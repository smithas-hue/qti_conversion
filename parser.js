/*
 * Heuristic parser for loosely-formatted quiz text.
 * Turns pasted plain text into an array of question objects:
 *   { id, type, stem, choices: [{ text, correct }], warning }
 * type is one of: 'multiple_choice_question', 'multiple_answers_question', 'true_false_question'
 */

const CHOICE_LETTER_RE = /^[\(\[]?([A-Za-z])[\)\.\]:]\s+(.*)$/;
const CHOICE_BULLET_RE = /^[-*•]\s+(.*)$/;
const BARE_TRUE_FALSE_RE = /^(true|false)$/i;
const ANSWER_LINE_RE = /^(?:answers?|correct answers?)\s*:\s*(.+)$/i;
const LEADING_NUM_RE = /^(?:q(?:uestion)?\.?\s*)?\d+[\.\):]\s*/i;
const TRAILING_MARK_RE = /\s*(\*|\(correct\)|\[correct\]|✓)\s*$/i;
const LEADING_MARK_RE = /^\s*(\*|✓)\s*/;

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

function parseBlock(block) {
  const rawLines = block.split(/\n/).map((l) => l.trim()).filter((l) => l.length > 0);
  if (rawLines.length === 0) return null;

  const stemLines = [];
  const choices = [];
  const answerDirectives = [];
  let seenChoice = false;

  rawLines.forEach((line, idx) => {
    const answerMatch = idx > 0 ? line.match(ANSWER_LINE_RE) : null;
    if (answerMatch) {
      answerDirectives.push(answerMatch[1].trim());
      return;
    }

    if (idx === 0) {
      stemLines.push(line);
      return;
    }

    const letterMatch = line.match(CHOICE_LETTER_RE);
    const bulletMatch = !letterMatch ? line.match(CHOICE_BULLET_RE) : null;
    const strippedWhole = !letterMatch && !bulletMatch ? stripCorrectMarker(line) : null;
    const bareTrueFalseMatch = strippedWhole && BARE_TRUE_FALSE_RE.test(strippedWhole.text);

    if (letterMatch) {
      seenChoice = true;
      const label = letterMatch[1].toUpperCase();
      const { text, correct } = stripCorrectMarker(letterMatch[2]);
      choices.push({ label, text, correct });
    } else if (bulletMatch) {
      seenChoice = true;
      const { text, correct } = stripCorrectMarker(bulletMatch[1]);
      choices.push({ label: null, text, correct });
    } else if (bareTrueFalseMatch) {
      seenChoice = true;
      choices.push({ label: null, text: strippedWhole.text, correct: strippedWhole.correct });
    } else if (!seenChoice) {
      stemLines.push(line);
    } else if (choices.length > 0) {
      const { text, correct } = stripCorrectMarker(line);
      choices[choices.length - 1].text += ' ' + text;
      if (correct) choices[choices.length - 1].correct = true;
    }
  });

  const stem = stemLines.join(' ').trim().replace(LEADING_NUM_RE, '');

  // Apply answer directives (e.g. "Answer: B" or "Answer: B, D")
  answerDirectives.forEach((directive) => {
    const tokens = directive.split(/\s*(?:,|\/|\band\b)\s*/i).map((t) => t.trim()).filter(Boolean);
    tokens.forEach((token) => {
      const tokenLower = token.toLowerCase().replace(/[.\s]+$/, '');
      let matched = false;
      choices.forEach((c) => {
        if (c.label && c.label.toLowerCase() === tokenLower) {
          c.correct = true;
          matched = true;
        } else if (c.text.trim().toLowerCase() === tokenLower) {
          c.correct = true;
          matched = true;
        }
      });
      if (!matched && choices.length === 0) {
        // No choices parsed at all; likely a true/false question stated only via "Answer: True"
        answerDirectives._bareValue = tokenLower;
      }
    });
  });

  // Detect True/False questions
  const normalizedChoiceTexts = choices.map((c) => c.text.trim().toLowerCase());
  const isExplicitTrueFalse =
    choices.length === 2 &&
    normalizedChoiceTexts.includes('true') &&
    normalizedChoiceTexts.includes('false');
  const isBareTrueFalse =
    choices.length === 0 && answerDirectives._bareValue && ['true', 'false'].includes(answerDirectives._bareValue);

  let type;
  let finalChoices;
  let warning = null;

  if (isExplicitTrueFalse || isBareTrueFalse) {
    type = 'true_false_question';
    const correctVal = isBareTrueFalse
      ? answerDirectives._bareValue
      : normalizedChoiceTexts.find((t, i) => choices[i].correct) || null;
    finalChoices = [
      { label: 'A', text: 'True', correct: correctVal === 'true' },
      { label: 'B', text: 'False', correct: correctVal === 'false' },
    ];
    if (correctVal === null || correctVal === undefined) {
      warning = 'No correct answer detected for this True/False question.';
    }
  } else {
    finalChoices = choices;
    const correctCount = choices.filter((c) => c.correct).length;
    if (choices.length === 0) {
      warning = 'No answer choices detected for this question.';
      type = 'multiple_choice_question';
    } else if (correctCount === 0) {
      warning = 'No correct answer detected among the choices.';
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
    choices: finalChoices.map((c) => ({ text: c.text, correct: !!c.correct })),
    warning,
  };
}

function parseQuestions(rawText) {
  nextId = 1;
  const blocks = rawText
    .replace(/\r\n/g, '\n')
    .split(/\n\s*\n+/)
    .map((b) => b.trim())
    .filter(Boolean);
  return blocks.map(parseBlock).filter(Boolean);
}
