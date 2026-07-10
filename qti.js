/*
 * Builds a Canvas-importable QTI 1.2 zip (imsmanifest.xml + assessment XML)
 * from an array of question objects produced by parser.js.
 */

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function makeIdent(prefix, n) {
  return `${prefix}${Date.now().toString(36)}${n}`;
}

function buildItemXml(question, itemIdent) {
  const responseIdent = 'response1';
  const choiceIdents = question.choices.map((_, i) => `${itemIdent}_c${i}`);

  const responseLabels = question.choices
    .map(
      (choice, i) => `
          <response_label ident="${choiceIdents[i]}">
            <material>
              <mattext texttype="text/plain">${escapeXml(choice.text)}</mattext>
            </material>
          </response_label>`
    )
    .join('');

  const cardinality = question.type === 'multiple_answers_question' ? 'Multiple' : 'Single';

  let scoringCondition;
  if (question.type === 'multiple_answers_question') {
    const conditions = question.choices
      .map((choice, i) => {
        const inner = `<varequal respident="${responseIdent}">${choiceIdents[i]}</varequal>`;
        return choice.correct ? inner : `<not>${inner}</not>`;
      })
      .join('\n              ');
    scoringCondition = `
          <respcondition continue="No">
            <conditionvar>
              <and>
              ${conditions}
              </and>
            </conditionvar>
            <setvar action="Set" varname="SCORE">100</setvar>
          </respcondition>`;
  } else {
    const correctIndex = question.choices.findIndex((c) => c.correct);
    const correctIdent = correctIndex >= 0 ? choiceIdents[correctIndex] : choiceIdents[0];
    scoringCondition = `
          <respcondition continue="No">
            <conditionvar>
              <varequal respident="${responseIdent}">${correctIdent}</varequal>
            </conditionvar>
            <setvar action="Set" varname="SCORE">100</setvar>
          </respcondition>`;
  }

  const feedbackEntries = [];
  question.choices.forEach((choice, i) => {
    if (choice.comment) {
      feedbackEntries.push({ ident: `${choiceIdents[i]}_fb`, text: choice.comment, choiceIdent: choiceIdents[i] });
    }
  });
  const generalFeedback = question.comment ? { ident: `${itemIdent}_general_fb`, text: question.comment } : null;

  const feedbackConditions = feedbackEntries
    .map(
      (fb) => `
          <respcondition continue="Yes">
            <conditionvar>
              <varequal respident="${responseIdent}">${fb.choiceIdent}</varequal>
            </conditionvar>
            <displayfeedback feedbacktype="Response" linkrefid="${fb.ident}"/>
          </respcondition>`
    )
    .join('');
  const generalFeedbackCondition = generalFeedback
    ? `
          <respcondition continue="Yes">
            <conditionvar>
              <other/>
            </conditionvar>
            <displayfeedback feedbacktype="Response" linkrefid="${generalFeedback.ident}"/>
          </respcondition>`
    : '';

  const resprocessing = `
        <resprocessing>
          <outcomes>
            <decvar maxvalue="100" minvalue="0" varname="SCORE" vartype="Decimal"/>
          </outcomes>${feedbackConditions}${generalFeedbackCondition}${scoringCondition}
        </resprocessing>`;

  const allFeedback = generalFeedback ? [...feedbackEntries, generalFeedback] : feedbackEntries;
  const itemFeedbackXml = allFeedback
    .map(
      (fb) => `
      <itemfeedback ident="${fb.ident}">
        <flow_mat>
          <material>
            <mattext texttype="text/plain">${escapeXml(fb.text)}</mattext>
          </material>
        </flow_mat>
      </itemfeedback>`
    )
    .join('');

  return `
      <item ident="${itemIdent}" title="Question">
        <itemmetadata>
          <qtimetadata>
            <qtimetadatafield>
              <fieldlabel>question_type</fieldlabel>
              <fieldentry>${question.type}</fieldentry>
            </qtimetadatafield>
            <qtimetadatafield>
              <fieldlabel>points_possible</fieldlabel>
              <fieldentry>1.0</fieldentry>
            </qtimetadatafield>
          </qtimetadata>
        </itemmetadata>
        <presentation>
          <material>
            <mattext texttype="text/plain">${escapeXml(question.stem)}</mattext>
          </material>
          <response_lid ident="${responseIdent}" rcardinality="${cardinality}">
            <render_choice>${responseLabels}
            </render_choice>
          </response_lid>
        </presentation>${resprocessing}${itemFeedbackXml}
      </item>`;
}

function buildAssessmentXml(questions, quizTitle, assessmentIdent) {
  const items = questions.map((q, i) => buildItemXml(q, `${assessmentIdent}_item${i}`)).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<questestinterop xmlns="http://www.imsglobal.org/xsd/ims_qtiasiv1p2" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.imsglobal.org/xsd/ims_qtiasiv1p2 http://www.imsglobal.org/profile/cc/ccv1p1/ccv1p1_qtiasiv1p2_v1p0.xsd">
  <assessment ident="${assessmentIdent}" title="${escapeXml(quizTitle)}">
    <qtimetadata>
      <qtimetadatafield>
        <fieldlabel>cc_maxattempts</fieldlabel>
        <fieldentry>1</fieldentry>
      </qtimetadatafield>
    </qtimetadata>
    <section ident="root_section">${items}
    </section>
  </assessment>
</questestinterop>
`;
}

function buildManifestXml(assessmentIdent, manifestIdent) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<manifest identifier="${manifestIdent}" xmlns="http://www.imsglobal.org/xsd/imscp_v1p1" xmlns:lom="http://ltsc.ieee.org/xsd/LOM" xmlns:imsmd="http://www.imsglobal.org/xsd/imsmd_v1p2" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.imsglobal.org/xsd/imscp_v1p1 http://www.imsglobal.org/profile/cc/ccv1p1/ccv1p1_imscp_v1p2_v1p0.xsd http://ltsc.ieee.org/xsd/LOM http://www.imsglobal.org/profile/cc/ccv1p1/LOM/ccv1p1_lomresource_v1p0.xsd http://www.imsglobal.org/xsd/imsmd_v1p2 http://www.imsglobal.org/xsd/imsmd_v1p2p2.xsd">
  <metadata>
    <schema>IMS Content</schema>
    <schemaversion>1.1.3</schemaversion>
  </metadata>
  <organizations/>
  <resources>
    <resource identifier="${assessmentIdent}" type="imsqti_xmlv1p2">
      <file href="${assessmentIdent}/${assessmentIdent}.xml"/>
    </resource>
  </resources>
</manifest>
`;
}

async function buildQtiZip(questions, quizTitle) {
  const assessmentIdent = makeIdent('assessment_', Math.floor(Math.random() * 1e6));
  const manifestIdent = makeIdent('manifest_', Math.floor(Math.random() * 1e6));

  const assessmentXml = buildAssessmentXml(questions, quizTitle, assessmentIdent);
  const manifestXml = buildManifestXml(assessmentIdent, manifestIdent);

  const zip = new JSZip();
  zip.file('imsmanifest.xml', manifestXml);
  zip.folder(assessmentIdent).file(`${assessmentIdent}.xml`, assessmentXml);

  return zip.generateAsync({ type: 'blob' });
}
