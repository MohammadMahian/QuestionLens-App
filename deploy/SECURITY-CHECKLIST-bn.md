# লাইভ করার আগে নিরাপত্তা চেকলিস্ট + বিপদে কী করবেন

সাইট সবার জন্য খোলার আগে প্রতিটি বাক্সে টিক দিন। কোনোটা বাকি থাকলে খুলবেন না।
বিস্তারিত ধাপ: [README-bn.md](README-bn.md)। AI কী: [API-KEY-SECURITY-bn.md](API-KEY-SECURITY-bn.md)।

## ১. সার্ভার (VPS)
- [ ] Ubuntu 24.04 LTS, `apt full-upgrade` করা, সময় অঞ্চল Asia/Dhaka।
- [ ] `deploy` ইউজার দিয়ে কাজ; root দিয়ে SSH লগইন বন্ধ (`ssh root@…` ব্যর্থ হয়)।
- [ ] SSH শুধু কী দিয়ে; পাসওয়ার্ড লগইন বন্ধ (`sudo sshd -T | grep -i passwordauthentication` → `no`)।
- [ ] ufw চালু: শুধু 22 (limit), 80, 443। `sudo ufw status` দেখুন। 8787 বাইরে থেকে বন্ধ।
- [ ] বাইরে থেকে পরীক্ষা (নিজের কম্পিউটারে): `curl -m 5 http://<VPS-IP>:8787` → সংযোগ হয় না।
- [ ] fail2ban চালু (`sudo fail2ban-client status sshd`)।
- [ ] unattended-upgrades চালু।
- [ ] VPS কোম্পানির প্যানেলে 2FA আর স্ন্যাপশট ব্যাকআপ চালু।

## ২. অ্যাপ
- [ ] `/etc/questionlens/questionlens.env`: মালিক root, অনুমতি 600 (`sudo ls -l /etc/questionlens`)।
- [ ] `QL_SECRET` নতুন বানানো (`openssl rand -base64 48`), অফলাইনে রাখা, git-এ নেই।
- [ ] `QL_TRUST_PROXY=2` (Cloudflare + Caddy), `QL_HTTPS=1`, `QL_SITE_URL` ঠিক।
- [ ] `data/` ফোল্ডার: মালিক `questionlens`, অনুমতি 700।
- [ ] অ্যাপ systemd দিয়ে `questionlens` ইউজারে চলে (`ps -o user= -C node` → `questionlens`)।
- [ ] লগে "behind a proxy" সতর্কতা নেই (`journalctl -u questionlens | grep -i proxy`)।
- [ ] `git status` পরিষ্কার; রিপোতে কোনো `.env`, কী বা ডাটাবেস নেই।

## ৩. HTTPS ও Cloudflare
- [ ] DNS রেকর্ড Proxied (কমলা মেঘ)।
- [ ] SSL/TLS মোড **Full (strict)**; Origin সার্টিফিকেট Caddy-তে বসানো।
- [ ] Always Use HTTPS, Minimum TLS 1.2।
- [ ] WAF Managed rules চালু; Bot Fight Mode চালু।
- [ ] Rate limiting rule: `/api/login`, `/api/signup`, `/api/password/forgot`, `/api/ai/run`।
- [ ] Cache rule: `/api/*` bypass।
- [ ] Rocket Loader আর Email Obfuscation বন্ধ।
- [ ] (ঐচ্ছিক, সুপারিশ) 80/443 শুধু Cloudflare IP (`ufw-cloudflare.sh`) বা Authenticated Origin Pulls।
- [ ] https://securityheaders.com আর https://www.ssllabs.com/ssltest/ -এ ডোমেইন পরীক্ষা: A বা তার ভালো।

