# QuestionLens অনলাইনে চালু করার গাইড (VPS + Cloudflare)

এই গাইড ধাপে ধাপে মেনে চললে সাইট নিরাপদে অনলাইনে চালু হবে।
প্রতিটি কমান্ড কপি করে VPS-এর টার্মিনালে চালান।
`questionlens.example.com` আর `আপনার-ডোমেইন` যেখানে আছে, সেখানে আপনার আসল ডোমেইন দিন। `<VPS-IP>`-এর জায়গায় VPS-এর IP।

আরও দুটি ফাইল সাথে পড়ুন:
- [API-KEY-SECURITY-bn.md](API-KEY-SECURITY-bn.md) — পেইড AI কী (Gemini, OpenAI, OpenRouter) নিরাপদ রাখার নিয়ম।
- [SECURITY-CHECKLIST-bn.md](SECURITY-CHECKLIST-bn.md) — লাইভ করার আগে টিক দেওয়ার তালিকা আর বিপদে কী করবেন।

## এক নজরে গঠন

```
শিক্ষক (ব্রাউজার)
   │ HTTPS
   ▼
Cloudflare  (DDoS সুরক্ষা, WAF, রেট লিমিট, আসল IP লুকানো)
   │ HTTPS (Origin সার্টিফিকেট, Full strict)
   ▼
VPS: Caddy :443  (রিভার্স প্রক্সি, নিরাপত্তা হেডার, বডি সীমা)
   │ http://127.0.0.1:8787  (বাইরে থেকে বন্ধ)
   ▼
Node সার্ভার (systemd, আলাদা ইউজার "questionlens", শুধু data/ ফোল্ডারে লিখতে পারে)
   │
   ▼
data/questionlens.db (SQLite)  ──►  রোজ এনক্রিপ্টেড ব্যাকআপ (০৩:৩০)
```

ফোল্ডার:
- কোড: `/srv/questionlens/app` (মালিক `deploy` ইউজার; অ্যাপ শুধু পড়তে পারে)
- ডাটা: `/srv/questionlens/app/data` (মালিক `questionlens`, অনুমতি 700)
- গোপন সেটিং: `/etc/questionlens/questionlens.env` (মালিক root, অনুমতি 600)
- ব্যাকআপ: `/var/backups/questionlens`

---

## ১. VPS কেনা

1. যেকোনো ভালো কোম্পানি (যেমন DigitalOcean, Vultr, Hetzner, Linode, Contabo) থেকে VPS নিন।
2. সাইজ: **2–4 vCPU, 4–8 GB RAM, 60 GB+ SSD**। শুরুতে 2 vCPU / 4 GB যথেষ্ট।
3. রিজিয়ন: **Singapore** (বাংলাদেশ থেকে কাছে, দ্রুত)।
4. অপারেটিং সিস্টেম: **Ubuntu 24.04 LTS, x86_64 (amd64)**। ARM নেবেন না: PDF-এর জন্য Google Chrome ARM-এ চলে না।
5. কেনার সময় নিজের কম্পিউটারের **SSH public key** যোগ করুন। কী না থাকলে নিজের কম্পিউটারে বানান:
   ```bash
   ssh-keygen -t ed25519 -C "questionlens-vps"
   ```
   তারপর `~/.ssh/id_ed25519.pub` ফাইলের লেখা VPS কোম্পানির প্যানেলে দিন। (`id_ed25519` ফাইলটি কাউকে দেবেন না।)
6. কোম্পানির প্যানেলে **অটো ব্যাকআপ / স্ন্যাপশট** চালু করুন (মাসে কয়েক ডলার, পুরো সার্ভার ফেরত আনা যায়)।
7. VPS-এর **পাবলিক IPv4** (আর IPv6 থাকলে সেটাও) লিখে রাখুন।

## ২. Cloudflare-এ ডোমেইন

1. cloudflare.com-এ ফ্রি অ্যাকাউন্ট খুলুন। অ্যাকাউন্টে **2FA** চালু করুন।
2. ডোমেইন যোগ করুন। Cloudflare যে দুটি nameserver দেবে, ডোমেইন কেনার জায়গায় সেগুলো বসান।
3. DNS → Records:
   - `A` রেকর্ড: নাম `@` (বা `questionlens`), মান = VPS-এর IPv4।
   - IPv6 থাকলে `AAAA` রেকর্ডও দিন।
   - **এখন Proxy status = DNS only (ধূসর মেঘ)** রাখুন। ধাপ ১৮-এ কমলা করবেন।
4. বাকি Cloudflare সেটিং ধাপ ১৮-এ।

