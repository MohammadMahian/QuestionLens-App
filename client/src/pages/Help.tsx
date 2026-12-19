import { Sparkles, Library, FileText, Lightbulb } from 'lucide-react'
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
    { icon: <Library className="size-5" />, title: t('২. প্রশ্ন ব্যাংক', '2. Question bank'), body: [
      t('"আমার" অংশে শুধু আপনার প্রশ্ন, "শেয়ার করা" অংশে অন্য শিক্ষকদের শেয়ার করা প্রশ্নও দেখা যায়।', '"Mine" shows only your questions; "Shared" also shows questions other teachers shared.'),
      t('ফিল্টার করে প্রশ্ন বাছাই করুন, তারপর "প্রশ্নপত্রে যোগ" চাপুন।', 'Filter, select questions, then press "Add to paper".'),
      t('JSON দিয়ে প্রশ্ন ব্যাকআপ রাখুন বা অন্য কম্পিউটারে নিন।', 'Use JSON to back up questions or move them to another computer.'),
    ] },
    { icon: <FileText className="size-5" />, title: t('৩. প্রশ্নপত্র', '3. Question paper'), body: [
      t('"বোর্ড" ফরমেট SSC/HSC-এর মতো, "স্কুল" ফরমেটে লোগোসহ প্রতিষ্ঠানের নাম থাকে।', '"Board" looks like SSC/HSC papers; "School" has the institution name with a logo.'),
      t('প্রশ্নপত্রের যেকোনো লেখায় দুইবার ক্লিক (মোবাইলে দুইবার ট্যাপ) করে বদলান। একবার ক্লিক/ট্যাপ করলে শুধু সেই অংশের ফন্ট বদলানো ও সরানো যায়; খালি জায়গায় ক্লিক করলে পুরো প্রশ্নপত্রের ফন্ট বদলাবে। মোবাইলে পুরো পাতা ছোট করে দেখায় — দুই আঙুলে বড় করে দেখুন।', 'Double-click (double-tap on a phone) any text on the paper to change it. A single click or tap selects that part to change its font or move it; click empty space to change the font of the whole paper. On a phone the whole page is shown small: pinch to zoom.'),
      t('ভগ্নাংশ লিখতে ৩/৪ বা {x+1}/{x-1} লিখুন — নিজে থেকেই উপর-নিচে সাজানো ভগ্নাংশ হবে।', 'Type 3/4 or {x+1}/{x-1} for a fraction — it becomes a stacked fraction by itself.'),
      t('গণিত, পদার্থ, রসায়ন ইত্যাদিতে সমীকরণের সংখ্যা ইংরেজিতে (বোর্ডের মতো) দেখায়; প্রশ্ন নম্বর বাংলায় থাকে।', 'In maths, physics, chemistry and similar subjects, equations use English digits (as on board papers); question numbers stay Bangla.'),
      t('প্রিন্ট, PDF, Word, স্লাইড বা টেক্সট হিসেবে নামান। Word ফাইলেও SutonnyMJ ও ভগ্নাংশ ঠিক থাকে।', 'Export as Print, PDF, Word, slides or text. The Word file keeps SutonnyMJ and fractions.'),
    ] },
  ]
  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div>
        <h1 className="text-2xl font-bold">{t('কীভাবে ব্যবহার করবেন', 'How to use')}</h1>
        <p className="text-slate-500">{t('তিনটি ধাপে পুরো কাজ।', 'The whole workflow in three steps.')}</p>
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
