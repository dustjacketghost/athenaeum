import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { rebrand, renameCatalog, renameText } from './rebrand.mjs'

const clientDir = join(dirname(fileURLToPath(import.meta.url)), '..')

describe('fork rebrand', () => {
  it('still finds everything it changes in the current source', () => {
    expect(rebrand(clientDir, { write: false }).problems).toEqual([])
  })

  it('renames the app but keeps names of real outside things', () => {
    expect(renameText("BookOrbit can't read this folder.")).toBe("Athenaeum can't read this folder.")
    expect(renameText('Already on BookOrbit Guides')).toBe('Already on BookOrbit Guides')
    expect(renameText('Install the BookOrbit plugin for full sync.')).toBe('Install the BookOrbit plugin for full sync.')
    expect(renameText('the official BookOrbit iOS and Android apps')).toBe('the official BookOrbit iOS and Android apps')
    expect(renameText('Sync BookOrbit highlights, see BookOrbit Guides')).toBe('Sync Athenaeum highlights, see BookOrbit Guides')
  })

  it('keeps the license attribution and adds the modified-version notice', () => {
    const out = renameCatalog(
      {
        components: {
          legalNotices: {
            title: 'About BookOrbit',
            poweredBy: 'Powered by BookOrbit',
            originalDevelopment: 'This software contains material originally developed as BookOrbit.',
          },
        },
        directionToBookOrbit: 'Kobo -> BookOrbit',
      },
      '2026-12-08',
    )
    expect(out.components.legalNotices.title).toBe('About Athenaeum')
    expect(out.components.legalNotices.poweredBy).toBe('Powered by BookOrbit')
    expect(out.components.legalNotices.originalDevelopment).toContain(
      'This is a modified version of BookOrbit (modified 2026-12-08) and is not an official BookOrbit release.',
    )
    expect(out.directionToBookOrbit).toBe('Kobo -> Athenaeum')
  })

  it('shows the temple logo and the name in the sidebar', () => {
    const sidebar = rebrand(clientDir, { write: false }).files.get('src/components/AppSidebar.vue')
    expect(sidebar).toContain('<img src="/athenaeum-sidebar-logo.png"')
    expect(sidebar).not.toContain('<BrandWordmark')
    expect(sidebar).not.toContain('<BrandMark')
    expect(sidebar).toMatch(/<span class="[^"]*\bathenaeum-wordmark athenaeum-wordmark-sidebar\b[^"]*">Athenaeum<\/span>/)
  })

  it('writes the sign-in name like the app does, over the sign-in picture', () => {
    const files = rebrand(clientDir, { write: false }).files
    const shell = files.get('src/features/auth/components/AuthShell.vue')
    expect(shell).toContain('<span class="athenaeum-wordmark athenaeum-wordmark-sign-in">Athenaeum</span>')
    expect(shell).not.toContain('<BrandWordmark')
    expect(shell).not.toContain('<AuthGalaxy')
    expect(shell).toContain('class="athenaeum-backdrop ')
    expect(shell).toContain('class="athenaeum-sign-in-panel ')
    expect(files.get('index.html')).toContain('href="/fork-brand.css"')
    expect(files.get('index.html')).not.toContain('favicon.svg')
  })
})