## ৪. অ্যাডমিন
- [ ] অ্যাডমিন বানানো হয়েছে SSH টানেল দিয়ে, সাইট খোলার আগে।
- [ ] অ্যাডমিন ইউজারনেম অনুমান-কঠিন, পাসওয়ার্ড ১৬+ অক্ষর।
- [ ] অ্যাডমিনে **2FA** চালু, ব্যাকআপ কোড নিরাপদে রাখা।
- [ ] `site_url` = `https://আপনার-ডোমেইন`।
- [ ] ইমেইল (Gmail App Password) সেট, টেস্ট মেইল পৌঁছায়।
- [ ] টেস্ট শিক্ষক অ্যাকাউন্টে: সাইন-আপ, ইমেইল কোড, পাসওয়ার্ড ভুলে যাওয়া, প্রশ্ন বানানো, PDF — সব চলে।

## ৫. AI কী
- [ ] প্রতিটি কোম্পানিতে আলাদা লাইভ কী, রেস্ট্রিকশন, বাজেট/ক্রেডিট সীমা, সতর্কতা ইমেইল ([API-KEY-SECURITY-bn.md](API-KEY-SECURITY-bn.md))।
- [ ] Gemini কী শুধু Generative Language API আর VPS-এর IP-তে সীমিত।
- [ ] অ্যাপে প্রতিটি মডেলের মিনিটে কল (RPM) কোম্পানির কোটার নিচে।
- [ ] ৯০ দিনের রোটেশন রিমাইন্ডার ক্যালেন্ডারে।

## ৬. ব্যাকআপ
- [ ] `questionlens-backup.timer` চালু (`systemctl list-timers | grep questionlens`)।
- [ ] age প্রাইভেট কী সার্ভারে নেই; পাসওয়ার্ড ম্যানেজার + USB-তে আছে।
- [ ] অন্তত একটি ব্যাকআপ সার্ভারের বাইরে (R2/B2) যায়।
- [ ] **রিস্টোর ড্রিল সফল** (`restore.sh --check`)। ক্যালেন্ডারে মাসিক রিমাইন্ডার।
- [ ] `QL_SECRET` অফলাইনে আছে, অন্য কেউ জানে না।

## ৭. নজরদারি
- [ ] UptimeRobot/Better Stack মনিটর `https://আপনার-ডোমেইন/api/setup`, সতর্কতা মোবাইলে।
- [ ] AI কোম্পানির বাজেট সতর্কতা ইমেইল আসে (একবার টেস্ট করে দেখুন)।
- [ ] সপ্তাহে একবার: অ্যাডমিন AI লগ, কোম্পানির Usage, `journalctl -u questionlens -p err --since "7 days ago"`।

---

# বিপদ হলে: ছোট পরিকল্পনা

সব ক্ষেত্রে আগে **শান্ত থাকুন, সময় আর কী করলেন লিখে রাখুন** (পরে কারণ খুঁজতে কাজে লাগে)।

## ক) AI কী ফাঁস হয়েছে (বা অচেনা খরচ)
1. কোম্পানির সাইটে ঐ কী **এখনই Revoke/Delete**।
2. নতুন কী বানান (একই সীমা/রেস্ট্রিকশন), অ্যাডমিনে বসান, টেস্ট করুন।
3. কোম্পানির Usage-এ খরচ দেখুন, স্ক্রিনশট রাখুন। বড় অচেনা খরচ হলে সাপোর্টে জানান।
4. কীভাবে ফাঁস হলো খুঁজুন (নিচের খ বা গ হতে পারে)।

