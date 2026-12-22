// Types shared by client and server.

export type QType = 'mcq' | 'cq' | 'short' | 'broad' | 'fill' | 'tf'
export type Difficulty = '' | 'easy' | 'medium' | 'hard'

export interface QItem { id: string; text: string; marks?: number }
export interface QMeta { className: string; subject: string; chapter: string; difficulty: Difficulty; tags: string[] }

export interface Question {
  id: string
  type: QType
  stem: string
  items: QItem[]
  answer: string
  marks: number
  meta: QMeta
  /** true: board mixed Bangla-English math style; undefined: follow the subject's setting */
  mixed?: boolean
  /** a drawing (geometry figure, graph) as SVG; always cleaned before it is shown */
  figure?: string
  /** the exact kind it was made as (shared/qstyles.ts), e.g. 'cloze_clue'; type is its base shape */
  style?: string
  source?: string
  /** set when the question came from AI, used to learn from the user's corrections */
  aiOriginal?: string
  /** saved to the bank by itself, before the teacher saved it: the teacher's first save still teaches the AI */
  aiPending?: boolean
  /** the AI use (run id from the server) that wrote it: sharing questions of 5 different uses earns 1 credit */
  aiRun?: string
  createdAt: number
  updatedAt: number
}

export const DEFAULT_MARKS: Record<QType, number> = { mcq: 1, cq: 10, short: 2, broad: 5, fill: 1, tf: 1 }
export const Q_TYPES: QType[] = ['mcq', 'cq', 'short', 'broad', 'fill', 'tf']

export type Role = 'admin' | 'teacher'
export type PlanKind = 'free' | 'paid' | 'unlimited'
export interface User {
  id: number; username: string; name: string; role: Role; active: boolean; dailyAiLimit: number | null
  phone?: string; email?: string
  /** new questions go to the shared bank unless the teacher turned this off */
  autoShare?: boolean
  /** what the account may do now: a paid plan past its end date counts as free */
  plan?: PlanKind
  planKind?: PlanKind
  planUntil?: number | null
  /** the email address was confirmed with a code sent to it */
  emailVerified?: boolean
  /** when the profile picture last changed (also its cache key); null when there is none */
  avatarAt?: number | null
}

/** Admin two-factor sign-in (authenticator app), from GET /api/admin/2fa. */
export interface TwoFaStatus {
  enabled: boolean
  /** a secret was made but the first code has not been confirmed yet */
  pendingSetup: boolean
  /** unused recovery codes left */
  recoveryLeft: number
  /** the site setting: admins must turn it on before sensitive actions */
  required: boolean
  /** sensitive actions work without a new code until this time (ms), or null */
  verifiedUntil: number | null
}
/** POST /api/login: an admin with 2FA gets this instead of a session, then sends the code to /api/login/2fa. */
export interface Login2faStep { need2fa: true; token: string }

export type ProviderKind = 'anthropic' | 'openai' | 'gemini' | 'custom'
export interface ProviderInfo {
  id: number
  name: string
  kind: ProviderKind
  baseUrl: string
  model: string
  vision: boolean
  enabled: boolean
  isDefault: boolean
  hasKey: boolean
  /** the saved key's last 4 characters only ("••••abcd"), so the admin can tell keys apart; never the key */
  keyHint?: string
  /** set when the server switched the model off for failing too often */
  autoOffAt?: number | null
  autoOffReason?: string
  /** admin-only grouping: a free or a paid key (does not change who may use it) */
  tier: ProviderTier
  /** what this model is best at, for grouping in the admin list */
  category: ProviderCategory
  /** calls to this model at the same time (1-100); more wait in line */
  maxParallel: number
  /** calls to this model per minute (0 = no limit) */
  rpm: number
  /** calls to this model in 24 hours (0 = no limit); when used up the model is skipped until old calls leave the 24 hours */
  rpd: number
  /** 'account': the limits are for the whole key (shared by every model of the same key and address), not this model alone */
  limitScope: ProviderLimitScope
}
export type ProviderLimitScope = 'model' | 'account'
/** One model's line right now, for the admin (GET /api/admin/ai/live). */
export interface ProviderLive {
  id: number
  running: number
  queued: number
  lastMinute: number
  last24h: number
  limits: { maxParallel: number; rpm: number; rpd: number }
  account: { running: number; queued: number; lastMinute: number; last24h: number; limits: { maxParallel: number; rpm: number; rpd: number }; dayFull: boolean; freesInSec: number; models: number } | null
  skipped: 'off' | 'day_limit' | 'account_day_limit' | 'resting' | null
  freesInSec: number
}
export type ProviderTier = 'free' | 'paid'
export const PROVIDER_CATEGORIES = ['text', 'thinking', 'vision', 'fast', 'other'] as const
export type ProviderCategory = (typeof PROVIDER_CATEGORIES)[number]

export type AiTask = 'extract' | 'generate' | 'analyze' | 'improve' | 'slides' | 'assignment' | 'notes'
export type ImproveAction = 'similar' | 'answer' | 'fix'

export interface GenerateRequest {
  className: string
  subject: string
  chapter: string
  type: QType
  /** how many questions per difficulty level */
  counts: { easy: number; medium: number; hard: number }
  notes: string
  /** several kinds at once, each with its own counts (shared/qstyles.ts ids); counts is then their sum */
  parts?: { style: string; counts: { easy: number; medium: number; hard: number } }[]
  /** photo mode: 'new' (default) writes new questions in the same style, 'copy' takes the questions on the pages as they are */
  photoMode?: 'new' | 'copy'
}

export interface TaxonomyItem { id: number; kind: 'class' | 'subject' | 'chapter'; name: string; parentId: number | null; mixed: boolean; sort: number }

