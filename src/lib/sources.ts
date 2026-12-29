export type Source = { name: string; text: string }
export type Passage = { id: string; name: string; quote: string }
export function rank(sources: Source[], question: string): Passage[] {
  const terms = [...new Set(question.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [])].filter(
    (t) =>
      t.length > 2 &&
      ![
        'the',
        'and',
        'for',
        'are',
        'how',
        'what',
        'who',
        'does',
        'this',
        'from',
        'with',
        'which',
      ].includes(t),
  )
  const groups = sources.map(({ name, text }) =>
    text
      .split(/\n\s*\n/)
      .flatMap((paragraph) => paragraph.match(/[\s\S]{1,550}/gu) ?? [])
      .map((quote) => quote.trim())
      .filter(Boolean)
      .map((quote) => ({
        name,
        quote,
        score: terms.filter((t) => quote.toLowerCase().includes(t)).length,
      }))
      .sort((a, b) => b.score - a.score),
  )
  // Retain a passage per document, then fill remaining slots by query overlap.
  return [
    ...groups.map((g) => g[0]).filter(Boolean),
    ...groups.flatMap((g) => g.slice(1)).sort((a, b) => b.score - a.score),
  ]
    .slice(0, 8)
    .sort((a, b) => b.score - a.score)
    .map(({ name, quote }, i) => ({ id: 'S' + (i + 1), name, quote }))
}
export function context(passages: Passage[]) {
  return passages.map((p) => '[' + p.id + '] ' + p.quote).join('\n\n')
}
export const examples: Source[] = [
  {
    name: 'Field study.md',
    text: 'Research interviews · April\nEight of twelve participants wanted to inspect the exact evidence behind an answer before sharing it with a colleague.\n\nFour participants reported losing their place when switching between a report and a chat. Two relied on keyboard navigation.',
  },
  {
    name: 'Launch brief.txt',
    text: 'Release decision · May\nThe pilot will open to 40 readers on May 12. The first release includes a source viewer, keyboard navigation and Markdown export.\n\nThe team will review evidence accuracy and task completion on May 26. The pilot has no public launch date.',
  },
]
