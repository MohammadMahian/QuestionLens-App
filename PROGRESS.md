# কাজের অগ্রগতি (চলমান কাজ সংরক্ষণ)

শেষ আপডেট: ২০২৬-১২-১৭

## শেষ হয়েছে (কোড ডিস্কে আছে)
- Word: ট্যাব এখন আসল `<w:tab/>` (Word 2007-এ অপশন গায়ে গায়ে লাগা ঠিক) — `client/src/lib/docx.ts`
- প্রিন্ট: প্রতি পাতায় ১৪ মিমি উপর/নিচ মার্জিন — `client/src/index.css`
- PDF ডাউনলোড বোতাম: সার্ভার Edge/Chrome headless দিয়ে হুবহু পাতা প্রিন্ট করে — `server/routes/export.ts`, `client/src/lib/exportPaper.ts`
- স্লাইড (PowerPoint) ডাউনলোড: PDF-এর প্রতিটি পাতা একটা A4 স্লাইড (pptxgenjs)
- প্রশ্নপত্রে ড্র্যাগ/তীর দিয়ে সরানো, শিরোনাম বামে + নম্বর ডানে
- ফাইল আপলোড (PDF/docx/pptx/txt), মতামত সেকশন, AI চিত্র, আরবি, ৩২টি যাচাই নমুনা মেমোরিতে

## বাকি
1. যাচাই হয়েছে: PDF হুবহু সাইটের মতো (SutonnyMJ সহ); Word 2007-এ ট্যাব ঠিক
2. Word-এ বাকি: ণ্ড (Bijoy U+2212) ফাঁকা দেখায় (দলম ল, কা); লাইন-ফাঁক কম; শিরোনামের নিচের দাগ দেখা যায়নি
3. স্লাইড PowerPoint 2007-এ খোলা যায়নি (COM E_FAIL) — যাচাই বাকি
4. এডমিন "AI ব্যবহার": মডেলভিত্তিক টোকেন, সফলতার হার, গড় গতি, শিক্ষক কত প্রশ্ন বদলালেন/মুছলেন
5. খারাপ মডেল অটো বন্ধ: শেষ ২০ কাজে ৫০%+ ব্যর্থ (রেট-লিমিট বাদে) → বন্ধ (মুছবে না) + এডমিনকে জানানো
6. বিল্ড, টেস্ট, আসল সার্ভার (8787) রিস্টার্ট

## 2026-12-18 আপডেট (শেষ)
- Word: ণ্ড ঠিক (Bijoy 'Ð'), হেডারের নিচে লাইন, লাইন-স্পেসিং ১.২, লম্বা MCQ অপশন বর্ডারহীন টেবিলে — Word 2007-এ রেন্ডার করে যাচাই করা।
- PDF: সার্ভারে Edge/Chrome দিয়ে, ওয়েবসাইটের প্রিন্টের মতোই — যাচাই করা।
- স্লাইড (.pptx): pptxgenjs বাদ (PowerPoint 2007 খুলতে পারত না)। এখন client/public/slide-template.pptx (PowerPoint 2007-এ বানানো ফাঁকা A4) এর ভেতরে প্রতি পাতা ছবি হিসেবে — PowerPoint 2007-এ খুলে যাচাই করা।
- AI ব্যবহার: server/ai/health.ts — ai_usage.ms, ai_quality টেবিল (রাখা/বদল/মোছা), /api/admin/usage/models রিপোর্ট (স্কোর, সফলতা, টোকেন, গতি)।
- অটো-বন্ধ: শেষ ২০টি কাজের ≥৫০% ব্যর্থ হলে মডেল বন্ধ (key থাকে), rate-limit ধরা হয় না, শেষ চালু মডেল বন্ধ হয় না; এডমিনে লাল নোটিশ; আবার চালু করলে পুরোনো ব্যর্থতা গোনা হয় না।

## 2026-12-18 মোবাইল রেসপন্সিভ (৩ টেস্টার এজেন্টের ফিডব্যাক থেকে)
- প্রশ্নপত্র: ফোনে A4 পাতা স্ক্রিনে ফিট (transform scale, useFitWidth); "প্রশ্নপত্র | শিরোনাম ও সেটিংস" সুইচ; সিলেক্ট বার পুরো মাপে (৪০px), গ্রিপ ধরে আঙুলে টানা, মুছুন + "ফেরান"; টুলবার এক সারি; প্যানেলের প্রশ্ন ট্যাব আর চওড়া হয় না; প্রিন্ট/PDF/স্লাইডে স্কেল বাদ।
- সব পেজ: পেজ বদলালে উপরে যায় ও পুরোনো টোস্ট মোছে; Back চাপলে মডাল বন্ধ হয়; ইনপুট ১৬px (iOS জুম নেই); বোতাম ৪০px; নিচের মেনু বড় লেখা + প্রশ্নপত্রে সংখ্যা; লগআউট ফোনে অ্যাকাউন্ট পেজে; থিম বদলালে নাম দেখায়; শিক্ষক সাইটও ইনস্টল করা যায় (app.webmanifest)।
- ব্যাংক: ফিল্টার ভাঁজ করা, বাছাই করলে নিচে অ্যাকশন বার, যোগের পর বাছাই মোছে, সার্চে ✕, "ফিল্টার মুছুন"।
- এডমিন: মতামত ফিল্টার wrap, মেমোরি নিয়মের লেখা পুরো চওড়া, AI সুইচ "চালু/বন্ধ", ধরন বদলালে নাম/মডেল বদলায়, চার্টে লেজেন্ড ও সংখ্যা, আরও-শিট Back/Esc, ট্যাবলেটে টেবিলের বদলে কার্ড।
- বাকি (ছোট): পাতা-ভাঙার দাগ, সব প্রশ্নের প্রিভিউ/পেজিং, তারিখে PM।

