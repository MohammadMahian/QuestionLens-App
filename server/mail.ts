// Sends email through the admin's Gmail account (an App Password, stored encrypted).
import nodemailer from 'nodemailer'
import { getSetting } from './db.ts'
import { decrypt } from './auth.ts'

export const mailReady = () => !!(getSetting('mail_user') && getSetting('mail_pass'))

export async function sendMail(to: string, subject: string, text: string, html: string) {
  const user = getSetting('mail_user') ?? ''
  const pass = decrypt(getSetting('mail_pass') ?? '')
  if (!user || !pass) throw new Error('mail_not_set')
  const t = nodemailer.createTransport({ host: 'smtp.gmail.com', port: 465, secure: true, auth: { user, pass } })
  const from = `"${(getSetting('mail_from') || 'QuestionLens').replace(/["\r\n]/g, '')}" <${user}>`
  await t.sendMail({ from, to, subject, text, html })
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

export function resetMail(name: string, link: string) {
  const text = `${name},\n\nQuestionLens-এ আপনার পাসওয়ার্ড বদলাতে নিচের লিংকে যান (১ ঘণ্টা কাজ করবে):\n${link}\n\nআপনি অনুরোধ না করলে এই ইমেইল উপেক্ষা করুন — পাসওয়ার্ড বদলাবে না।`
  const html = `<div style="font-family:sans-serif;font-size:15px;line-height:1.6">
<p>${esc(name)},</p>
<p>QuestionLens-এ আপনার পাসওয়ার্ড বদলাতে নিচের বোতামে চাপুন। লিংকটি ১ ঘণ্টা কাজ করবে।</p>
<p><a href="${esc(link)}" style="display:inline-block;background:#4f46e5;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">নতুন পাসওয়ার্ড দিন</a></p>
<p style="color:#64748b;font-size:13px">আপনি অনুরোধ না করলে এই ইমেইল উপেক্ষা করুন — পাসওয়ার্ড বদলাবে না।</p></div>`
  return { text, html }
}
