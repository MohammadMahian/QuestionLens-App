import { describe, expect, it } from 'vitest'
import { dataUrlToBlob, imageFileName, stepIndex } from './imageView.ts'

describe('stepIndex', () => {
  it('wraps both ways', () => {
    expect(stepIndex(0, 1, 3)).toBe(1)
    expect(stepIndex(2, 1, 3)).toBe(0)
    expect(stepIndex(0, -1, 3)).toBe(2)
    expect(stepIndex(0, 1, 1)).toBe(0)
    expect(stepIndex(0, 1, 0)).toBe(0)
  })
})

describe('dataUrlToBlob', () => {
  it('decodes base64 pictures with their type', async () => {
    const b = dataUrlToBlob('data:image/png;base64,' + btoa('abc'))!
    expect(b.type).toBe('image/png')
    expect(await b.text()).toBe('abc')
  })
  it('decodes plain (URL-encoded) data', async () => {
    const b = dataUrlToBlob('data:image/svg+xml;charset=utf-8,%3Csvg%2F%3E')!
    expect(b.type).toBe('image/svg+xml')
    expect(await b.text()).toBe('<svg/>')
  })
  it('returns null for other URLs', () => {
    expect(dataUrlToBlob('https://example.com/a.png')).toBeNull()
  })
})

describe('imageFileName', () => {
  it('adds the right extension', () => {
    expect(imageFileName('report-3-1', 'image/jpeg')).toBe('report-3-1.jpg')
    expect(imageFileName('x', 'image/webp')).toBe('x.webp')
    expect(imageFileName('x', '')).toBe('x.png')
  })
})