## ৩. প্রথম লগইন ও আপডেট

নিজের কম্পিউটার থেকে:
```bash
ssh root@<VPS-IP>
```
VPS-এ:
```bash
apt update && apt -y full-upgrade
timedatectl set-timezone Asia/Dhaka
reboot
```

## ৪. আলাদা `deploy` ইউজার (root দিয়ে কাজ নয়)

```bash
ssh root@<VPS-IP>
adduser deploy                 # একটি শক্ত পাসওয়ার্ড দিন (sudo-র জন্য লাগবে), পাসওয়ার্ড ম্যানেজারে রাখুন
usermod -aG sudo deploy
mkdir -p /home/deploy/.ssh
cp /root/.ssh/authorized_keys /home/deploy/.ssh/
chown -R deploy:deploy /home/deploy/.ssh
chmod 700 /home/deploy/.ssh && chmod 600 /home/deploy/.ssh/authorized_keys
```
**নতুন একটি টার্মিনাল** খুলে পরীক্ষা করুন (পুরোনোটা বন্ধ করবেন না):
```bash
ssh deploy@<VPS-IP>
sudo whoami      # উত্তর: root
```

## ৫. SSH শক্ত করা: শুধু কী দিয়ে লগইন, root লগইন বন্ধ

Ubuntu 24.04-এ `/etc/ssh/sshd_config.d/` ফোল্ডারের ফাইল নামের ক্রমে পড়া হয়, আর **প্রথম মানটাই** কাজ করে।
কিছু VPS-এ `50-cloud-init.conf` পাসওয়ার্ড চালু রাখে। তাই আমাদের ফাইলের নাম `00-` দিয়ে শুরু।

```bash
sudo tee /etc/ssh/sshd_config.d/00-hardening.conf >/dev/null <<'EOF'
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
AuthenticationMethods publickey
AllowUsers deploy
MaxAuthTries 3
LoginGraceTime 30
X11Forwarding no
EOF
sudo sshd -t && sudo systemctl restart ssh
```
**নতুন টার্মিনালে** আবার `ssh deploy@<VPS-IP>` দিয়ে ঢুকে দেখুন। কাজ করলে তবেই পুরোনো টার্মিনাল বন্ধ করুন।
পরীক্ষা: `ssh root@<VPS-IP>` এখন ব্যর্থ হওয়া উচিত।

## ৬. ফায়ারওয়াল (ufw)

```bash
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw limit 22/tcp          # SSH: একই IP থেকে বারবার চেষ্টা আটকায়
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
sudo ufw status verbose
```
8787 পোর্ট খোলা **হবে না**। Node শুধু ভেতর থেকে (Caddy) পাওয়া যায়।

ঐচ্ছিক (Cloudflare চালু হওয়ার পর, ধাপ ১৮-এর শেষে): 80/443 শুধু Cloudflare-এর IP-র জন্য খোলা রাখতে
```bash
sudo bash /srv/questionlens/app/deploy/ufw-cloudflare.sh
```

## ৭. fail2ban (বারবার ভুল SSH চেষ্টা করলে IP ব্লক)

```bash
sudo apt install -y fail2ban
sudo tee /etc/fail2ban/jail.local >/dev/null <<'EOF'
[DEFAULT]
bantime = 1h
findtime = 10m
maxretry = 5
backend = systemd

[sshd]
enabled = true
EOF
sudo systemctl enable --now fail2ban
sudo fail2ban-client status sshd
```

## ৮. স্বয়ংক্রিয় নিরাপত্তা আপডেট, সোয়াপ

