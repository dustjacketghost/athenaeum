/** Fork. Typing words a translation or decision may point at: only list words and age groups, in their own spelling. */
export function useTargetWords(names: () => readonly string[]) {
  function acceptTarget(raw: string): string | null {
    const key = raw.trim().toLowerCase()
    if (!key) return null
    return names().find((name) => name.toLowerCase() === key) ?? null
  }

  async function searchTargets(query: string): Promise<string[]> {
    const needle = query.trim().toLowerCase()
    return names()
      .filter((name) => !needle || name.toLowerCase().includes(needle))
      .slice(0, 20)
  }

  return { acceptTarget, searchTargets }
}