## 2026-12-18 (২য় রাউন্ড) ৪ টেস্টারের ফিডব্যাক — বাগ ঠিক (বিল্ড/রিস্টার্ট বাকি থাকতে পারে)
- সার্ভার: memory_examples.qkey (এক প্রশ্ন এক নমুনা, পুরোনো ডুপ্লিকেট মোছে, migration db.ts); পুনরায় সংরক্ষণে AI শেখা/স্কোর দ্বিগুণ হয় না; /admin/memory/sample-ids + samples/by-question (☆ টগল); নিয়মে বিষয়/শ্রেণি বাধ্যতামূলক; শ্রেণি/বিষয় ডুপ্লিকেট নাম বাধা; ইউজার এডিট আগে যাচাই; সীমা ঋণাত্মক নয়; ইমপোর্টে ডুপ্লিকেট নয়, অপেক্ষমাণ সংশোধন থাকে; ড্যাশবোর্ডে ১৪ দিন পূর্ণ; শেয়ার ট্যাবে শুধু অন্যদের শেয়ার; আবার সংরক্ষণে শেয়ার চালু হয়।
- ক্লায়েন্ট: সংরক্ষিত/নতুন প্রশ্নপত্রে আগেরটা অটো-সংরক্ষণ; সব জায়গায় মুছলে "ফেরান"; প্যাড বোতামে pointer capture (সিলেক্ট থাকে); বোল্ড বন্ধ করা যায়; দুই কলামে পাতা-ভাঙার দাগ নয়; খালি প্রশ্নপত্র সংরক্ষণ বন্ধ; CQ ৪ অংশ ১/২/৩/৪; থামান-এর পর ১.২ সে. তৈরি বন্ধ; মিশ্র বন্ধে বাংলা সংখ্যা (bnDigits); শ্রেণি/বিষয় না থাকলে সতর্কতা; উত্তরহীন MCQ সতর্কতা; ব্যাংক সার্চে ২৫=25; JSON ইমপোর্টে ডুপ্লিকেট বাদ; এডমিনে মুছতে Confirm (useAsk), useMore রিসেট, তারিখ/টোকেন বাংলা।
- অনুমোদিত নতুন ফিচার (চলছে): সেট ক/খ/গ/ঘ, শুধু উত্তরমালা, কপি+নাম বদল, ব্যাংক থেকে অটো প্রশ্নপত্র, ফোনে শেয়ার, OMR, "যেকোনো N টির", এডমিন মনোযোগ অংশ, পাসওয়ার্ড জেনারেট, সব প্রশ্নে ফিল্টার, AI পেজ দুই ভাগ, Kalpurush/SolaimanLipi/Nikosh ফন্ট।

## Round 3 — new features (2026-12-18)
- Paper: sets ক/খ/গ/ঘ (MCQ order + options shuffled, options like "ক ও খ"/"i ও ii"/"সবগুলো" keep order; answer follows its option) — `client/src/lib/sets.ts` + tests.
- Paper: "শুধু উত্তরমালা" view (screen, print, PDF, Word, text); MCQ key in Word now four per row like the screen.
- Paper: OMR answer sheet view (name/class/subject, set bubbles, 6-digit roll, ক–ঘ per MCQ); print/PDF only.
- Paper: auto paper from the bank (class/subject/chapters, count + difficulty per type, mine ± shared; new paper or add).
- Paper: "যেকোনো N টির উত্তর দাও" per section (settings); full marks count only N.
- Saved list: rename + "copy as new". Empty paper offers auto paper.
- Phones: "শেয়ার" button sends the PDF to WhatsApp/Messenger/Drive (Web Share API, shown only where supported).
- Admin: "মনোযোগ দরকার" box (no model on, auto-switched-off models, new feedback, 3+ failures today); password generator + copy login details; subject/class/type filters on all questions; AI usage split into model report | log with "failed only".
- Fonts: Kalpurush, SolaimanLipi (regular+bold) served from client/public/fonts (source fonts.maateen.me). Nikosh copy failed the browser font check, so it is still "if installed".
- Real DB backed up to data/backup/questionlens-2026-12-18-before-update.db before restart (qkey migration ran: 139 rows, unique).