```bash
sudo apt install -y unattended-upgrades
sudo dpkg-reconfigure -plow unattended-upgrades     # "Yes" বাছুন
```
রাতে দরকার হলে নিজে রিবুট (ঐচ্ছিক):
```bash
echo 'Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "04:30";' | sudo tee /etc/apt/apt.conf.d/52questionlens-reboot
```
2 GB সোয়াপ (RAM হঠাৎ ফুরিয়ে সাইট পড়ে যাওয়া ঠেকায়):
```bash
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile
sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

## ৯. Node.js 26 (LTS)

```bash
curl -fsSL https://deb.nodesource.com/setup_26.x -o /tmp/nodesource_setup.sh
less /tmp/nodesource_setup.sh         # কী করবে দেখে নিন, q চেপে বের হন
sudo bash /tmp/nodesource_setup.sh
sudo apt install -y nodejs
node -v                               # v26.x দেখাবে
```
NodeSource রিপো যোগ হলো, তাই পরের Node নিরাপত্তা আপডেট `apt upgrade` দিয়েই আসবে।

## ১০. PDF বানানোর জন্য Google Chrome

Ubuntu 24.04-এর `chromium` হলো snap। snap systemd-এর নিরাপত্তা সেটিংয়ের সাথে চলে না। তাই Google Chrome (.deb) নিন:
```bash
wget -q -O /tmp/chrome.deb https://dl.google.com/linux/direct/google-chrome-stable_current_amd64.deb
sudo apt install -y /tmp/chrome.deb fonts-liberation fonts-noto-core
google-chrome --version
ls /etc/apparmor.d/ | grep -i chrome    # "chrome" প্রোফাইল থাকা উচিত (Chrome-এর স্যান্ডবক্সের জন্য)
```
Chrome নিজের apt রিপো যোগ করে, তাই এটাও নিজে আপডেট হবে।

## ১১. অন্যান্য টুল

```bash
sudo apt install -y git sqlite3 age curl
```
(`sqlite3` ব্যাকআপে, `age` ব্যাকআপ এনক্রিপ্ট করতে লাগে।)

## ১২. অ্যাপ ইউজার, কোড নামানো, বিল্ড

অ্যাপ চলবে আলাদা ইউজারে, যার লগইন নেই আর যে কোড বদলাতে পারে না:
```bash
sudo useradd --system --home /srv/questionlens --shell /usr/sbin/nologin questionlens
sudo mkdir -p /srv/questionlens
sudo chown deploy:deploy /srv/questionlens
```
রিপো প্রাইভেট হলে GitHub-এ **Deploy key (শুধু read)** দিন:
```bash
ssh-keygen -t ed25519 -f ~/.ssh/github_deploy -N "" -C "questionlens-vps-deploy"
cat ~/.ssh/github_deploy.pub
```
GitHub → রিপো → Settings → Deploy keys → Add (Allow write access **টিক দেবেন না**)।
```bash
printf 'Host github.com\n  IdentityFile ~/.ssh/github_deploy\n  IdentitiesOnly yes\n' >> ~/.ssh/config
cd /srv/questionlens
git clone git@github.com:MohammadMahian/QuestionLens-App.git app
cd app
```
SutonnyMJ ফন্ট git-এ নেই (লাইসেন্স)। নিজের কম্পিউটার থেকে পাঠান:
```bash
# নিজের কম্পিউটারে, প্রজেক্ট ফোল্ডার থেকে:
scp client/public/fonts/SutonnyMJ.ttf deploy@<VPS-IP>:/srv/questionlens/app/client/public/fonts/
```
বিল্ড:
```bash
cd /srv/questionlens/app
npm ci
npm run build
```

## ১৩. গোপন সেটিং ফাইল (.env)

```bash
sudo mkdir -p /etc/questionlens
sudo cp /srv/questionlens/app/deploy/env.example /etc/questionlens/questionlens.env
openssl rand -base64 48        # এই লেখাটা কপি করুন: এটাই QL_SECRET
sudo nano /etc/questionlens/questionlens.env
```
ফাইলে বদলান:
- `QL_SECRET=` → ওপরের `openssl` থেকে পাওয়া লেখা।
- `QL_SITE_URL=` → `https://আপনার-ডোমেইন`।
- `QL_TRUST_PROXY=2` (Cloudflare কমলা মেঘ + Caddy)। Cloudflare প্রক্সি বন্ধ থাকলে `1`।
- `QL_HTTPS=1`

তারপর:
```bash
sudo chown root:root /etc/questionlens/questionlens.env
sudo chmod 600 /etc/questionlens/questionlens.env
```
**গুরুত্বপূর্ণ:**
- `QL_SECRET` পাসওয়ার্ড ম্যানেজারে (বা কাগজে লিখে নিরাপদ জায়গায়) রাখুন। এটা ছাড়া ব্যাকআপ থেকে AI কী ফেরত আসবে না।
- এই ফাইল কখনো git-এ, চ্যাটে, ইমেইলে বা স্ক্রিনশটে দেবেন না।
- `QL_SECRET` পরে বদলালে সব AI কী আবার অ্যাডমিন প্যানেলে দিতে হবে।

## ১৪. ফাইলের অনুমতি

```bash
cd /srv/questionlens/app
sudo mkdir -p data
sudo chown -R questionlens:questionlens data
sudo chmod 700 data
sudo mkdir -p /var/backups/questionlens
sudo chown questionlens:questionlens /var/backups/questionlens
sudo chmod 700 /var/backups/questionlens
```
কোড ফোল্ডারের মালিক `deploy`। অ্যাপ (`questionlens`) কোড পড়তে পারে, বদলাতে পারে না।

