import { Sparkles, Library, FileText, Lightbulb, Layers, Presentation, Crown } from 'lucide-react'
import type { ReactNode } from 'react'
import { useT } from '../store/ui.ts'
import { Card } from '../components/ui.tsx'

export function HelpPage() {
  const t = useT()
  const steps: { icon: ReactNode; title: string; body: string[] }[] = [
    { icon: <Sparkles className="size-5" />, title: t('১. প্রশ্ন তৈরি', '1. Create Question'), body: [
      t('"বিষয় থেকে": শ্রেণি, বিষয়, অধ্যায় আর প্রশ্নের ধরন দিন।', '"From topic": give the class, subject, chapter and question type.'),
      t('"ছবি বিশ্লেষণ": গাইড বা বইয়ের অনেকগুলো পাতার ছবি দিন — AI সেগুলো বুঝে নতুন প্রশ্ন বানাবে, হুবহু কপি করবে না।', '"Analyze photos": add photos of many guide or book pages — the AI writes new questions from them, without copying.'),
      t('সহজ, মধ্যম ও কঠিন — প্রতিটির কয়টি প্রশ্ন চান তা আলাদা করে দিন। ফলাফলও তিন ভাগে দেখাবে।', 'Set how many easy, medium and hard questions you want. Results are shown in the same three groups.'),
      t('AI-এর প্রশ্ন আপনি ঠিক করে সংরক্ষণ করলে AI পরে সেভাবে লিখতে শেখে।', 'When you correct an AI question and save it, the AI learns to write that way.'),
    ] },
    { icon: <Layers className="size-5" />, title: t('২. বোর্ড প্যাটার্ন', '2. Board pattern'), body: [
      t('"প্রশ্ন তৈরি" পাতায় "বোর্ড প্যাটার্ন" বাছুন। ক্লাস টেস্ট, অর্ধবার্ষিক বা বার্ষিক পরীক্ষার মতো তৈরি নমুনা থেকে একটি নিন, অথবা নিজের মতো সাজান।', 'On the Create page choose "Board pattern". Pick a ready pattern (class test, half-yearly, yearly) or set up your own.'),
      t('এক ক্লিকে পুরো প্রশ্নপত্রের সব প্রশ্ন তৈরি হয়; এটি একবার AI ব্যবহার হিসেবে গোনা হয়।', 'One click makes every question for the whole paper; it counts as one AI use.'),
      t('"প্রশ্নপত্র বানান" চাপলে পূর্ণমান, সময় আর "যেকোনো N টির উত্তর দাও" বসানো প্রশ্নপত্র খুলবে।', '"Make paper" opens a paper with full marks, time and "answer any N" already set.'),
    ] },
    { icon: <Presentation className="size-5" />, title: t('৩. স্লাইড ও অ্যাসাইনমেন্ট', '3. Slides and assignments'), body: [
      t('"স্লাইড / অ্যাসাইনমেন্ট" বাছুন, টপিক লিখুন। AI ক্লাসের স্লাইড (শিক্ষকের নোটসহ) বা কভার পেজসহ অ্যাসাইনমেন্ট বানাবে।', 'Choose "Slides / Assignment" and write a topic. The AI makes class slides (with teacher notes) or an assignment with a cover page.'),
      t('ডিজাইন বা থিম বেছে PowerPoint, Word বা PDF হিসেবে নামান।', 'Pick a design or theme and download as PowerPoint, Word or PDF.'),
    ] },
    { icon: <Library className="size-5" />, title: t('৪. প্রশ্ন ব্যাংক', '4. Question bank'), body: [
      t('"আমার" অংশে শুধু আপনার প্রশ্ন, "শেয়ার করা" অংশে অন্য শিক্ষকদের শেয়ার করা প্রশ্নও দেখা যায়।', '"Mine" shows only your questions; "Shared" also shows questions other teachers shared.'),
      t('ফিল্টার করে প্রশ্ন বাছাই করুন, তারপর "প্রশ্নপত্রে যোগ" চাপুন।', 'Filter, select questions, then press "Add to paper".'),
      t('JSON দিয়ে প্রশ্ন ব্যাকআপ রাখুন বা অন্য কম্পিউটারে নিন।', 'Use JSON to back up questions or move them to another computer.'),
    ] },
    { icon: <FileText className="size-5" />, title: t('৫. প্রশ্নপত্র', '5. Question paper'), body: [
      t('"বোর্ড" ফরমেট SSC/HSC-এর মতো, "স্কুল" ফরমেটে লোগোসহ প্রতিষ্ঠানের নাম থাকে।', '"Board" looks like SSC/HSC papers; "School" has the institution name with a logo.'),
      t('প্রশ্নপত্রের যেকোনো লেখায় দুইবার ক্লিক (মোবাইলে দুইবার ট্যাপ) করে বদলান। একবার ক্লিক/ট্যাপ করলে শুধু সেই অংশের ফন্ট বদলানো ও সরানো যায়; খালি জায়গায় ক্লিক করলে পুরো প্রশ্নপত্রের ফন্ট বদলাবে। মোবাইলে পুরো পাতা ছোট করে দেখায় — দুই আঙুলে বড় করে দেখুন।', 'Double-click (double-tap on a phone) any text on the paper to change it. A single click or tap selects that part to change its font or move it; click empty space to change the font of the whole paper. On a phone the whole page is shown small: pinch to zoom.'),
      t('ভগ্নাংশ লিখতে ৩/৪ বা {x+1}/{x-1} লিখুন — নিজে থেকেই উপর-নিচে সাজানো ভগ্নাংশ হবে।', 'Type 3/4 or {x+1}/{x-1} for a fraction — it becomes a stacked fraction by itself.'),
      t('গণিত, পদার্থ, রসায়ন ইত্যাদিতে সমীকরণের সংখ্যা ইংরেজিতে (বোর্ডের মতো) দেখায়; প্রশ্ন নম্বর বাংলায় থাকে।', 'In maths, physics, chemistry and similar subjects, equations use English digits (as on board papers); question numbers stay Bangla.'),
      t('প্রিন্ট, PDF, Word, স্লাইড বা টেক্সট হিসেবে নামান। Word ফাইলেও SutonnyMJ ও ভগ্নাংশ ঠিক থাকে।', 'Export as Print, PDF, Word, slides or text. The Word file keeps SutonnyMJ and fractions.'),
      t('MCQ-এর জন্য OMR শিট আর উত্তরপত্রও নামানো যায়।', 'You can also download an OMR sheet and the answer key for MCQs.'),
    ] },
    { icon: <Crown className="size-5" />, title: t('৬. সাবস্ক্রিপশন, প্যাকেজ ও ক্রেডিট', '6. Subscription, packages and credits'), body: [
      t('ফ্রি প্ল্যানে দিনে কয়েকবার AI, কয়েকটি ছবি আর সীমিত প্রশ্নপত্র সংরক্ষণ করা যায়। দিনের হিসাব রাত ১২টায় (বাংলাদেশ সময়) নতুন হয়।', 'The free plan allows a few AI uses and pictures a day and a few saved papers. The day resets at midnight, Bangladesh time.'),
      t('লিমিট প্যাকেজ: ১, ৬ বা ১২ মাসের জন্য বেশি দৈনিক লিমিট। আনলিমিটেড: যত খুশি ব্যবহার।', 'Limit package: higher daily limits for 1, 6 or 12 months. Unlimited: use as much as you like.'),
      t('ক্রেডিট: একবার কিনলে মেয়াদ শেষ হয় না। দিনের লিমিট শেষ হলে তবেই খরচ হয়: ১ বার AI বা ১টি ছবি = ১ ক্রেডিট।', 'Credits never expire. They are spent only after the day\'s limit: 1 AI use or 1 picture = 1 credit.'),
      t('"সাবস্ক্রিপশন" পাতা থেকে bKash/Nagad/Upay-এ টাকা পাঠিয়ে TrxID দিন। অ্যাডমিন যাচাই করলেই চালু হবে।', 'On the Subscription page, pay by bKash, Nagad or Upay and enter the TrxID. It starts once the admin checks it.'),
    ] },
  ]
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold">{t('কীভাবে ব্যবহার করবেন', 'How to use')}</h1>
        <p className="text-slate-500">{t('প্রশ্ন বানানো থেকে প্রশ্নপত্র নামানো পর্যন্ত সব কাজ।', 'Everything from making questions to downloading the paper.')}</p>
      </div>
      {steps.map((s) => (
        <Card key={s.title}>
          <div className="flex gap-4 p-5">
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-brand-50 text-brand-600 dark:bg-brand-500/15">{s.icon}</span>
            <div>
              <h2 className="mb-2 font-semibold">{s.title}</h2>
              <ul className="list-disc space-y-1 pl-5 text-slate-600 dark:text-slate-300">{s.body.map((b) => <li key={b}>{b}</li>)}</ul>
            </div>
          </div>
        </Card>
      ))}
      <Card>
        <div className="flex gap-3 p-5 text-sm text-slate-600 dark:text-slate-300">
          <Lightbulb className="size-5 shrink-0 text-amber-500" />
          <p>{t('ভালো ফলের জন্য: আলোতে সোজা করে ছবি তুলুন, একটি ছবিতে একটি পাতা রাখুন, আর ঝাপসা বা অন্ধকার ছবি না দিয়ে আবার তুলুন।', 'For best results: photograph pages straight in good light, one page per photo, and retake blurry or dark photos.')}</p>
        </div>
      </Card>
    </div>
  )
}
