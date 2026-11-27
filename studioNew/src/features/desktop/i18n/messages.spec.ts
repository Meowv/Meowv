import { expect, it } from 'vitest'
import { dictionaries } from './messages'

it('provides matching translation keys and interpolation parameters in both languages', () => {
  expect(Object.keys(dictionaries.zh).sort()).toEqual(Object.keys(dictionaries.en).sort())
  for (const [key, value] of Object.entries(dictionaries.zh)) {
    const parameters = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort()
    expect(parameters(value), key).toEqual(parameters(dictionaries.en[key]!))
  }
})