## ১৫. systemd দিয়ে চালানো

```bash
sudo cp /srv/questionlens/app/deploy/questionlens.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now questionlens
systemctl status questionlens --no-pager
curl -fsS http://127.0.0.1:8787/api/setup     # {"needsSetup":true} দেখাবে
```
**কেন PM2 নয়, systemd?**
- systemd Ubuntu-র ভেতরেই আছে। বাড়তি প্রোগ্রাম নেই, তাই আক্রমণের সুযোগ কম।
- systemd অ্যাপকে "খাঁচায়" রাখে: শুধু `data/`-তে লিখতে পারে, সিস্টেম ফাইল পড়া-বদলানো যায় না, নতুন ক্ষমতা নিতে পারে না (`NoNewPrivileges`, `ProtectSystem=strict`, `ProtectHome`, `PrivateTmp`)।
- `MemoryMax` দিয়ে RAM-এর সীমা। সীমা ছাড়ালে বা ক্র্যাশ হলে `Restart=always` নিজে চালু করে।
- রিবুটের পর নিজে চালু হয়। লগ `journalctl`-এ যায়, আলাদা লগ ফাইল সামলাতে হয় না।
- গোপন সেটিং `EnvironmentFile` থেকে root পড়ে দেয়; অ্যাপ ইউজার ফাইলটা নিজে পড়তে পারে না।

RAM 8 GB হলে `/etc/systemd/system/questionlens.service`-এ `MemoryMax=6G` করুন, তারপর `sudo systemctl daemon-reload && sudo systemctl restart questionlens`।

## ১৬. প্রথম অ্যাডমিন তৈরি (সাইট সবার জন্য খোলার আগে!)

প্রথম যে সাইটে ঢোকে, সে-ই অ্যাডমিন বানাতে পারে। তাই অ্যাডমিন বানান **SSH টানেল দিয়ে**, Caddy চালুর আগেই।

নিজের কম্পিউটারে:
```bash
ssh -L 8787:127.0.0.1:8787 deploy@<VPS-IP>
```
টার্মিনাল খোলা রেখে ব্রাউজারে `http://localhost:8787` খুলুন → অ্যাডমিন অ্যাকাউন্ট বানান।
- ইউজারনেম অনুমান করা কঠিন রাখুন (`admin` নয়)।
- পাসওয়ার্ড অন্তত ১৬ অক্ষর, পাসওয়ার্ড ম্যানেজারে রাখুন।

অ্যাডমিন পাসওয়ার্ড ভুলে গেলে (VPS-এ):
```bash
cd /srv/questionlens/app
sudo systemd-run --pty --wait --collect --uid=questionlens --gid=questionlens \
  -p EnvironmentFile=/etc/questionlens/questionlens.env -p WorkingDirectory=/srv/questionlens/app \
  /usr/bin/node scripts/reset-admin.ts
```

## ১৭. Caddy (HTTPS রিভার্স প্রক্সি)

