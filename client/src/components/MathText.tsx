// Renders question text with board rules: stacked fractions, mixed digits, and
// (on the paper) Bangla runs converted to Bijoy for SutonnyMJ.
import { Fragment } from 'react'
import { segments, boardText } from '../lib/format.ts'
import { splitRuns, unicodeToBijoy } from '../lib/bijoy.ts'
import { richRuns, hasRich, cssOf } from '../lib/rich.ts'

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
  // words coloured / highlighted / bold by the teacher: each run keeps the board rules inside it
  const body = hasRich(text)
    ? richRuns(text).map((r, i) => r.style ? <span key={i} style={cssOf(r.style)}>{plainBody(r.text, mixed, bijoy)}</span> : <Fragment key={i}>{plainBody(r.text, mixed, bijoy)}</Fragment>)
    : plainBody(text, mixed, bijoy)
  return block ? <div className="whitespace-pre-wrap">{body}</div> : <span className="whitespace-pre-wrap">{body}</span>
}

function plainBody(text: string, mixed: boolean, bijoy: boolean) {
  const lines = boardText(text, mixed).split('\n')
  return lines.map((line, li) => (
    <Fragment key={li}>
      {li > 0 && <br />}
      {segments(line).map((s, i) => s.kind === 'text'
        ? <Runs key={i} text={s.text} bijoy={bijoy} />
        : <span key={i} className="frac"><span><Runs text={s.num} bijoy={bijoy} /></span><span><Runs text={s.den} bijoy={bijoy} /></span></span>)}
    </Fragment>
  ))
}
