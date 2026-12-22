// Which model gets the next try when an AI call fails. Pure, so it can be tested without a server.

/** One teacher action gets at most this many model calls before the error is shown. */
export const MAX_ATTEMPTS = 3

// Short-lived trouble: the same model may well answer on a second try.
const PASSING = new Set(['timeout', 'server', 'connection', 'bad_output'])

export interface Option { id: number; model: string; resting: boolean }

/**
 * The index in `list` of the model to try next, or null to stop and report.
 * `tried` holds the indexes already tried, in order; `code` is the last error.
 * Order: a rested model not tried yet (a different model name first), then the same model
 * again if its trouble looked short-lived, then a model that is still resting.
 */
export function nextAttempt(list: Option[], tried: number[], code: string): number | null {
  if (!tried.length) return list.length ? 0 : null
  // the teacher stopped the job: never keep going
  if (code === 'aborted' || tried.length >= MAX_ATTEMPTS) return null
  const triedModels = new Set(tried.map((i) => list[i]?.model))
  const fresh = list.map((p, i) => ({ p, i })).filter(({ i }) => !tried.includes(i))
  const pick = (ok: (o: { p: Option; i: number }) => boolean) => fresh.find(ok)?.i
  const awakeNewModel = pick(({ p }) => !p.resting && !triedModels.has(p.model))
  if (awakeNewModel !== undefined) return awakeNewModel
  const awake = pick(({ p }) => !p.resting)
  if (awake !== undefined) return awake
  if (PASSING.has(code)) return tried[tried.length - 1]
  return pick(() => true) ?? null
}
