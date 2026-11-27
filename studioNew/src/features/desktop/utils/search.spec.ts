import { expect, it } from 'vitest'
import { webSearchTarget } from './search'

it('selects the search engine and encodes the whole user query', () => {
  expect(webSearchTarget(' hi & 你好 ', 'web')).toBe('https://www.google.com/search?q=hi%20%26%20%E4%BD%A0%E5%A5%BD')
  expect(webSearchTarget('hello', 'bing')).toBe('https://www.bing.com/search?q=hello')
  expect(webSearchTarget('   ', 'bing')).toBeNull()
})

it('opens an allowed address regardless of the search engine', () => {
  expect(webSearchTarget('example.com:8443/docs?x=1', 'bing')).toBe('https://example.com:8443/docs?x=1')
  expect(webSearchTarget('http://localhost:4002/', 'web')).toBe('http://localhost:4002/')
  expect(webSearchTarget('file:///etc/hosts', 'web')).toBeNull()
})
