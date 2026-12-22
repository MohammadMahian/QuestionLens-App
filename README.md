# QuestionLens

QuestionLens helps teachers in Bangladesh turn photos of question papers and book pages into editable questions, keep them in a question bank, and build board-style question papers to print or export to Word.

The interface is in Bangla and English. Several teachers share one server, and an admin manages it.

## What it does

- **Scan**: reads photos of printed pages and splits the text into questions. It runs offline on the computer (Tesseract, Bangla + English). AI reading can be used instead.
- **Create with AI**: writes new questions for a class, subject and chapter. Or it analyses photos of guide-book pages and writes new questions from them. You choose how many easy, medium and hard questions you want.
- **Question bank**: every teacher has their own bank and can share questions with others. It supports filters, bulk select, and JSON import and export.
- **Question paper**: an A4 editor in SSC/HSC board format or school-exam format. Double-click any text to edit it. Click a part to change only that part's font. It handles the institution logo, fractions, the board's mixed Bangla-English maths style and an answer key. It exports to Print/PDF, Word (.docx) and text.
- **Admin panel**: users and daily AI limits; AI providers (Claude, OpenAI, Gemini or any OpenAI-compatible service); AI memory; classes and subjects; usage statistics.

### Fonts

The default Bangla font is SutonnyMJ and the default English font is Times New Roman. Text is stored as Unicode and converted to Bijoy automatically when SutonnyMJ is used, on screen and in Word.

SutonnyMJ is a licensed font and is not in this repository. Put your own copy at `client/public/fonts/SutonnyMJ.ttf` before building.

There are five more Bangla font choices (Kalpurush, SolaimanLipi, Nikosh, Noto Serif Bengali, Hind Siliguri) and five more English ones (Arial, Calibri, Cambria, Georgia, Garamond).

Kalpurush, SolaimanLipi and Nikosh show only if they are installed on the computer.

### AI memory

Every AI request carries the same rules, sample questions and approved corrections from the database. A new AI model therefore follows the same way of working as the old one.

- Work rules: global, or for one subject, question type or class.
- Sample questions: set them from the bank with ☆.
- Corrections: when a teacher edits an AI question and saves it, the edit becomes a correction. Once the admin approves it, the AI learns from it.

The memory can be exported and imported as JSON.

### Mixed Bangla-English format

Subjects marked "mixed" use English digits inside equations, the way SSC/HSC papers print them. By default these are maths, higher maths, physics, chemistry, ICT, accounting and finance. Question numbers, ক/খ/গ labels and marks stay in Bangla.

## Requirements

- Node.js 24 or newer. The server runs TypeScript directly and uses the built-in `node:sqlite`.

## Run it

```bash
npm install
npm run build
npm start
```

Open http://localhost:8787. The first visit asks you to create the admin account. Then:

1. Add teachers in **Admin → Users**.
2. Add an AI in **Admin → AI providers**. This is optional: scanning works offline without one.

For development (server and Vite with hot reload):

```bash
npm run dev
```

To put the site online on a VPS (Ubuntu 24.04, Cloudflare, Caddy, systemd, backups, API key safety), follow [deploy/README-bn.md](deploy/README-bn.md).

## Settings (environment variables)

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `8787` | Port of the server |
| `QL_DB` | `data/questionlens.db` | SQLite database file |
| `QL_SECRET` | random key saved in `data/secret.key` | Key used to encrypt AI API keys. Set it on a server and keep it secret. |
| `QL_TRUST_PROXY` | off | Set to `1` behind a reverse proxy (HTTPS) |

Back up the `data/` folder: it holds the database and the encryption key.

## Security notes

- API keys are encrypted (AES-256-GCM) on the server and are never sent to teachers.
- Passwords are hashed with scrypt.
- Sessions use an httpOnly cookie.
- Login is throttled after repeated failures.
- Requests that change data must come from the app's own origin.

## Tests

```bash
npm test     # parser and formatting tests
npm run lint
```

## Project layout

```
client/   React app (Vite, Tailwind, Zustand)
server/   Express API, SQLite, AI providers and prompt building
shared/   Types used by both
scripts/  Copies the offline OCR files into client/public/tesseract
research/ Font chart, Bijoy converter tests and the approved format preview
```