export interface MemoryRule { id: number; scopeKind: 'global' | 'subject' | 'type' | 'class'; scopeValue: string; text: string; enabled: boolean; createdAt: number }
export interface MemoryExample { id: number; question: Question; note: string; createdAt: number }
export interface MemoryCorrection { id: number; userName: string; before: Question; after: Question; note: string; status: 'pending' | 'kept'; createdAt: number }

/** AI JSON output shape (all providers). */
export interface AiQuestion {
  type: QType
  stem: string
  options: string[]
  parts: { text: string; marks: number | null }[]
  answer: string
  answer_index: number | null
  marks: number | null
  continues_previous: boolean
  difficulty: Difficulty
  /** SVG drawing for geometry, graphs, circuits; "" when none */
  figure: string
  /** the kind id asked for (shared/qstyles.ts); "" when none was asked */
  style?: string
}
export interface AiResult { questions: AiQuestion[]; other_text: string; /** the server's id for this AI use */ runId?: string }

/** Slides and assignments: a title and sections (a slide, or a part of the assignment). */
/** How one slide (or one part of an assignment) is laid out; the AI picks one that suits the content. */
export type DocLayout = 'bullets' | 'two_column' | 'compare' | 'steps' | 'table' | 'highlight' | 'stats'
export const DOC_LAYOUTS: DocLayout[] = ['bullets', 'two_column', 'compare', 'steps', 'table', 'highlight', 'stats']
/** How a slide's content comes in when shown in PowerPoint. */
export type SlideAnim = 'none' | 'fade' | 'fly' | 'zoom' | 'wipe'
export const SLIDE_ANIMS: SlideAnim[] = ['none', 'fade', 'fly', 'zoom', 'wipe']
export interface DocSection {
  heading: string; points: string[]; text: string; notes: string
  /** missing in documents made before layouts existed: treat as 'bullets' */
  layout?: DocLayout
  /** second column for two_column / compare, with a title over each column */
  points2?: string[]; label1?: string; label2?: string
  /** rows of a table; the first row is the header */
  table?: string[][]
  /** slides only: entrance animation, and whether points come in one click at a time */
  anim?: SlideAnim; stagger?: boolean
  /** slides only: a short English search phrase for a real photo or diagram ("" when a picture adds nothing) */
  image_query?: string
  /** slides only: the picture shown on the slide (found from image_query, picked or uploaded by the teacher) */
  image?: SlideImage | null
}
/** src: a Wikimedia picture address (shown through this site's picture proxy) or a data: URL of an uploaded one */
export interface SlideImage { src: string; w: number; h: number; /** "Photo: author, licence, Wikimedia Commons"; "" for the teacher's own */ credit: string }
export interface AiDoc { title: string; subtitle: string; sections: DocSection[]; other_text: string; /** slides: a picture search for the title slide, and the picture found */ image_query?: string; image?: SlideImage | null; /** web pages the facts were taken from (when the topic was looked up online) */ sources?: { title: string; url: string }[] }
export interface DocRequest {
  kind: 'slides' | 'assignment' | 'notes'; className: string; subject: string; topic: string; count: number; notes: string; studentName?: string
  /** slides: the school, college or university the talk is for */
  institution?: string
  /** answers to the questions asked before making it */
  language?: 'bn' | 'en'; depth?: 'short' | 'detailed'
  /** notes only: a teacher's lesson note for class, or a study note to give students */
  noteStyle?: 'class' | 'student'
  extras?: { assessment?: boolean; homework?: boolean; table?: boolean; references?: boolean; examples?: boolean }
}

export const DOC_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['title', 'subtitle', 'sections', 'other_text', 'image_query'],
  properties: {
    title: { type: 'string' },
    subtitle: { type: 'string' },
    image_query: { type: 'string' },
    sections: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['heading', 'layout', 'points', 'points2', 'label1', 'label2', 'table', 'text', 'notes', 'anim', 'stagger', 'image_query'],
        properties: {
          heading: { type: 'string' },
          layout: { type: 'string', enum: ['bullets', 'two_column', 'compare', 'steps', 'table', 'highlight', 'stats'] },
          points: { type: 'array', items: { type: 'string' } },
          points2: { type: 'array', items: { type: 'string' } },
          label1: { type: 'string' },
          label2: { type: 'string' },
          table: { type: 'array', items: { type: 'array', items: { type: 'string' } } },
          text: { type: 'string' },
          notes: { type: 'string' },
          anim: { type: 'string', enum: ['none', 'fade', 'fly', 'zoom', 'wipe'] },
          stagger: { type: 'boolean' },
          image_query: { type: 'string' },
        },
      },
    },
    other_text: { type: 'string' },
  },
} as const

export const AI_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['questions', 'other_text'],
  properties: {
    questions: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['type', 'style', 'stem', 'options', 'parts', 'answer', 'answer_index', 'marks', 'continues_previous', 'difficulty', 'figure'],
        properties: {
          type: { type: 'string', enum: ['mcq', 'cq', 'short', 'broad', 'fill', 'tf'] },
          style: { type: 'string' },
          stem: { type: 'string' },
          options: { type: 'array', items: { type: 'string' } },
          parts: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['text', 'marks'],
              properties: { text: { type: 'string' }, marks: { type: ['number', 'null'] } },
            },
          },
          answer: { type: 'string' },
          answer_index: { type: ['integer', 'null'] },
          marks: { type: ['number', 'null'] },
          continues_previous: { type: 'boolean' },
          difficulty: { type: 'string', enum: ['', 'easy', 'medium', 'hard'] },
          figure: { type: 'string' },
        },
      },
    },
    other_text: { type: 'string' },
  },
} as const