## Round 4 — accounts, plans, board patterns, slides (2026-12-18)
- Self sign-up (name, username, password, mobile, institution, email); log in with username or email; admin can close sign-ups.
- Forgot password by email (Gmail App Password set in admin › Subscriptions › settings, stored encrypted); reset tokens hashed, 1 h, one use; all sessions end on reset. Link also on the admin login.
- Account page: edit profile, auto-share switch (on by default), change password (other devices logged out), log out everywhere, delete account (questions move to the admin, shared).
- Plans: free (3 AI uses/day incl. slides/assignments, 5 pictures/day, 1 saved paper — site defaults set by admin, plus per-teacher overrides in the user form); paid 1/6/12 months via bKash/Nagad + TrxID, admin approves; unlimited. Existing teachers set to unlimited. Teachers can ask for a higher free limit; admin sees it in "needs attention".
- One teacher action = one AI use (job id), even when split into many AI calls.
- AI questions save to the bank by themselves (auto-share), without double-counting the self-learning.
- Create › Board pattern: class 1–12 / SSC / HSC presets (approximate) or custom rows; "answer any N", full marks and time set on the new paper.
- Create › Slides / assignment from a topic: editable on screen; slides → PowerPoint (pptxgenjs), assignment → Word / print-PDF.
- New deps: nodemailer 10, pptxgenjs 4 (image-size overridden to ^2.4.0); npm audit clean.
- Backup before this: data/backup/questionlens-2026-12-18-before-accounts.db

## Round 5 — done (2026-12-19)
Remaining (tick when done and tested):
- [x] Email check on sign-up (6-digit code by email; AI blocked until checked, login allowed); "password changed" email; admin's own email check. Needs Gmail set in admin.
  - Done: 6-digit code (15 min, 5 tries, 1/min), code also sent on sign-up and email change; AI blocked (403) for unconfirmed teachers only while Gmail is set; banner on Create, Account, admin dashboard; "password changed" email on change/reset; old accounts count as confirmed. Tested on a throwaway DB, then with real Gmail (2026-12-19): sign-up code, verify, forgot-password, one-time reset link, password-changed mail all reached a second Gmail inbox (not spam). Mails are English first, then Bangla; logo drawn in HTML. Owner checked them by eye: OK. site_url still empty (site not online yet) — set it when the site goes online.
- [x] OMR in the board (SSC/Dakhil) style: roll, registration, subject code, set code bubbles, signatures; paper header (institution, exam, class, subject) on top.
  - Done: red (board) or black ink setting; logo, institution, address, exam, class, subject, time, full marks on top; roll 6, registration 10, subject code 3 (pre-filled from header), set code (pre-filled); fill rules; answers in blocks of 10; signature boxes; corner marks. print-color-adjust added so colours print. PDF made OK (200 KB) but its colours not checked by eye.
- [x] Text colour / bold / highlight on any selected words (paper, slides, assignment), kept in Word/PDF.
  - Paper: done (select words while editing → colour palette + any colour, highlight, bold, italic, underline, clear; shows on screen/print/PDF and in Word; plain in .txt). Stored as ⟦c=#hex;h=#hex;b;i;u⟧…⟦/⟧ (client/src/lib/rich.ts). Slides/assignment: done too (same tools above the preview; colours go into PowerPoint and Word).
- [x] Slides/assignment like Canva: 6–8 themes, AI picks a layout per slide (title, two columns, table, steps, compare); questions before making (count, class, language, short/detailed, cover info, tables/charts).
  - Done: 8 themes (client/src/lib/docThemes.ts); AI picks layout per part: bullets, highlight (definition/key idea), steps, compare, two_column, table (shared/types.ts DOC_SCHEMA, server/ai/prompt.ts). Questions before making: class, subject, count, language bn/en, short/detailed, include (examples, assessment, homework, table, references, thank-you slide), theme, cover info (name, roll, section, due date). On-screen preview looks like the file. PowerPoint and Word follow theme + layout; Word has a cover page. Tested: unit tests for every layout in both files; one real AI run (Gemini) gave varied layouts. NOT tested: opening the .pptx/.docx in PowerPoint/Word by eye; "charts" not added (tables only).
Done in an earlier round already: paper toolbar wraps on phones; forgot-password link by email (not yet tried with a real Gmail).

## Round 6 — subscription page, packages, credits, security audit (2026-12-19)
- Done: subscription page in the menu; limit packages (1/6/12 months) and credits, set by the admin, bought by bKash/Nagad TrxID.
- Done: 4-agent audit (security, bugs, QA, UI/UX). Reports in `reports/` (kept off GitHub).
- Done, security: PDF browser locked to this server; reset links only to `site_url` (or localhost); AI use and credits booked before the call; input, hourly and parallel caps; learning only from real AI output, teacher fixes wait for admin; TrxID registry kept forever; packages kept when removed; email change needs password; small default body limit; CSP, Permissions-Policy, HSTS on HTTPS; login timing and per-account lockout; housekeeping of old sessions. Re-attacked on a throwaway server: all blocked. 8 new server tests (80 total).
- NOT done: non-security bugs from `reports/bugs-and-updates.md`; UI/UX suggestions; `site_url` still empty (forgot-password mail only works from localhost until set); deploy needs `QL_TRUST_PROXY`, `QL_HTTPS=1` and HTTPS.
