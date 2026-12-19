// Renders question text with board rules: stacked fractions, mixed digits, and
// (on the paper) Bangla runs converted to Bijoy for SutonnyMJ.
import { Fragment } from 'react'
import { segments, boardText } from '../lib/format.ts'
import { splitRuns, unicodeToBijoy } from '../lib/bijoy.ts'

function Runs({ text, bijoy }: { text: string; bijoy: boolean }) {
  return (
    <>
      {splitRuns(text).map((r, i) => (
        <span key={i} className={r.kind} dir={r.kind === 'ar' ? 'rtl' : undefined}>{r.kind === 'bn' && bijoy ? unicodeToBijoy(r.text) : r.text}</span>
      ))}
    </>
  )
}

export function MathText({ text, mixed, bijoy = false, block }: { text: string; mixed: boolean; bijoy?: boolean; block?: boolean }) {
  const lines = boardText(text, mixed).split('\n')
  const body = lines.map((line, li) => (
    <Fragment key={li}>
      {li > 0 && <br />}
      {segments(line).map((s, i) => s.kind === 'text'
        ? <Runs key={i} text={s.text} bijoy={bijoy} />
        : <span key={i} className="frac"><span><Runs text={s.num} bijoy={bijoy} /></span><span><Runs text={s.den} bijoy={bijoy} /></span></span>)}
    </Fragment>
  ))
  return block ? <div className="whitespace-pre-wrap">{body}</div> : <span className="whitespace-pre-wrap">{body}</span>
}
