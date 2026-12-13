import { SAMPLE_PACK_META } from './rights.js'

// The first-run sample pack. Every sentence, question and explanation here was
// written for MedDrill; no third-party textbook, question bank or figure is
// reproduced. The seed route copies this content into the learner's own library
// so the normal lesson, flashcard and QBank screens work unchanged.
export const SAMPLE_PACK = {
  meta: SAMPLE_PACK_META,
  lesson: {
    title: 'How the Body Sets Blood Pressure',
    description: 'Follow the baroreceptor reflex and the renin–angiotensin–aldosterone system from sensor to blood vessel, then check what you remember.',
    xpReward: 60,
    questions: [
      {
        type: 'mcq',
        question: 'A 24-year-old has a resting blood pressure of 118/76 mmHg. Which factor most directly determines the diastolic component?',
        options: [
          { id: 'a', text: 'Left ventricular stroke volume', is_correct: false },
          { id: 'b', text: 'Total peripheral resistance', is_correct: true },
          { id: 'c', text: 'Arterial oxygen saturation', is_correct: false },
          { id: 'd', text: 'Heart rate variability', is_correct: false },
        ],
        correctAnswer: 'b',
        explanation: 'Diastolic pressure is the pressure left in the arteries during relaxation. It depends mainly on total peripheral resistance and on how much time runoff has; stroke volume is a stronger determinant of systolic pressure.',
      },
      {
        type: 'mcq',
        question: 'Aortic arch baroreceptors are stretched by a rise in blood pressure. Which set of changes follows?',
        options: [
          { id: 'a', text: 'Increased sympathetic outflow and increased heart rate', is_correct: false },
          { id: 'b', text: 'Increased vagal tone and reduced sympathetic outflow', is_correct: true },
          { id: 'c', text: 'Renin release and sodium retention', is_correct: false },
          { id: 'd', text: 'Peripheral vasoconstriction and increased contractility', is_correct: false },
        ],
        correctAnswer: 'b',
        explanation: 'Baroreceptor stretch increases afferent firing to the nucleus tractus solitarius. The reflex raises vagal tone and withdraws sympathetic tone, slowing the heart and lowering vascular resistance.',
      },
      {
        type: 'mcq',
        question: 'A patient taking an ACE inhibitor develops a persistent dry cough. Which enzyme action explains this adverse effect?',
        options: [
          { id: 'a', text: 'Increased renin release', is_correct: false },
          { id: 'b', text: 'Reduced bradykinin breakdown', is_correct: true },
          { id: 'c', text: 'Increased aldosterone synthesis', is_correct: false },
          { id: 'd', text: 'Reduced atrial natriuretic peptide clearance', is_correct: false },
        ],
        correctAnswer: 'b',
        explanation: 'ACE also degrades bradykinin. Inhibiting ACE lets bradykinin accumulate in the airways, which can cause cough. Angiotensin receptor blockers do not inhibit this enzyme and are less likely to cause it.',
      },
      {
        type: 'true_false',
        question: 'Aldosterone increases sodium reabsorption and potassium excretion in the distal nephron.',
        correctAnswer: 'true',
        explanation: 'Aldosterone acts on mineralocorticoid receptors to increase ENaC-mediated sodium reabsorption and promote potassium and hydrogen secretion. Sodium retention expands extracellular volume and raises blood pressure.',
      },
      {
        type: 'cloze',
        question: 'The juxtaglomerular cells release renin when renal perfusion pressure falls. Renin cleaves ______ to angiotensin I.',
        correctAnswer: 'angiotensinogen',
        explanation: 'Renin is an aspartyl protease that converts circulating angiotensinogen, made by the liver, into angiotensin I. ACE then converts angiotensin I to angiotensin II.',
      },
      {
        type: 'mcq',
        question: 'Which stimulus most directly increases renin release from juxtaglomerular cells?',
        options: [
          { id: 'a', text: 'Increased renal perfusion pressure', is_correct: false },
          { id: 'b', text: 'Increased sodium delivery to the macula densa', is_correct: false },
          { id: 'c', text: 'Decreased renal perfusion pressure', is_correct: true },
          { id: 'd', text: 'Increased atrial stretch', is_correct: false },
        ],
        correctAnswer: 'c',
        explanation: 'Juxtaglomerular cells sense reduced stretch in the afferent arteriole when renal perfusion falls. The macula densa separately senses low sodium chloride delivery. Both signals increase renin; atrial stretch does the opposite by promoting natriuretic peptide release.',
      },
      {
        type: 'mcq',
        question: 'Atrial natriuretic peptide (ANP) is released when atrial volume rises. Which combination best describes its effect?',
        options: [
          { id: 'a', text: 'Natriuresis, vasodilation, and reduced renin release', is_correct: true },
          { id: 'b', text: 'Sodium retention, vasoconstriction, and increased renin release', is_correct: false },
          { id: 'c', text: 'Potassium retention, bradycardia, and increased aldosterone', is_correct: false },
          { id: 'd', text: 'Water retention, vasoconstriction, and increased ADH', is_correct: false },
        ],
        correctAnswer: 'a',
        explanation: 'ANP promotes sodium and water excretion, relaxes vascular smooth muscle, and inhibits renin and aldosterone. It is a counterweight to the RAAS when atrial volume is high.',
      },
      {
        type: 'true_false',
        question: 'Chronic hypertension can reset baroreceptors so that they defend a higher pressure.',
        correctAnswer: 'true',
        explanation: 'Baroreceptors adapt to sustained pressure changes. In chronic hypertension the reflex operates around a higher set point, so the baroreflex alone does not return pressure to normal; renal sodium handling and the RAAS help maintain the new level.',
      },
    ],
  },
  flashcards: [
    {
      front: 'Which two variables determine mean arterial pressure?',
      back: 'Cardiac output × total peripheral resistance (MAP ≈ CO × SVR).',
    },
    {
      front: 'Where are the high-pressure baroreceptors located?',
      back: 'The carotid sinus (glossopharyngeal nerve) and the aortic arch (vagus nerve).',
    },
    {
      front: 'What is the baroreceptor reflex response to a sudden rise in blood pressure?',
      back: 'Increased vagal tone and reduced sympathetic outflow, producing bradycardia, vasodilation, and a lower blood pressure.',
    },
    {
      front: 'What three signals increase renin release?',
      back: 'Low renal perfusion pressure, low sodium chloride delivery to the macula densa, and sympathetic β1 stimulation of juxtaglomerular cells.',
    },
    {
      front: 'What are the main actions of angiotensin II at AT1 receptors?',
      back: 'Vasoconstriction and aldosterone-mediated sodium and water retention. It also increases ADH release, thirst, and sympathetic facilitation.',
    },
    {
      front: 'How do ACE inhibitors lower blood pressure?',
      back: 'They reduce angiotensin II and aldosterone production and increase bradykinin, which contributes to vasodilation but can cause cough.',
    },
    {
      front: 'What does aldosterone do in the distal nephron?',
      back: 'Increases sodium reabsorption and promotes potassium and hydrogen excretion, expanding extracellular fluid volume.',
    },
    {
      front: 'What does atrial natriuretic peptide (ANP) do?',
      back: 'Stretch-induced natriuresis and vasodilation; it also inhibits renin and aldosterone release.',
    },
    {
      front: 'Why do thiazide diuretics lower blood pressure over the long term?',
      back: 'Initial natriuresis reduces circulating volume. Chronic use also lowers vascular resistance, which is why the fall in pressure persists after volume normalizes.',
    },
    {
      front: 'Why does chronic hypertension persist after the baroreceptors adapt?',
      back: 'The baroreflex resets to defend a higher set point while renal sodium retention and RAAS activity keep the pressure elevated.',
    },
  ],
  qbank: [
    {
      stem: 'A 58-year-old man with hypertension starts a new medication. Three weeks later he reports a persistent dry cough. Which medication class is most likely responsible?',
      leadIn: 'Choose the best answer.',
      options: [
        { id: 'a', text: 'Thiazide diuretic' },
        { id: 'b', text: 'ACE inhibitor' },
        { id: 'c', text: 'Dihydropyridine calcium channel blocker' },
        { id: 'd', text: 'Angiotensin II receptor blocker' },
      ],
      correct: 'b',
      explanation: 'ACE inhibitors reduce bradykinin breakdown as well as angiotensin II formation. Bradykinin accumulation in the airway is the classic cause of the dry cough. ARBs block the angiotensin receptor but do not inhibit ACE.',
      difficulty: 'easy',
      topic: 'Blood pressure regulation',
      highYield: true,
    },
    {
      stem: 'A 26-year-old woman has a three-day history of vomiting and diarrhea. Her blood pressure is 88/56 mmHg and her pulse is 112/min. Plasma renin and aldosterone are both elevated. Which mechanism best explains the elevated aldosterone?',
      leadIn: 'Choose the best answer.',
      options: [
        { id: 'a', text: 'Primary adrenal aldosterone excess' },
        { id: 'b', text: 'Angiotensin II stimulation of the adrenal cortex' },
        { id: 'c', text: 'Atrial natriuretic peptide stimulation' },
        { id: 'd', text: 'Reduced sympathetic outflow' },
      ],
      correct: 'b',
      explanation: 'Volume depletion lowers renal perfusion and sodium delivery, raising renin. Renin produces angiotensin I, ACE converts it to angiotensin II, and angiotensin II stimulates aldosterone release. The high renin distinguishes this secondary response from primary hyperaldosteronism.',
      difficulty: 'medium',
      topic: 'RAAS',
      highYield: true,
    },
    {
      stem: 'A 45-year-old man has a blood pressure of 168/104 mmHg, a potassium level of 2.9 mmol/L, metabolic alkalosis, and suppressed plasma renin. Which diagnosis best fits?',
      leadIn: 'Choose the best answer.',
      options: [
        { id: 'a', text: 'Renal artery stenosis' },
        { id: 'b', text: 'Primary hyperaldosteronism' },
        { id: 'c', text: 'Pheochromocytoma' },
        { id: 'd', text: 'Addison disease' },
      ],
      correct: 'b',
      explanation: 'Primary hyperaldosteronism causes hypertension, hypokalemia, and metabolic alkalosis. Aldosterone excess suppresses renin, which separates it from renal artery stenosis, where renin is high. Addison disease causes hypotension and hyperkalemia.',
      difficulty: 'medium',
      topic: 'RAAS',
      highYield: true,
    },
    {
      stem: 'Which change would most directly lower blood pressure by reducing preload?',
      leadIn: 'Choose the best answer.',
      options: [
        { id: 'a', text: 'Arteriolar vasoconstriction' },
        { id: 'b', text: 'Increased venous return' },
        { id: 'c', text: 'Reduced circulating volume' },
        { id: 'd', text: 'Increased heart rate' },
      ],
      correct: 'c',
      explanation: 'Preload is the stretch on the ventricle at the end of filling, and it depends on venous return and circulating volume. Reducing volume lowers preload and stroke volume. Arteriolar tone affects afterload more than preload.',
      difficulty: 'easy',
      topic: 'Cardiac output',
      highYield: false,
    },
    {
      stem: 'A patient with decompensated heart failure has an elevated B-type natriuretic peptide (BNP). Which action of natriuretic peptides is most consistent with this finding?',
      leadIn: 'Choose the best answer.',
      options: [
        { id: 'a', text: 'Sodium retention' },
        { id: 'b', text: 'Vasoconstriction' },
        { id: 'c', text: 'Natriuresis and vasodilation' },
        { id: 'd', text: 'Renin stimulation' },
      ],
      correct: 'c',
      explanation: 'Ventricular wall stretch releases BNP, which promotes sodium and water excretion and vasodilation while inhibiting renin and aldosterone. The elevated level reflects a compensatory attempt to unload the failing circulation.',
      difficulty: 'medium',
      topic: 'Natriuretic peptides',
      highYield: false,
    },
    {
      stem: 'Why can an ACE inhibitor reduce glomerular filtration in a patient with bilateral renal artery stenosis?',
      leadIn: 'Choose the best answer.',
      options: [
        { id: 'a', text: 'It increases bradykinin production' },
        { id: 'b', text: 'It removes angiotensin II–mediated efferent arteriolar constriction' },
        { id: 'c', text: 'It blocks aldosterone receptors directly' },
        { id: 'd', text: 'It increases heart rate' },
      ],
      correct: 'b',
      explanation: 'When renal perfusion is critically reduced, glomerular filtration depends on angiotensin II constricting the efferent arteriole to maintain filtration pressure. ACE inhibition removes that support and can cause acute kidney injury, especially with bilateral disease.',
      difficulty: 'hard',
      topic: 'RAAS',
      highYield: true,
    },
    {
      stem: 'Aliskiren lowers blood pressure by which mechanism?',
      leadIn: 'Choose the best answer.',
      options: [
        { id: 'a', text: 'Direct renin inhibition' },
        { id: 'b', text: 'ACE inhibition' },
        { id: 'c', text: 'Aldosterone receptor blockade' },
        { id: 'd', text: 'Beta-1 adrenergic blockade' },
      ],
      correct: 'a',
      explanation: 'Aliskiren is a direct renin inhibitor. It blocks the first and rate-limiting step of the RAAS, reducing angiotensin I, angiotensin II, and aldosterone. It is not an ACE inhibitor or an aldosterone antagonist.',
      difficulty: 'medium',
      topic: 'Antihypertensive drugs',
      highYield: false,
    },
    {
      stem: 'A 70-year-old with long-standing hypertension has a resting blood pressure of 150/90 mmHg but no symptoms. Which statement best explains why the baroreflex does not restore normal pressure?',
      leadIn: 'Choose the best answer.',
      options: [
        { id: 'a', text: 'The baroreceptors have been destroyed' },
        { id: 'b', text: 'The reflex has reset to a higher set point' },
        { id: 'c', text: 'Blood pressure is entirely independent of the nervous system' },
        { id: 'd', text: 'Renin is always suppressed in chronic hypertension' },
      ],
      correct: 'b',
      explanation: 'Baroreceptors adapt to sustained pressure. In chronic hypertension the reflex defends a higher set point, while renal sodium retention and RAAS activity maintain the elevated pressure. This is why treating hypertension is not just a matter of restoring baroreceptor firing.',
      difficulty: 'medium',
      topic: 'Baroreceptor reflex',
      highYield: true,
    },
  ],
}

export const SAMPLE_PACK_COUNTS = Object.freeze({
  lessons: 1,
  questions: SAMPLE_PACK.qbank.length,
  flashcards: SAMPLE_PACK.flashcards.length,
})
