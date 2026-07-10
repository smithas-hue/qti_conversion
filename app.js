let questions = [];

const rawInput = document.getElementById('raw-input');
const parseBtn = document.getElementById('parse-btn');
const loadExampleBtn = document.getElementById('load-example-btn');
const previewSection = document.getElementById('preview-section');
const previewList = document.getElementById('preview-list');
const downloadBtn = document.getElementById('download-btn');
const bankNameInput = document.getElementById('bank-name');
const statusEl = document.getElementById('status');

const EXAMPLE_TEXT = `What is the capital of France?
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

What year did World War II end?
A. 1943
B. 1945 *
C. 1948
D. 1950`;

function setStatus(msg, isError) {
  statusEl.textContent = msg;
  statusEl.className = isError ? 'status error' : 'status';
}

function renderPreview() {
  previewList.innerHTML = '';

  if (questions.length === 0) {
    previewSection.classList.add('hidden');
    return;
  }
  previewSection.classList.remove('hidden');

  questions.forEach((q, qIdx) => {
    const card = document.createElement('div');
    card.className = 'question-card';

    const header = document.createElement('div');
    header.className = 'question-card-header';

    const numLabel = document.createElement('span');
    numLabel.className = 'question-num';
    numLabel.textContent = `Q${qIdx + 1}`;
    header.appendChild(numLabel);

    const typeSelect = document.createElement('select');
    ['multiple_choice_question', 'multiple_answers_question', 'true_false_question'].forEach((t) => {
      const opt = document.createElement('option');
      opt.value = t;
      opt.textContent = { multiple_choice_question: 'Multiple choice (single answer)', multiple_answers_question: 'Multiple answer', true_false_question: 'True / False' }[t];
      if (t === q.type) opt.selected = true;
      typeSelect.appendChild(opt);
    });
    typeSelect.addEventListener('change', () => {
      q.type = typeSelect.value;
      if (q.type === 'true_false_question' && (q.choices.length !== 2 || q.choices[0].text.toLowerCase() !== 'true')) {
        q.choices = [
          { text: 'True', correct: true, comment: null },
          { text: 'False', correct: false, comment: null },
        ];
      }
      renderPreview();
    });
    header.appendChild(typeSelect);

    const removeBtn = document.createElement('button');
    removeBtn.className = 'icon-btn';
    removeBtn.textContent = 'Remove question';
    removeBtn.addEventListener('click', () => {
      questions.splice(qIdx, 1);
      renderPreview();
    });
    header.appendChild(removeBtn);

    card.appendChild(header);

    if (q.warning) {
      const warn = document.createElement('div');
      warn.className = 'warning';
      warn.textContent = `Warning: ${q.warning}`;
      card.appendChild(warn);
    }

    const stemInput = document.createElement('textarea');
    stemInput.className = 'stem-input';
    stemInput.value = q.stem;
    stemInput.rows = 2;
    stemInput.addEventListener('input', () => {
      q.stem = stemInput.value;
    });
    card.appendChild(stemInput);

    const choicesWrap = document.createElement('div');
    choicesWrap.className = 'choices-wrap';

    q.choices.forEach((choice, cIdx) => {
      const rowWrap = document.createElement('div');
      rowWrap.className = 'choice-row-wrap';

      const row = document.createElement('div');
      row.className = 'choice-row';

      const marker = document.createElement('input');
      marker.type = q.type === 'multiple_answers_question' ? 'checkbox' : 'radio';
      marker.name = `q${qIdx}-correct`;
      marker.checked = choice.correct;
      const isTrueFalse = q.type === 'true_false_question';
      marker.addEventListener('change', () => {
        if (q.type === 'multiple_answers_question') {
          choice.correct = marker.checked;
        } else {
          q.choices.forEach((c) => (c.correct = false));
          choice.correct = true;
          renderPreview();
        }
      });
      row.appendChild(marker);

      const textInput = document.createElement('input');
      textInput.type = 'text';
      textInput.className = 'choice-text';
      textInput.value = choice.text;
      textInput.disabled = isTrueFalse;
      textInput.addEventListener('input', () => {
        choice.text = textInput.value;
      });
      row.appendChild(textInput);

      if (!isTrueFalse) {
        const removeChoiceBtn = document.createElement('button');
        removeChoiceBtn.className = 'icon-btn small';
        removeChoiceBtn.textContent = '✕';
        removeChoiceBtn.title = 'Remove choice';
        removeChoiceBtn.addEventListener('click', () => {
          q.choices.splice(cIdx, 1);
          renderPreview();
        });
        row.appendChild(removeChoiceBtn);
      }

      rowWrap.appendChild(row);

      const commentInput = document.createElement('input');
      commentInput.type = 'text';
      commentInput.className = 'choice-comment';
      commentInput.placeholder = 'Feedback for this answer (optional)';
      commentInput.value = choice.comment || '';
      commentInput.addEventListener('input', () => {
        choice.comment = commentInput.value || null;
      });
      rowWrap.appendChild(commentInput);

      choicesWrap.appendChild(rowWrap);
    });

    card.appendChild(choicesWrap);

    if (q.type !== 'true_false_question') {
      const addChoiceBtn = document.createElement('button');
      addChoiceBtn.className = 'secondary small';
      addChoiceBtn.textContent = '+ Add choice';
      addChoiceBtn.addEventListener('click', () => {
        q.choices.push({ text: '', correct: false, comment: null });
        renderPreview();
      });
      card.appendChild(addChoiceBtn);
    }

    const commentLabel = document.createElement('label');
    commentLabel.className = 'comment-label';
    commentLabel.textContent = 'General feedback / explanation (optional)';
    card.appendChild(commentLabel);

    const commentInput = document.createElement('textarea');
    commentInput.className = 'question-comment';
    commentInput.rows = 2;
    commentInput.value = q.comment || '';
    commentInput.addEventListener('input', () => {
      q.comment = commentInput.value || null;
    });
    card.appendChild(commentInput);

    previewList.appendChild(card);
  });
}

parseBtn.addEventListener('click', () => {
  const text = rawInput.value.trim();
  if (!text) {
    setStatus('Paste some question text first.', true);
    return;
  }
  questions = parseQuestions(text);
  if (questions.length === 0) {
    setStatus('No questions could be parsed from that text.', true);
    return;
  }
  setStatus(`Parsed ${questions.length} question(s). Review below, then download.`, false);
  renderPreview();
});

loadExampleBtn.addEventListener('click', () => {
  rawInput.value = EXAMPLE_TEXT;
});

downloadBtn.addEventListener('click', async () => {
  if (questions.length === 0) {
    setStatus('Nothing to export — parse some questions first.', true);
    return;
  }
  const unresolved = questions.filter((q) => !q.choices.some((c) => c.correct));
  if (unresolved.length > 0) {
    setStatus(`Fix ${unresolved.length} question(s) with no correct answer marked before downloading.`, true);
    return;
  }

  downloadBtn.disabled = true;
  downloadBtn.textContent = 'Building zip...';
  try {
    const bankName = bankNameInput.value.trim() || 'Question Bank';
    const blob = await buildQtiZip(questions, bankName);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${bankName.replace(/[^a-z0-9_\-]+/gi, '_')}_qti.zip`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setStatus('QTI zip downloaded. Import it in Canvas via Settings > Import Course Content > QTI .zip file — it will appear as a Question Bank.', false);
  } catch (err) {
    console.error(err);
    setStatus(`Failed to build zip: ${err.message}`, true);
  } finally {
    downloadBtn.disabled = false;
    downloadBtn.textContent = 'Download QTI Zip';
  }
});
