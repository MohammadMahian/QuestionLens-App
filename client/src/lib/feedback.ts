// Shared bits of the report / feedback feature (teacher page and admin tab).
export type FeedbackKind = 'problem' | 'feature' | 'other'
export type FeedbackStatus = 'new' | 'seen' | 'done'
export interface Feedback { id: number; userName: string | null; kind: FeedbackKind; title: string; body: string; images: string[]; page: string; status: FeedbackStatus; reply: string; createdAt: number; updatedAt: number; /** admin list: pictures are loaded per report */ imageCount?: number }

export const KIND_LABEL: Record<FeedbackKind, [string, string]> = { problem: ['সমস্যা', 'Problem'], feature: ['নতুন ফিচারের প্রস্তাব', 'Feature idea'], other: ['অন্যান্য মতামত', 'Other feedback'] }
export const STATUS_LABEL: Record<FeedbackStatus, [string, string]> = { new: ['নতুন', 'New'], seen: ['দেখা হয়েছে', 'Seen'], done: ['সমাধান হয়েছে', 'Done'] }
export const STATUS_COLOR = { new: 'amber', seen: 'brand', done: 'green' } as const
