// Every kind of question asked in Bangladesh's schools, madrasas and board exams. Each kind is written
// in one of the six base shapes (QType) the editor, bank, paper and Word export already know, plus a
// rule that tells the AI exactly how that kind looks.
import type { QType } from './types.ts'

export type QStyleGroup = 'common' | 'bangla' | 'english' | 'science'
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

  // English (questions written in English)
  s('seen', 'Seen comprehension', 'Seen comprehension', 'english', 'broad', 10, 'Seen comprehension: stem has a textbook-style passage, then numbered questions (MCQ / answer the questions); answer gives all answers.'),
  s('unseen', 'Unseen comprehension', 'Unseen comprehension', 'english', 'broad', 10, 'Unseen comprehension: stem has a new passage, then questions (true/false, answer the questions, or fill in the gaps); answer gives all answers.'),
  s('cloze_clue', 'Cloze test with clues', 'Cloze test with clues', 'english', 'fill', 5, 'Cloze test with clues: stem has a box of words on the first line, then a passage with numbered gaps (a)___ … (e)___; answer lists the words.'),
  s('cloze', 'Cloze test without clues', 'Cloze test without clues', 'english', 'fill', 5, 'Cloze test without clues: stem has a passage with numbered gaps (a)___ … (e)___; answer lists the words.'),
  s('articles', 'Articles', 'Articles', 'english', 'fill', 5, 'Articles: a passage with gaps for a / an / the (or ×); answer lists them.'),
  s('prepositions', 'Prepositions', 'Prepositions', 'english', 'fill', 5, 'Prepositions: a passage with gaps for prepositions; answer lists them.'),
  s('verbs', 'Right form of verbs', 'Right form of verbs', 'english', 'fill', 5, 'Right form of verbs: a passage with verbs in brackets, e.g. (a) (go); answer gives the right forms.'),
  s('narration', 'Narration', 'Narration', 'english', 'short', 5, 'Narration: a passage in direct (or indirect) speech; "Change the narrative style"; answer gives the changed passage.'),
  s('transformation', 'Transformation of sentences', 'Transformation of sentences', 'english', 'short', 5, 'Transformation: a passage with underlined (marked with «») sentences and instructions in brackets; answer gives the changed sentences.'),
  s('tag', 'Tag questions', 'Tag questions', 'english', 'fill', 5, 'Tag questions: sentences or a dialogue with tag gaps; answer lists the tags.'),
  s('completing', 'Completing sentences', 'Completing sentences', 'english', 'fill', 5, 'Completing sentences: five sentence beginnings to complete; answer gives sample completions.'),
  s('connectors', 'Connectors / linking words', 'Connectors', 'english', 'fill', 5, 'Connectors: a passage with gaps for linking words; answer lists them.'),
  s('punctuation', 'Punctuation and capitalization', 'Punctuation and capitalization', 'english', 'short', 5, 'Punctuation and capitalization: a passage written without capitals and punctuation; answer gives the corrected passage.'),
  s('suffix_prefix', 'Suffix and prefix', 'Suffix and prefix', 'english', 'fill', 5, 'Suffix and prefix: a passage with words in brackets to change with a suffix or prefix; answer gives the new words.'),
  s('rearrange', 'Rearranging sentences', 'Rearranging', 'english', 'short', 10, 'Rearranging: stem gives 8–10 jumbled sentences marked (a)…(j) on separate lines; answer gives the right order.'),
  s('match_en', 'Matching (Column A, B, C)', 'Matching (Columns)', 'english', 'short', 5, 'Matching: stem gives Column A | Column B | Column C rows on separate lines (one extra in C); answer gives the matched sentences.'),
  s('substitution', 'Substitution table', 'Substitution table', 'english', 'short', 5, 'Substitution table: stem gives a table as rows "Column 1 | Column 2 | Column 3"; ask to make five sentences; answer gives them.'),
  s('wh', 'Answering questions (WH)', 'Answering questions', 'english', 'short', 10, 'Answering questions: a short passage then five WH questions; answer gives the answers.'),
  s('flow_chart', 'Information transfer / flow chart', 'Flow chart / information transfer', 'english', 'short', 5, 'Information transfer: a passage, then a flow chart or table drawn as lines with blanks; answer fills them.'),
  s('summary_en', 'Summary (English)', 'Summary (English)', 'english', 'broad', 10, 'Summary: a passage; "Write a summary"; answer gives a sample summary.'),
  s('paragraph_en', 'Paragraph (English)', 'Paragraph (English)', 'english', 'broad', 10, 'Paragraph: "Write a paragraph on …" with 4–5 guiding questions; answer gives a sample paragraph.'),
  s('composition', 'Composition', 'Composition', 'english', 'broad', 20, 'Composition: a topic; answer gives an outline of a sample composition.'),
  s('letter_en', 'Letter / email / application', 'Letter / email / application', 'english', 'broad', 10, 'Letter, email or application: the situation and what to write; answer gives a sample.'),
  s('dialogue_en', 'Dialogue writing', 'Dialogue writing', 'english', 'broad', 10, 'Dialogue: who talks about what; answer gives a sample dialogue.'),
  s('story_en', 'Completing a story', 'Completing a story', 'english', 'broad', 10, 'Story: the beginning of a story; "Complete the story"; answer gives a sample.'),
  s('cv', 'CV with cover letter', 'CV with cover letter', 'english', 'broad', 10, 'CV: a job advertisement; "Write a CV with a cover letter"; answer gives the outline.'),
  s('graph', 'Graph / chart description', 'Graph / chart description', 'english', 'broad', 10, 'Graph or chart: describe the data as a small table in the stem (or an SVG in figure); answer gives a sample description.'),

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

/** Which group fits a subject best, so its kinds can be shown first. */
export function subjectGroup(subject: string): QStyleGroup | null {
  if (/বাংলা(?! ?দেশ)/.test(subject)) return 'bangla'
  if (/english|ইংরেজি/i.test(subject)) return 'english'
  if (/গণিত|বিজ্ঞান|পদার্থ|রসায়ন|জীব|হিসাব|তথ্য ও যোগাযোগ|ict|math|science|physics|chemistry|biology/i.test(subject)) return 'science'
  return null
}

/** The kind a question was made as, or the plain kind for its base shape. */
export const styleOf = (q: { type: QType; style?: string }): QStyle | undefined => (q.style ? STYLE_BY_ID.get(q.style) : undefined)
