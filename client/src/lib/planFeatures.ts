// What every plan includes, in groups: shown on the teacher's subscription page and, as a preview, on the
// admin's plans page, so both always say the same thing. Every plan has every feature; only daily amounts differ.
import { uiNum } from '../store/ui.ts'

type T = (bn: string, en: string) => string
export interface PlanFeature { name: string; detail?: string; /** only matters while daily limits apply (not on unlimited) */ limitedOnly?: boolean }
export interface PlanFeatureGroup { title: string; items: PlanFeature[] }
/** The admin's numbers that the list quotes. */
export interface PlanNumbers { rate: number; minTaka: number; sharePer: number }

export function planFeatures(t: T, n: PlanNumbers): PlanFeatureGroup[] {
  const rate = n.rate === 1 ? t('১ টাকা = ১ বার AI ব্যবহার', '1 taka = 1 AI use') : t(`১ টাকা = ${uiNum(n.rate)} বার AI ব্যবহার`, `1 taka = ${n.rate} AI uses`)
  return [
    { title: t('প্রশ্ন তৈরি', 'Making questions'), items: [
      { name: t('টপিক থেকে AI দিয়ে প্রশ্ন', 'AI questions from a topic'), detail: t('৬০টির বেশি বোর্ডের প্রশ্নের ধরন (খোঁজার ঘর সহ), একসাথে কয়েক ধরন, প্রতিটির সহজ/মধ্যম/কঠিন সংখ্যা আলাদা', '60+ board question types (with a search box), several at once, each with its own easy/medium/hard counts') },
      { name: t('ছবি, বইয়ের পাতা বা গাইড থেকে প্রশ্ন', 'Questions from photos, book or guide pages'), detail: t('"নতুন প্রশ্ন বানাও" বা "হুবহু তুলে দাও" — PDF, Word ও PowerPoint ফাইলও দেওয়া যায়', '"Write new questions" or "Copy exactly" — PDF, Word and PowerPoint files too') },
      { name: t('বোর্ড প্যাটার্নে পূর্ণ প্রশ্নপত্র', 'Full board-pattern paper'), detail: t('বোর্ডের নিয়মে অনেক ধরনের প্রশ্ন একসাথে, অংশ ও নম্বর সহ', 'Many board question kinds in one paper, with sections and marks') },
      { name: t('গণিতের সৃজনশীল প্রশ্ন', 'Maths creative questions'), detail: t('বোর্ডের নিয়মে ক, খ, গ — ৩ অংশ', 'Board style with ক, খ, গ — 3 parts') },
      { name: t('অতিরিক্ত নির্দেশনা মেনে লেখা', 'Follows your extra instructions') },
      { name: t('লেখার আগে ইন্টারনেট থেকে তথ্য', 'Internet facts before writing'), detail: t('Gemini সার্চ, না পেলে উইকিপিডিয়া', 'Gemini search, or Wikipedia') },
      { name: t('এক AI মডেল ব্যস্ত হলে অন্যটিতে নিজে চেষ্টা', 'Retries on another AI model by itself'), detail: t('ভিড়ের সময় লাইনে রেখে পালা এলে চালায়', 'At busy times your job waits in line, then runs') },
    ] },
    { title: t('ক্লাসের উপকরণ', 'Class materials'), items: [
      { name: t('স্লাইড / প্রেজেন্টেশন', 'Slides / presentation'), detail: t('থিম, প্রতি স্লাইডে বদলানো যায় এমন অ্যানিমেশন, উইকিমিডিয়ার ফ্রি ছবি; PowerPoint (অ্যানিমেশনসহ বা ছাড়া) ও PDF', 'Themes, changeable animation per slide, free Wikimedia pictures; PowerPoint (with or without animation) and PDF') },
      { name: t('লেকচার নোট', 'Lecture notes'), detail: t('ক্লাস নোট ও ছাত্রদের পড়ার নোট, Word ও PDF', 'Class notes and student study notes, Word and PDF') },
      { name: t('অ্যাসাইনমেন্ট', 'Assignment'), detail: t('Word ও PDF', 'Word and PDF') },
    ] },
    { title: t('প্রশ্ন ব্যাংক ও প্রশ্নপত্র', 'Question bank and papers'), items: [
      { name: t('প্রশ্ন ব্যাংক', 'Question bank'), detail: t('নিজের গোপন ও সবার শেয়ার করা প্রশ্ন, খোঁজা, "আরো দেখুন"', 'Your private and everyone’s shared questions, search, load more') },
      { name: t('প্রশ্নপত্র সাজানো, একাধিক সেট ও OMR শিট', 'Paper builder, multiple sets and OMR sheet') },
      { name: t('Word ও PDF ডাউনলোড', 'Word and PDF download') },
    ] },
    { title: t('ক্রেডিট ও পেমেন্ট', 'Credits and payment'), items: [
      { name: t('ক্রেডিট দিয়ে দৈনিক সীমার পরেও ব্যবহার', 'Credits for use past the daily limit'), detail: t(`${rate}; তৈরি প্যাক বা নিজের পরিমাণ (সর্বনিম্ন ৳${uiNum(n.minTaka)}), মেয়াদ নেই`, `${rate}; ready packs or your own amount (at least ৳${n.minTaka}), never expire`), limitedOnly: true },
      ...(n.sharePer > 0 ? [{ name: t('প্রশ্ন শেয়ার করে ক্রেডিট', 'Credits for sharing questions'), detail: t(`${uiNum(n.sharePer)}টি আলাদা AI ব্যবহারের প্রশ্ন শেয়ার = ১ ক্রেডিট`, `Questions from ${n.sharePer} different AI uses shared = 1 credit`), limitedOnly: true }] : []),
      { name: t('পেমেন্ট অনুমোদনের বার্তা', 'Payment approval message'), detail: t('অনুমোদন হলেই সাইটে বার্তা, ইমেইল চালু থাকলে ইমেইলও', 'A notice on the site once approved, and an email when email is set up') },
    ] },
  ]
}
