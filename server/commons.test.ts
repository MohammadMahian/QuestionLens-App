import { describe, expect, it } from 'vitest'
import { allowedImageUrl, foreignCopy, freeLicense, readCommons, searchUrl, stripHtml, commonsThumb, readOpenverse } from './commons.ts'

const page = (index: number, o: Record<string, unknown> = {}, meta: Record<string, string> = {}) => ({
  index, title: `File:Pic ${index}.jpg`,
  imageinfo: [{
    url: `https://upload.wikimedia.org/wikipedia/commons/a/ab/Pic_${index}.jpg`,
    thumburl: `https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/Pic_${index}.jpg/1280px-Pic_${index}.jpg`,
    descriptionurl: `https://commons.wikimedia.org/wiki/File:Pic_${index}.jpg`,
    width: 2560, height: 1440, mime: 'image/jpeg',
    extmetadata: { LicenseShortName: { value: 'CC BY-SA 4.0' }, Artist: { value: '<a href="x">Rahim &amp; Co</a>' }, ...Object.fromEntries(Object.entries(meta).map(([k, v]) => [k, { value: v }])) },
    ...o,
  }],
})

describe('image search', () => {
  it('knows free licences', () => {
    for (const l of ['CC BY-SA 4.0', 'CC BY 2.0', 'CC0', 'Public domain', 'PD-USGov', 'CC BY-SA 3.0 de', 'cc-by-sa-4.0']) expect(freeLicense(l), l).toBe(true)
    for (const l of ['', 'CC BY-NC 4.0', 'CC BY-ND 2.0', 'Fair use', 'All rights reserved', 'GFDL']) expect(freeLicense(l), l).toBe(false)
  })

  it('reads Commons results in search order and drops the unusable ones', () => {
    const body = { query: { pages: [
      page(3),
      page(1),
      page(2, {}, { LicenseShortName: 'CC BY-NC 4.0' }),
      page(4, { mime: 'video/webm' }),
      page(5, { width: 200, height: 150 }),
      page(6, {}, { NonFree: 'true' }),
      page(7, { thumburl: 'https://evil.example/1280px-x.jpg' }),
    ] } }
    const hits = readCommons(body)
    expect(hits.map((h) => h.title)).toEqual(['Pic 1', 'Pic 3'])
    expect(hits[0]).toMatchObject({ width: 1280, height: 720, license: 'CC BY-SA 4.0', author: 'Rahim & Co', source: 'https://commons.wikimedia.org/wiki/File:Pic_1.jpg' })
    expect(hits[0].preview).toContain('/330px-')
    expect(readCommons({})).toEqual([])
    expect(readCommons(null)).toEqual([])
  })

  it('keeps at most 8', () => {
    expect(readCommons({ query: { pages: Array.from({ length: 20 }, (_, i) => page(i)) } }).length).toBe(8)
  })

  it('builds the search query', () => {
    const u = new URL(searchUrl('photosynthesis leaf'))
    expect(u.hostname).toBe('commons.wikimedia.org')
    expect(u.searchParams.get('gsrnamespace')).toBe('6')
    expect(u.searchParams.get('gsrsearch')).toContain('photosynthesis leaf')
    expect(u.searchParams.get('iiurlwidth')).toBe('1280')
  })

  it('strips html', () => expect(stripHtml('<span>Own <b>work</b></span>&nbsp;x')).toBe('Own work x'))

  it('fetches only from Wikimedia image hosts over https', () => {
    expect(allowedImageUrl('https://upload.wikimedia.org/wikipedia/commons/a/ab/x.jpg')).toBe(true)
    expect(allowedImageUrl('https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/x.jpg/1280px-x.jpg')).toBe(true)
    for (const u of ['http://upload.wikimedia.org/x.jpg', 'https://upload.wikimedia.org:8443/x.jpg', 'https://upload.wikimedia.org.evil.com/x.jpg',
      'https://evil.com/upload.wikimedia.org/x.jpg', 'https://user:pw@upload.wikimedia.org/x.jpg', 'https://127.0.0.1/x.jpg', 'file:///etc/passwd', 'not a url', ''])
      expect(allowedImageUrl(u), u).toBe(false)
  })
})

describe('translated copies', () => {
  it('spots file names that end in another language code', () => {
    for (const t of ['File:Chloroplast diagram (zh-cn).svg', 'File:Chloroplast II vi.svg', 'File:Chloroplast (standalone version)-es.svg', 'File:Chloroplast diagram ua.svg'])
      expect(foreignCopy(t), t).toBe(true)
    for (const t of ['File:Chloroplast diagram.svg', 'File:Chloroplast II.svg', 'File:Leaf of oak.jpg', 'File:Chloroplast (borderless version)-en.svg', 'File:Map bn.png', undefined])
      expect(foreignCopy(t), String(t)).toBe(false)
  })
  it('puts them after the others', () => {
    const p = (index: number, title: string) => ({ ...page(index), title })
    const hits = readCommons({ query: { pages: [p(1, 'File:Cell vi.jpg'), p(2, 'File:Cell.jpg')] } })
    expect(hits.map((h) => h.title)).toEqual(['Cell', 'Cell vi'])
  })
})

describe('Openverse fallback', () => {
  it('builds Commons thumbnail links, PNG for SVG', () => {
    expect(commonsThumb('https://upload.wikimedia.org/wikipedia/commons/f/f3/Leaf.svg', 1280)).toBe('https://upload.wikimedia.org/wikipedia/commons/thumb/f/f3/Leaf.svg/1280px-Leaf.svg.png')
    expect(commonsThumb('https://upload.wikimedia.org/wikipedia/commons/f/f3/Rice.jpg', 330)).toBe('https://upload.wikimedia.org/wikipedia/commons/thumb/f/f3/Rice.jpg/330px-Rice.jpg')
    expect(commonsThumb('https://evil.example/wikipedia/commons/f/f3/x.jpg', 330)).toBeNull()
  })
  it('keeps free Wikimedia files only and stays on allowed hosts', () => {
    const hits = readOpenverse({ results: [
      { url: 'https://upload.wikimedia.org/wikipedia/commons/a/ab/Big.jpg', title: 'Big', creator: 'A', license: 'by-sa', license_version: '4.0', width: 4000, height: 3000, filetype: 'jpg', foreign_landing_url: 'https://commons.wikimedia.org/x' },
      { url: 'https://upload.wikimedia.org/wikipedia/commons/a/ab/Small.png', title: 'Small', license: 'cc0', width: 800, height: 600, filetype: 'png' },
      { url: 'https://upload.wikimedia.org/wikipedia/commons/a/ab/Nc.jpg', license: 'by-nc', width: 2000, height: 1500, filetype: 'jpg' },
      { url: 'https://live.staticflickr.com/1/x.jpg', license: 'by', width: 2000, height: 1500, filetype: 'jpg' },
    ] })
    expect(hits.map((h) => h.title)).toEqual(['Big', 'Small'])
    expect(hits[0].url).toContain('/thumb/a/ab/Big.jpg/1280px-Big.jpg')
    expect(hits[0].license).toBe('CC BY-SA 4.0')
    expect(hits[1].url).toBe('https://upload.wikimedia.org/wikipedia/commons/a/ab/Small.png')
    expect(hits.every((h) => allowedImageUrl(h.url))).toBe(true)
  })
})