ইনস্টল (Caddy-র অফিসিয়াল apt রিপো):
```bash
sudo apt install -y debian-keyring debian-archive-keyring apt-transport-https curl
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list
sudo apt update && sudo apt install -y caddy
caddy version          # v2.8 বা নতুন হওয়া চাই
```
**সার্টিফিকেট (Option A, সুপারিশ):** Cloudflare → SSL/TLS → Origin Server → **Create Certificate**
(RSA বা ECC, hostnames: `questionlens.example.com`, মেয়াদ 15 বছর)। দুটি লেখা দেখাবে:
```bash
sudo mkdir -p /etc/caddy/certs
sudo nano /etc/caddy/certs/origin.pem        # "Origin Certificate" পেস্ট করুন
sudo nano /etc/caddy/certs/origin-key.pem    # "Private key" পেস্ট করুন (এটা আর কখনো দেখা যাবে না)
sudo chown root:caddy /etc/caddy/certs/*.pem
sudo chmod 640 /etc/caddy/certs/*.pem
sudo chmod 750 /etc/caddy/certs && sudo chown root:caddy /etc/caddy/certs
```
কেন Origin সার্টিফিকেট? Cloudflare প্রক্সি চালু থাকলে Let's Encrypt-এর যাচাই অনেক সময় ব্যর্থ হয়। Origin সার্টিফিকেট 15 বছর চলে, নবায়নের ঝামেলা নেই, আর "Full (strict)" মোডে পুরো পথ এনক্রিপ্টেড থাকে।
Caddy নিজে তবুও HTTP → HTTPS রিডাইরেক্ট আর হেডার সামলায়।
(Cloudflare ছাড়া চালালে Option B: Caddyfile থেকে `tls` লাইন মুছুন, Caddy নিজে Let's Encrypt সার্টিফিকেট নেবে।)

Caddyfile বসান:
```bash
sudo cp /srv/questionlens/app/deploy/Caddyfile /etc/caddy/Caddyfile
sudo sed -i 's/questionlens.example.com/আপনার-ডোমেইন/' /etc/caddy/Caddyfile
sudo caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy
```
Caddyfile যা করে:
- `reverse_proxy 127.0.0.1:8787` — শুধু লোকাল Node-এ পাঠায়।
- `request_body max_size 64MB` — অ্যাপের সবচেয়ে বড় সীমা (60 MB)-র চেয়ে একটু বেশি; এর বড় হলে Caddy-ই ফেরত দেয়।
- `/api/ai/run`: `flush_interval -1`, কমপ্রেশন নেই, ১০ মিনিট টাইমআউট — AI-র অগ্রগতি লাইন লাইন সাথে সাথে যায়।
- বাকি সব: `encode zstd gzip`।
- `trusted_proxies` + `client_ip_headers Cf-Connecting-IP` — শুধু Cloudflare-এর IP থেকে আসা অনুরোধে আসল ভিজিটরের IP নেয়।
- অ্যাপ যে হেডার দেয় না সেগুলো যোগ করে (HSTS, X-Permitted-Cross-Domain-Policies), `Server` হেডার মুছে দেয়।
- `/api/export/page/*` বাইরে থেকে বন্ধ (শুধু সার্ভারের নিজের PDF ব্রাউজারের জন্য)।
- Cookie/Authorization হেডার Caddy নিজে লগে লুকিয়ে রাখে।

**আরও শক্ত (ঐচ্ছিক): Authenticated Origin Pulls** — তখন Cloudflare ছাড়া কেউ VPS-এ HTTPS সংযোগই করতে পারবে না।
Caddyfile-এর মন্তব্যে ধাপগুলো লেখা আছে। আগে Cloudflare-এ চালু করুন, তারপর Caddy-তে।

## ১৮. Cloudflare চালু ও নিরাপত্তা সেটিং

1. DNS → রেকর্ডে **Proxied (কমলা মেঘ)** করুন।
2. SSL/TLS → Overview: **Full (strict)**।
3. SSL/TLS → Edge Certificates:
   - **Always Use HTTPS**: On
   - **Minimum TLS Version**: 1.2
   - **Automatic HTTPS Rewrites**: On
   - সব ঠিক চললে কয়েক সপ্তাহ পর **HSTS** চালু করতে পারেন (max-age 6 মাস)।
4. Security → WAF → **Managed rules**: Cloudflare Free Managed Ruleset চালু আছে কি না দেখুন।
5. Security → Bots: **Bot Fight Mode** On। (শিক্ষকেরা আটকে গেলে এটা বন্ধ করে দেখুন।)
6. Security → WAF → **Rate limiting rules** → Create (ফ্রি প্ল্যানে ১টি নিয়ম):
   - নাম: `login-and-ai`
   - Expression (Edit expression):
     ```
     (http.request.method eq "POST" and http.request.uri.path in {"/api/login" "/api/signup" "/api/password/forgot" "/api/ai/run"})
     ```
   - Counting: **IP**, Period: **10 seconds**, Requests: **20**
   - Action: **Block**, Duration: **10 seconds**
   - একই স্কুলের অনেক শিক্ষক একই ইন্টারনেট (একই IP) ব্যবহার করেন, তাই সংখ্যা খুব কম দেবেন না।
     অ্যাপের ভেতরেও লগইন লকআউট আর AI সীমা আছে; এটা বাইরের বাড়তি দেয়াল।
7. Caching → Cache Rules → Create: যদি `URI Path` starts with `/api/` → **Bypass cache**।
8. **বন্ধ রাখুন** (এগুলো পেজে স্ক্রিপ্ট ঢোকায়, অ্যাপের CSP তা আটকায় বলে সাইট ভাঙে):
   - Speed → **Rocket Loader**: Off
   - Scrape Shield → **Email Address Obfuscation**: Off
9. Network → **IPv6 Compatibility** On রাখতে পারেন।
10. বিপদের সময়: Security → Settings → **Under Attack mode** (সবাইকে একটি চেক পার হতে হয়)।

জেনে রাখুন:
- Cloudflare ফ্রি প্ল্যানে সার্ভার **100 সেকেন্ডের** মধ্যে উত্তর শুরু না করলে 524 এরর দেখায়।
  AI অংশ শুরুতেই হেডার পাঠায় ও প্রতি 20 সেকেন্ডে সাড়া দেয়, তাই সমস্যা নেই। খুব ভিড়ে PDF অপেক্ষা লম্বা হলে 524 হতে পারে।
- ফ্রি প্ল্যানে আপলোড সীমা 100 MB। অ্যাপের সীমা 60 MB, তাই ঠিক আছে।

এখন ঐচ্ছিক ধাপ: `sudo bash /srv/questionlens/app/deploy/ufw-cloudflare.sh` (80/443 শুধু Cloudflare-এর জন্য)।

## ১৯. অ্যাডমিন প্যানেলে প্রথম কাজ

`https://আপনার-ডোমেইন/admin`-এ ঢুকুন:
1. **site_url** সেট করুন: `https://আপনার-ডোমেইন` (পাসওয়ার্ড রিসেটের লিংক এটা দিয়েই যায়)।
2. **2FA (Authenticator অ্যাপ)** চালু করুন। Google Authenticator / Microsoft Authenticator / Aegis দিয়ে QR স্ক্যান করুন।
   ব্যাকআপ কোডগুলো প্রিন্ট বা পাসওয়ার্ড ম্যানেজারে রাখুন।
3. **ইমেইল (Gmail)** সেটিং দিন, একটি টেস্ট মেইল পাঠান।
4. **AI কী** যোগ করুন — আগে [API-KEY-SECURITY-bn.md](API-KEY-SECURITY-bn.md) পড়ে প্রতিটি কোম্পানিতে সীমা ও সতর্কতা সেট করুন।
5. প্ল্যান ও AI সীমা দেখে নিন, একটি টেস্ট শিক্ষক অ্যাকাউন্ট দিয়ে প্রশ্ন বানিয়ে আর PDF নামিয়ে দেখুন।

## ২০. হেলথ চেক ও মনিটরিং

VPS-এ:
```bash
systemctl is-active questionlens caddy                 # দুটোই active
curl -fsS http://127.0.0.1:8787/api/setup              # {"needsSetup":false}
curl -fsSI https://আপনার-ডোমেইন | head -5              # HTTP/2 200
```
বাইরে থেকে: UptimeRobot বা Better Stack (ফ্রি)-তে মনিটর বানান:
- URL: `https://আপনার-ডোমেইন/api/setup`, প্রতি 5 মিনিট, keyword `needsSetup`।
- সাইট পড়ে গেলে ইমেইল/মোবাইলে খবর আসবে।

## ২১. আপডেট (নতুন কোড চালু করা)

```bash
cd /srv/questionlens/app
git pull --ff-only
npm ci
npm run build
sudo systemctl restart questionlens
systemctl status questionlens --no-pager
curl -fsS http://127.0.0.1:8787/api/setup
```
- আপডেটের আগে একটি ব্যাকআপ নিন: `sudo systemctl start questionlens-backup.service`
- রিস্টার্টে কয়েক সেকেন্ড সাইট বন্ধ থাকে, তাই ভিড় কম থাকার সময় (রাতে) করুন।
- কিছু ভাঙলে: `git log --oneline -5`, তারপর `git checkout <আগের-কমিট>`, আবার `npm ci && npm run build` ও রিস্টার্ট।
- Caddyfile বা service ফাইল বদলালে আবার কপি করে `daemon-reload` / `reload caddy` দিন।

## ২২. লগ দেখা

```bash
journalctl -u questionlens -f                 # অ্যাপের লাইভ লগ (Ctrl+C দিয়ে বের হন)
journalctl -u questionlens --since "1 hour ago"
journalctl -u questionlens -p err --since today
journalctl -u caddy -n 100
sudo tail -f /var/log/caddy/questionlens-access.log
journalctl -u questionlens-backup -n 50
sudo fail2ban-client status sshd
```
লগ যেন ডিস্ক না ভরে: `sudo journalctl --vacuum-size=500M`
(স্থায়ীভাবে: `/etc/systemd/journald.conf`-এ `SystemMaxUse=500M`)।

## ২৩. ব্যাকআপ ও রিস্টোর

### ক) এনক্রিপশন কী বানানো (নিজের কম্পিউটারে, একবার)
`age` নিজের কম্পিউটারে ইনস্টল করুন (https://github.com/FiloSottile/age/releases), তারপর:
```bash
age-keygen -o questionlens-backup.key
```
- ফাইলের `# public key: age1...` লাইনটি সার্ভারে লাগবে।
- `questionlens-backup.key` (প্রাইভেট কী) সার্ভারে রাখবেন **না**। পাসওয়ার্ড ম্যানেজার আর একটি USB-তে রাখুন।
  এতে কেউ VPS চুরি করলেও ব্যাকআপ খুলতে পারবে না।

### খ) সার্ভারে ব্যাকআপ সেটআপ
```bash
sudo cp /srv/questionlens/app/deploy/backup.env.example /etc/questionlens/backup.env
sudo nano /etc/questionlens/backup.env          # AGE_RECIPIENT=age1... বসান
sudo chown root:questionlens /etc/questionlens/backup.env
sudo chmod 640 /etc/questionlens/backup.env
sudo cp /srv/questionlens/app/deploy/questionlens-backup.service /srv/questionlens/app/deploy/questionlens-backup.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now questionlens-backup.timer
sudo systemctl start questionlens-backup.service      # এখনই একবার
journalctl -u questionlens-backup -n 20
systemctl list-timers questionlens-backup.timer
```
- রোজ রাত **০৩:৩০ (বাংলাদেশ সময়)** ব্যাকআপ হয়। শেষ ১৪টি দৈনিক আর ৮টি সাপ্তাহিক (রবিবার) থাকে।
- ব্যাকআপ: SQLite-এর নিজস্ব অনলাইন কপি → integrity check → gzip → age এনক্রিপশন।
- `QL_SECRET` ব্যাকআপে থাকে না (ইচ্ছা করে)। সেটা আলাদা অফলাইনে রাখুন। **`QL_SECRET` ছাড়া ব্যাকআপের AI কীগুলো অকেজো।**
- `QL_SECRET` না দিলে স্ক্রিপ্ট `data/secret.key`-ও এনক্রিপ্ট করে রাখে, আর সতর্ক করে।

### গ) সার্ভারের বাইরে কপি (জোরালো সুপারিশ)
VPS পুরো হারালে লোকাল ব্যাকআপও যায়। Cloudflare R2 বা Backblaze B2-তে কপি রাখুন:
```bash
sudo apt install -y rclone
sudo rclone config --config /etc/questionlens/rclone.conf     # নতুন remote, নাম "r2", টাইপ s3 → Cloudflare
sudo chown root:questionlens /etc/questionlens/rclone.conf && sudo chmod 640 /etc/questionlens/rclone.conf
```
`backup.env`-এ:
```
RCLONE_REMOTE=r2:questionlens-backups
RCLONE_CONFIG=/etc/questionlens/rclone.conf
```
- R2/B2-তে শুধু ঐ একটি বাকেটের জন্য, শুধু লেখার অনুমতির টোকেন বানান।
- বাকেটে Lifecycle rule দিন: ৯০ দিনের পুরোনো ফাইল মুছে যাবে।

### ঘ) রিস্টোর ড্রিল (মাসে একবার করুন!)
লাইভ সাইট বদলায় না, শুধু দেখে ব্যাকআপ খোলা যায় কি না:
```bash
scp questionlens-backup.key deploy@<VPS-IP>:/tmp/     # নিজের কম্পিউটার থেকে, সাময়িক
# VPS-এ:
sudo AGE_IDENTITY=/tmp/questionlens-backup.key /srv/questionlens/app/deploy/restore.sh --check \
  "$(sudo sh -c 'ls -1 /var/backups/questionlens/daily/*.db.gz.age | tail -1')"
shred -u /tmp/questionlens-backup.key
```
"restore drill passed" আর ইউজার/প্রশ্নের সংখ্যা দেখালে ঠিক আছে।

### ঙ) আসল রিস্টোর (ডাটা নষ্ট হলে)
```bash
sudo AGE_IDENTITY=/tmp/questionlens-backup.key /srv/questionlens/app/deploy/restore.sh \
  /var/backups/questionlens/daily/ql-YYYYmmdd-HHMMSS.db.gz.age
```
স্ক্রিপ্ট সাইট বন্ধ করে, পুরোনো ডাটাবেস `data/before-restore-…` ফোল্ডারে সরিয়ে রাখে, ব্যাকআপ বসায়, সাইট চালু করে পরীক্ষা করে।
নতুন VPS-এ রিস্টোর করলে আগে ধাপ ১–১৫ করুন, আর `/etc/questionlens/questionlens.env`-এ **আগের একই `QL_SECRET`** দিন।

## ২৪. সমস্যা হলে

| লক্ষণ | কী দেখবেন |
| --- | --- |
| সাইটে 502 | `systemctl status questionlens`, `journalctl -u questionlens -n 100` |
| Cloudflare 526 | Origin সার্টিফিকেট ঠিক জায়গায় নেই, বা Caddyfile-এ ডোমেইন ভুল |
| Cloudflare 521 | Caddy বন্ধ, বা ufw 443 আটকাচ্ছে (`ufw-cloudflare.sh` আবার চালান) |
| Cloudflare 524 | সার্ভার 100 সেকেন্ডে উত্তর দেয়নি; লগে ধীর অংশ খুঁজুন |
| PDF হয় না | `journalctl -u questionlens | grep -i pdf`; `google-chrome --version`; AppArmor-এ `chrome` প্রোফাইল আছে কি না |
| সবার লগইন একসাথে আটকে যায় | `QL_TRUST_PROXY` ভুল (Cloudflare+Caddy = 2), লগে "behind a proxy" সতর্কতা আছে কি না |
| লগইনের পর আবার লগআউট | `QL_HTTPS=1` আর সাইট HTTPS-এ খুলছেন কি না |
| ডিস্ক ভরে গেছে | `df -h`, `sudo du -sh /var/backups/questionlens /var/log/*`, `journalctl --vacuum-size=500M` |

## ২৫. গোপন চাবি (QL_SECRET) বদলানো ও নিরাপত্তা নিয়ম (go-live)

- `NODE_ENV=production` থাকলে সার্ভার **`QL_SECRET` (অন্তত ৩২ অক্ষর) ছাড়া চালুই হবে না**। `data/secret.key` ফাইল আর ব্যবহার হয় না — কারণ ডাটাবেসের ব্যাকআপের সাথে চাবিও চুরি হয়ে যেত।
- আগে লোকাল কম্পিউটারে `data/secret.key` দিয়ে চালানো ডাটাবেস VPS-এ আনলে, বা চাবি ফাঁস হয়েছে সন্দেহ হলে, সব AI key, ইমেইলের অ্যাপ পাসওয়ার্ড আর অ্যাডমিনের 2FA গোপন কোড নতুন চাবিতে নিন:
```bash
sudo systemctl stop questionlens
sudo -u questionlens cp /srv/questionlens/app/data/questionlens.db /srv/questionlens/app/data/before-rotate.db
cd /srv/questionlens/app
# পুরোনো চাবি ফাইলে থাকলে QL_SECRET_OLD বাদ দিন (তখন data/secret.key পড়বে); আগে --dry-run দিয়ে দেখুন
sudo -u questionlens env QL_DB=data/questionlens.db QL_SECRET_OLD='পুরোনো-চাবি' QL_SECRET_NEW="$(openssl rand -base64 48)" node scripts/rotate-secret.ts --dry-run
# ঠিক থাকলে একই নতুন চাবি দিয়ে --dry-run ছাড়া চালান, তারপর সেই চাবি /etc/questionlens/questionlens.env-এ QL_SECRET= হিসেবে বসান
sudo systemctl start questionlens
```
  সব এক লেনদেনে হয়: কোনো একটি মান না খুললে কিছুই বদলায় না। কাজ শেষে `data/secret.key` থাকলে মুছে দিন (`shred -u`)।
- AI মডেলের ঠিকানা (base URL) শুধু `https://`; সার্ভারের ভেতরের/লোকাল নেটওয়ার্কের ঠিকানা (127.0.0.1, 10.x, 192.168.x, 169.254.169.254 ইত্যাদি) সেভ বা কল — কোনোটাই হবে না। লোকাল মক টেস্টের জন্য শুধু `QL_ALLOW_LOCAL_AI=1` দিলে `http://127.0.0.1` চলে — লাইভ সার্ভারে এটা দেবেন না।
- `QL_SITE_URL` (বা অ্যাডমিন ▸ ইমেইল সেটিংসে সাইটের ঠিকানা) না দিলে লাইভে পাসওয়ার্ড রিসেটের মেইল যাবে না।
- ড্যাশবোর্ড ▸ **"সারা সাইটের দৈনিক AI কল সীমা"**: পেইড key যুক্ত করার আগে একটা সংখ্যা দিন। ৮০% ও ১০০% হলে অ্যাডমিনদের ইমেইল যায়, ১০০% হলে সেদিন নতুন AI কাজ বন্ধ।
- ড্যাশবোর্ড ▸ **"অডিট লগ"**: অ্যাডমিন লগইন, key বদল, পেমেন্ট অনুমোদন, সেটিংস বদল সব লেখা থাকে। নতুন ঠিকানা থেকে অ্যাডমিন লগইন বা কোনো API key বদলালে অ্যাডমিনদের ইমেইল যায় (ইমেইল সেটআপ থাকলে)।
- আপগ্রেডের পর প্রথম চালুতে পুরোনো লগইন সেশনগুলো নিজে থেকে হ্যাশ করা হয় (কেউ লগআউট হবে না)।
