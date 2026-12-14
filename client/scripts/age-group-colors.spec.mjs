import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { ageGroupHues, buildFile, parseThemes } from './age-group-colors.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const themesCss = readFileSync(resolve(here, '../src/assets/theme/color-themes.css'), 'utf8')
const committed = readFileSync(resolve(here, '../src/assets/theme/age-group-colors.css'), 'utf8')

describe('age group colours', () => {
  it('matches the generated file, so a theme change also regenerates the age colours', async () => {
    expect(committed).toBe(await buildFile(themesCss))
  })

  it('gives every theme four age group hues', () => {
    const themes = parseThemes(themesCss)
    expect(themes.size).toBeGreaterThan(20)
    for (const theme of themes.values()) {
      const hues = ageGroupHues(theme)
      expect(hues).toHaveLength(4)
      for (const hue of hues.flat()) {
        expect(Number.isFinite(hue)).toBe(true)
        expect(hue).toBeGreaterThanOrEqual(0)
        expect(hue).toBeLessThan(360)
      }
    }
  })

  it("walks an ombre theme's own fade", () => {
    const [youngest] = ageGroupHues({ 'ombre-1-h': 10, 'ombre-2-h': 200, 'ombre-3-h': 300, 'primary-2-h': 100 })
    expect(youngest[0]).toBe(300)
  })
})
