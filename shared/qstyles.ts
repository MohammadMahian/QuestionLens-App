// Every kind of question asked in Bangladesh's schools, madrasas and board exams. Each kind is written
// in one of the six base shapes (QType) the editor, bank, paper and Word export already know, plus a
// rule that tells the AI exactly how that kind looks.
import type { QType } from './types.ts'

export type QStyleGroup = 'common' | 'bangla' | 'english1' | 'english2' | 'science'
export interface QStyle { id: string; bn: string; en: string; group: QStyleGroup; base: QType; marks: number; rule: string }

const s = (id: string, bn: string, en: string, group: QStyleGroup, base: QType, marks: number, rule: string): QStyle => ({ id, bn, en, group, base, marks, rule })

export const Q_STYLES: QStyle[] = [
  // for every subject
  s('mcq', 'বহুনির্বাচনি (সাধারণ)', 'MCQ (single answer)', 'common', 'mcq', 1, 'সাধারণ বহুনির্বাচনি: একটি প্রশ্ন, ৪টি অপশন, একটি সঠিক উত্তর।'),
  s('mcq_multi', 'বহুপদী সমাপ্তিসূচক বহুনির্বাচনি', 'MCQ (multiple completion)', 'common', 'mcq', 1, 'বহুপদী সমাপ্তিসূচক: stem এ মূল কথা, তারপর আলাদা লাইনে i. ii. iii. তিনটি বক্তব্য, শেষ লাইনে "নিচের কোনটি সঠিক?"; options ঠিক এই ৪টি: "i ও ii", "i ও iii", "ii ও iii", "i, ii ও iii"।'),
  s('mcq_common', 'অভিন্ন তথ্যভিত্তিক বহুনির্বাচনি', 'MCQ (common passage)', 'common', 'mcq', 1, 'অভিন্ন তথ্যভিত্তিক: একটি ছোট অনুচ্ছেদ/তথ্য/চিত্রের বর্ণনা দিয়ে তার ওপর ২–৩টি বহুনির্বাচনি। প্রথম প্রশ্নের stem এ "নিচের অনুচ্ছেদটি পড়ে প্রশ্নের উত্তর দাও:" এবং পুরো অনুচ্ছেদ, তারপর প্রশ্ন; পরের প্রশ্নগুলোর stem শুরু হবে "উপরের অনুচ্ছেদ অনুসারে" দিয়ে।'),
  s('cq', 'সৃজনশীল প্রশ্ন', 'Creative question (CQ)', 'common', 'cq', 10, 'সৃজনশীল: stem এ উদ্দীপক, parts এ ক (জ্ঞানমূলক, ১), খ (অনুধাবনমূলক, ২), গ (প্রয়োগমূলক, ৩), ঘ (উচ্চতর দক্ষতা, ৪)।'),
  s('knowledge', 'জ্ঞানমূলক প্রশ্ন', 'Knowledge question', 'common', 'short', 1, 'জ্ঞানমূলক: সংজ্ঞা, নাম, তথ্য জানতে চাওয়া এক লাইনের প্রশ্ন; answer এক বাক্যে।'),
  s('understanding', 'অনুধাবনমূলক প্রশ্ন', 'Understanding question', 'common', 'short', 2, 'অনুধাবনমূলক: "ব্যাখ্যা কর", "কেন", "বুঝিয়ে লেখ" ধরনের প্রশ্ন; answer ২–৪ বাক্যে।'),
  s('short', 'সংক্ষিপ্ত প্রশ্ন', 'Short question', 'common', 'short', 2, 'সংক্ষিপ্ত উত্তর প্রশ্ন; answer ২–৪ বাক্যে।'),
  s('broad', 'রচনামূলক প্রশ্ন', 'Broad question', 'common', 'broad', 5, 'রচনামূলক: বিস্তারিত উত্তর চাওয়া প্রশ্ন; answer এ মূল পয়েন্টগুলো।'),
  s('one_word', 'এক কথায় উত্তর', 'One-word answer', 'common', 'short', 1, 'এক কথায় উত্তর: answer এক শব্দ বা খুব ছোট বাক্যাংশ।'),
  s('fill', 'শূন্যস্থান পূরণ', 'Fill in the blank', 'common', 'fill', 1, 'শূন্যস্থান পূরণ: বাক্যে ফাঁকা জায়গা ____ দিয়ে; answer এ সঠিক শব্দ।'),
  s('tf', 'সত্য/মিথ্যা', 'True / false', 'common', 'tf', 1, 'সত্য/মিথ্যা: একটি বক্তব্য; answer "সত্য" বা "মিথ্যা" (মিথ্যা হলে সঠিকটা বন্ধনীতে)।'),
  s('match', 'মিলকরণ (বাম-ডান)', 'Matching', 'common', 'short', 5, 'মিলকরণ: stem এ প্রথম লাইনে "বাম পাশের সাথে ডান পাশ মিলাও:", তারপর প্রতি লাইনে "ক. … | ১. …" আকারে ৫টি সারি (ডান পাশ এলোমেলো, একটি বাড়তি থাকতে পারে); answer এ "ক-৩, খ-১ …"।'),
  s('figure', 'চিত্রভিত্তিক প্রশ্ন', 'Picture-based question', 'common', 'short', 2, 'চিত্রভিত্তিক: figure এ পরিষ্কার SVG চিত্র (চিহ্নিত অংশসহ), stem এ চিত্র দেখে উত্তর দেওয়ার প্রশ্ন।'),

  // Bangla
  s('bhab', 'ভাবসম্প্রসারণ', 'Amplification (ভাবসম্প্রসারণ)', 'bangla', 'broad', 10, 'ভাবসম্প্রসারণ: stem এ একটি প্রবাদ/উক্তি/কবিতার চরণ উদ্ধৃতিতে, শেষে "ভাবসম্প্রসারণ কর।"; answer এ মূলভাব ও সম্প্রসারিত ভাব।'),
  s('summary_bn', 'সারাংশ / সারমর্ম', 'Summary (সারাংশ/সারমর্ম)', 'bangla', 'broad', 10, 'গদ্য হলে "সারাংশ লেখ", কবিতা হলে "সারমর্ম লেখ": stem এ পুরো অনুচ্ছেদ বা কবিতাংশ; answer এ ২–৩ বাক্যের সারাংশ।'),
  s('paragraph_bn', 'অনুচ্ছেদ রচনা', 'Paragraph (Bangla)', 'bangla', 'broad', 10, 'অনুচ্ছেদ: stem এ "… বিষয়ে একটি অনুচ্ছেদ রচনা কর।"; answer এ নমুনা অনুচ্ছেদ।'),
  s('essay_bn', 'প্রবন্ধ রচনা', 'Essay (Bangla)', 'bangla', 'broad', 20, 'প্রবন্ধ রচনা: stem এ বিষয়; answer এ সংকেত (ভূমিকা, মূল অংশের শিরোনাম, উপসংহার)।'),
  s('letter_bn', 'পত্র / আবেদনপত্র', 'Letter / application (Bangla)', 'bangla', 'broad', 10, 'পত্র/আবেদনপত্র/দরখাস্ত/মানপত্র/প্রতিবেদন: stem এ পরিস্থিতি সহ নির্দেশ; answer এ নমুনার কাঠামো।'),
  s('dialogue_bn', 'সংলাপ রচনা', 'Dialogue (Bangla)', 'bangla', 'broad', 10, 'সংলাপ: stem এ কার কার মধ্যে কোন বিষয়ে সংলাপ; answer এ নমুনা সংলাপ।'),
  s('story_bn', 'খুদে গল্প রচনা', 'Short story (Bangla)', 'bangla', 'broad', 10, 'খুদে গল্প: stem এ গল্পের শুরু বা বিষয়; answer এ নমুনা গল্পের রূপরেখা।'),
  s('sandhi', 'সন্ধি বিচ্ছেদ', 'Sandhi (সন্ধি বিচ্ছেদ)', 'bangla', 'short', 1, 'সন্ধি বিচ্ছেদ: stem এ একটি শব্দ "… — সন্ধি বিচ্ছেদ কর।"; answer এ বিচ্ছেদ ও সন্ধির নাম।'),
  s('samas', 'সমাস নির্ণয়', 'Samas (সমাস)', 'bangla', 'short', 1, 'সমাস: stem এ শব্দ; answer এ ব্যাসবাক্য ও সমাসের নাম।'),
  s('karak', 'কারক ও বিভক্তি নির্ণয়', 'Karak and bibhakti', 'bangla', 'short', 1, 'কারক-বিভক্তি: stem এ বাক্য, দাগ দেওয়া শব্দ «» চিহ্নে; answer এ কারক ও বিভক্তি।'),
  s('bakya', 'বাক্য রূপান্তর', 'Sentence change (Bangla)', 'bangla', 'short', 1, 'বাক্য রূপান্তর: stem এ বাক্য ও বন্ধনীতে নির্দেশ (যেমন যৌগিক বাক্যে); answer এ রূপান্তরিত বাক্য।'),
  s('shuddhi', 'বানান ও বাক্য শুদ্ধিকরণ', 'Spelling and sentence correction', 'bangla', 'short', 1, 'শুদ্ধিকরণ: stem এ ভুল বানান বা অশুদ্ধ বাক্য; answer এ শুদ্ধ রূপ।'),
  s('prokriti', 'প্রকৃতি-প্রত্যয়', 'Prokriti-protyoy', 'bangla', 'short', 1, 'প্রকৃতি-প্রত্যয়: stem এ শব্দ; answer এ প্রকৃতি ও প্রত্যয়।'),
  s('ek_kothay', 'এক কথায় প্রকাশ', 'One-word substitution (Bangla)', 'bangla', 'short', 1, 'এক কথায় প্রকাশ: stem এ বাক্যাংশ; answer এ এক শব্দ।'),
  s('bagdhara', 'বাগধারা / অর্থ ও বাক্য রচনা', 'Idioms (বাগধারা)', 'bangla', 'short', 1, 'বাগধারা: stem এ বাগধারা "অর্থসহ বাক্য রচনা কর"; answer এ অর্থ ও বাক্য।'),
  s('pod', 'পদ পরিবর্তন / পদ নির্ণয়', 'Parts of speech (Bangla)', 'bangla', 'short', 1, 'পদ: stem এ শব্দ বা বাক্য; answer এ পদ পরিবর্তন বা পদের নাম।'),
  s('poribhasha', 'পারিভাষিক শব্দ', 'Technical terms (পরিভাষা)', 'bangla', 'short', 1, 'পারিভাষিক শব্দ: stem এ ইংরেজি পরিভাষা; answer এ বাংলা পরিভাষা।'),
  s('onubad', 'অনুবাদ (ইংরেজি থেকে বাংলা)', 'Translation into Bangla', 'bangla', 'broad', 5, 'অনুবাদ: stem এ ইংরেজি অনুচ্ছেদ, "বাংলায় অনুবাদ কর"; answer এ বাংলা অনুবাদ।'),

  // English, as in the board syllabus and marks distribution (SSC/HSC English 1st and 2nd paper).
  // Each item is one question: a passage or task with its numbered sub-items, worth the item's full marks.
  // English 1st paper (reading and guided writing)
  s('seen_mcq', 'Seen passage — Multiple choice questions', 'Seen passage — Multiple choice questions', 'english1', 'cq', 10, 'Seen passage MCQ: stem = "Read the text and answer the questions." and a textbook-style passage (from the English For Today lessons); parts = 10 MCQs, each written on one line as "question (a) … (b) … (c) … (d) …", each part 1 mark; answer = the right letters, e.g. "1. b 2. d …".'),
  s('seen_qa', 'Seen passage — Answering questions', 'Seen passage — Answering questions', 'english1', 'cq', 10, 'Answering questions (seen): stem = "Answer the following questions." and the same kind of textbook passage; parts = 5 open or closed questions on it, 2 marks each; answer = a short model answer for each.'),
  s('seen', 'Seen passage — MCQ and answering questions', 'Seen passage — MCQ and answering questions', 'english1', 'cq', 20, 'Seen passage: stem has a textbook-style passage; parts = first 10 MCQs (each "question (a) … (b) … (c) … (d) …", 1 mark), then 5 answering questions (2 marks); answer gives all answers.'),
  s('gap_seen', 'Gap filling without clues (seen passage)', 'Gap filling without clues (seen passage)', 'english1', 'fill', 5, 'Gap filling without clues: "Read the text and fill in each gap with a suitable word." and a textbook passage with gaps (a)___ … (e)___; answer lists the words.'),
  s('flow_chart', 'Information transfer / flow chart', 'Information transfer / flow chart', 'english1', 'short', 5, 'Information transfer: an unseen passage, then "Complete the table/flow chart with information from the text." drawn as rows "Who | What | …" with blanks (a)–(e); answer fills them.'),
  s('summary_en', 'Summarizing', 'Summarizing', 'english1', 'broad', 10, 'Summarizing: an unseen passage; "Read the text and write a summary in your own words."; answer gives a model summary.'),
  s('match_en', 'Matching (Column A, B, C)', 'Matching (Column A, B, C)', 'english1', 'short', 6, 'Matching: "Match the parts of the sentences in Column A, B and C to make complete sentences." Rows "(a) … | (i) … | (1) …" on separate lines, one extra in B and C; answer gives the full sentences.'),
  s('rearrange', 'Rearranging sentences', 'Rearranging sentences', 'english1', 'short', 10, 'Rearranging: "Rearrange the following sentences in proper order to make a meaningful text." 8–10 jumbled sentences (a)…(j) on separate lines; answer gives the order, e.g. "c, a, e, …".'),
  s('cloze_clue', 'Cloze test with clues', 'Cloze test with clues', 'english1', 'fill', 5, 'Cloze test with clues: "Fill in the gaps with suitable words from the box." The box of words on the first line, then a passage with gaps (a)___ … (j)___; answer lists the words.'),
  s('cloze', 'Cloze test without clues', 'Cloze test without clues', 'english1', 'fill', 10, 'Cloze test without clues: "Fill in the gaps with appropriate words." A passage with gaps (a)___ … (j)___; answer lists the words.'),
  s('wh', 'Unseen passage — Answering questions', 'Unseen passage — Answering questions', 'english1', 'cq', 10, 'Unseen passage: a new passage, parts = 5 WH questions on it (2 marks each); answer gives short model answers.'),
  s('paragraph_qa', 'Writing a paragraph answering questions', 'Writing a paragraph answering questions', 'english1', 'broad', 10, 'Paragraph answering questions: "Write a paragraph on … by answering the following questions." then 5 guiding questions (a)–(e) on separate lines; answer gives a model paragraph.'),
  s('story_en', 'Completing a story', 'Completing a story', 'english1', 'broad', 10, 'Completing a story: "Complete the following story." and its first 2–3 sentences; answer gives a model story with a title.'),
  s('email', 'Writing an e-mail', 'Writing an e-mail', 'english1', 'broad', 10, 'E-mail: the situation and to whom; answer gives a model e-mail with To / Subject lines.'),
  s('letter_informal', 'Informal letter', 'Informal letter', 'english1', 'broad', 10, 'Informal letter: write to a friend or relative about something; answer gives a model letter.'),
  s('dialogue_en', 'Writing a dialogue', 'Writing a dialogue', 'english1', 'broad', 10, 'Dialogue: "Write a dialogue between … about …"; answer gives a model dialogue.'),
  s('graph', 'Describing a graph / chart', 'Describing a graph / chart', 'english1', 'broad', 10, 'Graph/chart: "Look at the chart and describe it in your own words." Give the data as a small table in the stem (or an SVG bar chart in figure); answer gives a model description.'),
  s('unseen', 'Unseen comprehension (true/false, gaps)', 'Unseen comprehension (true/false, gaps)', 'english1', 'broad', 10, 'Unseen comprehension: a new passage, then true/false or gap-filling items on it; answer gives all answers.'),

  // English 2nd paper (grammar and composition)
  s('articles', 'Gap filling without clues (articles, prepositions)', 'Gap filling without clues (articles, prepositions)', 'english2', 'fill', 5, 'Gap filling without clues: "Fill in the gaps with appropriate articles/prepositions." A passage with gaps (a)___ … (j)___ for a / an / the / × or prepositions; answer lists them.'),
  s('prepositions', 'Gap filling without clues (prepositions)', 'Gap filling without clues (prepositions)', 'english2', 'fill', 5, 'Prepositions: a passage with gaps (a)___ … (j)___ for prepositions; answer lists them.'),
  s('special_uses', 'Gap filling with clues (special uses)', 'Gap filling with clues (special uses)', 'english2', 'fill', 5, 'Special uses: sentences with gaps and clues in brackets for was born, have to, would rather, had better, let alone, as soon as, what\'s … like, introductory there/it; answer lists the words.'),
  s('substitution', 'Substitution table', 'Substitution table', 'english2', 'short', 6, 'Substitution table: "Make six sentences from the following substitution table." The table as rows "Column 1 | Column 2 | Column 3"; answer gives the sentences.'),
  s('verbs', 'Right form of verbs', 'Right form of verbs', 'english2', 'fill', 10, 'Right form of verbs: "Complete the text with the right forms of the verbs in brackets." A passage with (a) (go) … (j); answer gives the forms.'),
  s('transformation', 'Changing sentences (transformation)', 'Changing sentences (transformation)', 'english2', 'short', 10, 'Changing sentences: "Change the sentences as directed." A passage whose sentences are marked (a)…(e) with the instruction in brackets (voice, degree, affirmative/negative, assertive/exclamatory/imperative, simple/complex/compound); answer gives the changed sentences.'),
  s('narration', 'Narrative style (direct and indirect speech)', 'Narrative style (direct and indirect speech)', 'english2', 'short', 7, 'Narration: "Change the narrative style of the following text." A short text in direct (or indirect) speech; answer gives the changed text.'),
  s('completing', 'Completing sentences', 'Completing sentences', 'english2', 'fill', 5, 'Completing sentences: "Complete the following sentences." Five beginnings (a)–(e) that test conditionals, gerunds, infinitives, participles or clauses; answer gives model completions.'),
  s('suffix_prefix', 'Use of suffix and prefix', 'Use of suffix and prefix', 'english2', 'fill', 7, 'Suffix and prefix: a passage with words in brackets to change by adding a suffix or prefix, gaps (a)…; answer gives the new words.'),
  s('tag', 'Tag questions', 'Tag questions', 'english2', 'fill', 7, 'Tag questions: "Add tag questions to the following sentences/dialogue." Gaps (a)…; answer lists the tags.'),
  s('punctuation', 'Punctuation and capitalization', 'Punctuation and capitalization', 'english2', 'short', 5, 'Punctuation: "Use capital letters and punctuation marks where necessary." A passage written without them; answer gives the corrected passage.'),
  s('connectors', 'Use of sentence connectors', 'Use of sentence connectors', 'english2', 'fill', 7, 'Sentence connectors: "Fill in the gaps with suitable sentence connectors." A passage with gaps (a)…; answer lists them.'),
  s('modifiers', 'Use of modifiers', 'Use of modifiers', 'english2', 'fill', 5, 'Modifiers: "Use modifiers as directed in the blank spaces." A passage with gaps and the kind of modifier in brackets; answer lists them.'),
  s('synonyms', 'Synonyms and antonyms', 'Synonyms and antonyms', 'english2', 'fill', 7, 'Synonyms/antonyms: "Read the text and write the synonyms/antonyms of the underlined words." Marked words «…» in a passage; answer lists them.'),
  s('paragraph_en', 'Writing a paragraph', 'Writing a paragraph', 'english2', 'broad', 10, 'Paragraph: "Write a paragraph on …" (description, listing, comparison and contrast, or cause and effect; about 200 words); answer gives a model paragraph.'),
  s('cv', 'CV with a cover letter', 'CV with a cover letter', 'english2', 'broad', 15, 'CV: a job advertisement; "Write a CV with a cover letter for the post."; answer gives the outline of the CV and letter.'),
  s('letter_en', 'Formal letter / application', 'Formal letter / application', 'english2', 'broad', 10, 'Formal letter: complaint, notice, application, purchase order or reply; the situation; answer gives a model letter.'),
  s('composition', 'Composition', 'Composition', 'english2', 'broad', 15, 'Composition: a topic; answer gives the outline of a model composition.'),

  // Maths and science
  s('math_problem', 'অঙ্ক / সমস্যা সমাধান', 'Maths problem', 'science', 'broad', 4, 'অঙ্ক: সংখ্যা দিয়ে সমস্যা; answer এ ধাপে ধাপে সমাধান ও চূড়ান্ত উত্তর।'),
  s('numeric', 'গাণিতিক সমস্যা (বিজ্ঞান)', 'Numerical problem (science)', 'science', 'short', 3, 'বিজ্ঞানের গাণিতিক সমস্যা: দেওয়া মান থেকে সূত্র প্রয়োগ করে নির্ণয়; answer এ সূত্র, ধাপ ও এককসহ উত্তর।'),
  s('definition', 'সংজ্ঞা ও সূত্র', 'Definition and formula', 'science', 'short', 2, 'সংজ্ঞা/সূত্র: "সংজ্ঞা দাও" বা "সূত্রটি লেখ"; answer এ সংজ্ঞা বা সূত্র ও প্রতীকের অর্থ।'),
  s('difference', 'পার্থক্য লেখ', 'Write the differences', 'science', 'short', 3, 'পার্থক্য: দুটি বিষয়ের পার্থক্য লিখতে বলা; answer এ ৩–৪টি পার্থক্য "… | …" সারিতে।'),
  s('reason', 'কারণ ব্যাখ্যা কর', 'Give reasons', 'science', 'short', 2, 'কারণ: "কেন …? ব্যাখ্যা কর"; answer এ বৈজ্ঞানিক কারণ।'),
  s('diagram', 'চিত্র আঁক ও চিহ্নিত কর', 'Draw and label', 'science', 'short', 3, 'চিত্র: "… এর চিত্র আঁক ও বিভিন্ন অংশ চিহ্নিত কর"; figure এ নমুনা চিত্রের SVG, answer এ অংশগুলোর নাম।'),
  s('geometry', 'জ্যামিতিক উপপাদ্য / সম্পাদ্য', 'Geometry theorem / construction', 'science', 'broad', 5, 'জ্যামিতি: উপপাদ্য প্রমাণ বা সম্পাদ্য অঙ্কন; figure এ চিত্র, answer এ বিবরণ ও প্রমাণের ধাপ।'),
]