## খ) অ্যাডমিন অ্যাকাউন্ট দখল হয়েছে (বা সন্দেহ)
1. সম্ভব হলে অ্যাডমিনে ঢুকে **পাসওয়ার্ড বদলান** আর "সব ডিভাইস থেকে লগআউট" দিন।
2. ঢুকতে না পারলে VPS-এ পাসওয়ার্ড রিসেট ([README-bn.md](README-bn.md) ধাপ ১৬-এর `reset-admin`)।
3. 2FA আবার সেট করুন (নতুন QR)।
4. **সব AI কী** কোম্পানির সাইটে revoke করে নতুন দিন (অ্যাডমিন যা দেখতে/বদলাতে পারে সব ধরে নিন ফাঁস)।
5. Gmail App Password আর পেমেন্ট সেটিং বদলান।
6. অ্যাডমিন প্যানেলে ইউজার, প্ল্যান, পেমেন্ট, AI প্রোভাইডারে অচেনা পরিবর্তন খুঁজুন।
   দরকার হলে আগের দিনের ব্যাকআপের সাথে মিলিয়ে দেখুন (`restore.sh --check`)।
7. Caddy লগে অ্যাডমিন লগইন কোন IP থেকে হয়েছে দেখুন:
   `sudo grep '/api/login' /var/log/caddy/questionlens-access.log | tail -50`

## গ) ডাটাবেস বা সার্ভার ফাঁস হয়েছে (বা সন্দেহ)
1. সাইটে সাময়িক নোটিশ / Cloudflare **Under Attack mode**। দরকারে `sudo systemctl stop questionlens`।
2. VPS কোম্পানির প্যানেল থেকে একটি স্ন্যাপশট নিন (প্রমাণ রাখতে)।
3. **সব AI কী revoke** করে নতুন দিন। নতুন `QL_SECRET` দিন (তারপর সব কী আবার দিতে হবে)।
4. সবার লগইন বাতিল করুন (সবাইকে আবার লগইন করতে হবে), তারপর অ্যাডমিন পাসওয়ার্ড বদলান:
   ```bash
   sudo -u questionlens sqlite3 /srv/questionlens/app/data/questionlens.db 'DELETE FROM sessions;'
   ```
   সার্ভারে কেউ ঢুকে থাকলে নতুন VPS বানিয়ে ব্যাকআপ থেকে রিস্টোর করাই নিরাপদ।
5. SSH কী, `deploy` পাসওয়ার্ড, GitHub deploy key, Cloudflare/VPS কোম্পানির পাসওয়ার্ড — সব বদলান।
6. শিক্ষকদের জানান: পাসওয়ার্ড বদলাতে বলুন (পাসওয়ার্ড scrypt দিয়ে হ্যাশ করা, তবু সাবধানতা)।
   বাংলাদেশের আইন অনুযায়ী ব্যক্তিগত তথ্য ফাঁসের কথা জানানো দরকার হতে পারে।
7. কীভাবে ঢুকেছে খুঁজে বন্ধ না করা পর্যন্ত পুরোনো সার্ভার আবার চালু করবেন না।

## ঘ) সাইট বন্ধ / খুলছে না
1. নিজের ফোনের ডাটা দিয়ে সাইট খুলে দেখুন (শুধু আপনার নেট সমস্যা কি না)।
2. Cloudflare-এর এরর নম্বর দেখুন: 502/521/524/526 → [README-bn.md](README-bn.md)-এর "সমস্যা হলে" টেবিল।
3. VPS-এ:
   ```bash
   systemctl status questionlens caddy --no-pager
   journalctl -u questionlens -n 100 --no-pager
   df -h; free -h
   curl -fsS http://127.0.0.1:8787/api/setup
   ```
4. শুধু অ্যাপ আটকে থাকলে: `sudo systemctl restart questionlens`।
5. ডিস্ক ভরা: পুরোনো লগ মুছুন (`sudo journalctl --vacuum-size=300M`)।
6. RAM শেষ (লগে "Killed"/OOM): `MemoryMax` আর VPS-এর RAM দেখুন, দরকারে VPS বড় করুন।
7. ডাটাবেস নষ্ট (লগে "malformed"/"corrupt"): শেষ ভালো ব্যাকআপ থেকে `restore.sh` চালান।
8. VPS-ই না চললে: কোম্পানির প্যানেল থেকে রিবুট; না হলে নতুন VPS + ব্যাকআপ রিস্টোর (একই `QL_SECRET`)।
