import { describe, it, expect, vi, afterEach } from 'vitest'
vi.hoisted(() => { (globalThis as { location?: unknown }).location ??= { pathname: '/' } })
import { autoImages, creditOf, fromHit, imgSrc, mapLimit, type ImageHit } from './slideImages.ts'
import type { AiDoc } from '../../../shared/types.ts'

const hit = (n: number): ImageHit => ({
  url: `https://thumb.wikimedia.org/x/1280px-p${n}.jpg`, preview: '', full: '', width: 1280, height: 720,
  title: `p${n}`, author: 'Rahim', license: 'CC BY-SA 4.0', source: '',
})

afterEach(() => { vi.unstubAllGlobals() })

describe('slide pictures', () => {
  it('writes the credit line', () => {
    expect(creditOf({ author: 'Rahim', license: 'CC0' })).toBe('Photo: Rahim, CC0, Wikimedia Commons')
    expect(creditOf({ author: 'x'.repeat(100), license: 'CC0' }).length).toBeLessThan(100)
    expect(fromHit(hit(1))).toEqual({ src: hit(1).url, w: 1280, h: 720, credit: 'Photo: Rahim, CC BY-SA 4.0, Wikimedia Commons' })
  })

  it('loads Commons pictures through this site, uploads as they are', () => {
    expect(imgSrc('data:image/jpeg;base64,AAA')).toBe('data:image/jpeg;base64,AAA')
    expect(imgSrc('https://thumb.wikimedia.org/a b.jpg')).toBe('/api/images/fetch?url=https%3A%2F%2Fthumb.wikimedia.org%2Fa%20b.jpg')
  })

  it('runs at most n jobs at a time and keeps the order', async () => {
    let now = 0, most = 0
    const out = await mapLimit([5, 1, 3, 2, 4], 2, async (x) => {
      most = Math.max(most, ++now)
      await new Promise((r) => setTimeout(r, x))
      now--
      return x * 10
    })
    expect(out).toEqual([50, 10, 30, 20, 40])
    expect(most).toBe(2)
  })

  it('finds a picture for the title and each slide that asked for one', async () => {
    const asked: string[] = []
    vi.stubGlobal('fetch', async (url: string) => {
      const q = new URL(url, 'http://x').searchParams.get('q')!
      asked.push(q)
      if (q === 'broken') return new Response('{}', { status: 502 })
      return new Response(JSON.stringify({ results: q === 'nothing' ? [] : [hit(asked.length)] }), { status: 200 })
    })
    const d: AiDoc = {
      title: 't', subtitle: '', other_text: '', image_query: 'cover',
      sections: [
        { heading: 'a', points: [], text: '', notes: '', image_query: 'leaf' },
        { heading: 'b', points: [], text: '', notes: '', image_query: '' },
        { heading: 'c', points: [], text: '', notes: '', image_query: 'broken' },
        { heading: 'd', points: [], text: '', notes: '', image_query: 'nothing' },
      ],
    }
    const got: number[] = []
    const n = await autoImages(d, (i) => got.push(i))
    expect(n).toBe(2)
    expect(got.sort()).toEqual([-1, 0])
    expect(asked.sort()).toEqual(['broken', 'cover', 'leaf', 'nothing'])
  })
})
