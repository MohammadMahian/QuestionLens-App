import { useMemo } from 'react'
import { cleanSvg } from '../lib/figure.ts'
import { cx } from './ui.tsx'

/** Shows a question's drawing. The SVG is cleaned first, so it can never run script. */
export function Figure({ svg, className, scale }: { svg?: string; className?: string; scale?: number }) {
  const clean = useMemo(() => cleanSvg(svg), [svg])
  if (!clean) return null
  return <div className={cx('figure mx-auto my-1.5 w-full max-w-[75mm] [&>svg]:h-auto [&>svg]:w-full', className)} style={scale && scale !== 1 ? { maxWidth: `${75 * scale}mm` } : undefined} dangerouslySetInnerHTML={{ __html: clean }} />
}