export const STYLE_BY_ID = new Map(Q_STYLES.map((x) => [x.id, x]))

/** Which group fits a subject best, so its kinds can be shown first (English: the paper's own items). */
export function subjectGroup(subject: string): QStyleGroup | null {
  if (/বাংলা(?! ?দেশ)/.test(subject)) return 'bangla'
  if (/english|ইংরেজি/i.test(subject)) return /2nd|second|২য়|দ্বিতীয়/i.test(subject) ? 'english2' : 'english1'
  if (/গণিত|বিজ্ঞান|পদার্থ|রসায়ন|জীব|হিসাব|তথ্য ও যোগাযোগ|ict|math|science|physics|chemistry|biology/i.test(subject)) return 'science'
  return null
}

/** The kind a question was made as, or the plain kind for its base shape. */
export const styleOf = (q: { type: QType; style?: string }): QStyle | undefined => (q.style ? STYLE_BY_ID.get(q.style) : undefined)

/** English items are written in English. */
export const isEnglishStyle = (st: QStyle) => st.group === 'english1' || st.group === 'english2'

/** Maths and higher maths: their creative questions have three parts on the board paper. */
export const isMathSubject = (subject?: string) => /গণিত|math/i.test(subject ?? '')

/** Marks of each creative-question part: maths ক 2, খ 4, গ 4; every other subject ক 1, খ 2, গ 3, ঘ 4. */
export const cqPartMarks = (subject?: string): number[] => (isMathSubject(subject) ? [2, 4, 4] : [1, 2, 3, 4])

/** The prompt rule for a creative question in this subject. */
export const CQ_MATH_RULE = 'গণিতের সৃজনশীল: stem এ উদ্দীপক (একটি তথ্য, রাশি, সমীকরণ বা চিত্রের বর্ণনা), parts এ ঠিক ৩টি অংশ — ক (২ নম্বর), খ (৪ নম্বর), গ (৪ নম্বর); মোট ১০। ঘ অংশ দেবে না।'
export const cqRule = (st: QStyle, subject?: string) => (st.id === 'cq' && isMathSubject(subject) ? CQ_MATH_RULE : st.rule)
