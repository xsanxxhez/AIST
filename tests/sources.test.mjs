import { test } from 'node:test'
import assert from 'node:assert/strict'
import { rank, context, examples } from '../src/lib/sources.ts'
test('ranks relevant material and gives it a stable citation', () => {
  const passages = rank(examples, 'When will the pilot open?')
  assert.equal(passages[0].name, 'Launch brief.txt')
  assert.match(context(passages), /^\[S1\].*Release decision/)
  assert.doesNotMatch(context(passages), /Launch brief.txt/)
})
test('keeps at least one extract from each file and stays within the prompt limit', () => {
  const sources = ['a', 'b', 'c'].map((name) => ({ name, text: 'z'.repeat(100000) }))
  const passages = rank(sources, '')
  assert.equal(new Set(passages.map((p) => p.name)).size, 3)
  assert.ok(context(passages).length < 10000)
  assert.equal(passages.length, 8)
})
test('empty source set supports ordinary questions', () =>
  assert.equal(context(rank([], 'Hello')), ''))
import { readCompletion } from '../src/lib/stream.ts'
function bytes(text) {
  return new ReadableStream({
    start(controller) {
      for (const byte of new TextEncoder().encode(text)) controller.enqueue(new Uint8Array([byte]))
      controller.close()
    },
  })
}
test('preserves UTF-8 across arbitrary chunk boundaries', async () => {
  const output = []
  const text = await readCompletion(
    bytes('data: {"choices":[{"delta":{"content":"Hi 🌿"}}]}\r\n\r\ndata: [DONE]'),
    (x) => output.push(x),
  )
  assert.deepEqual(output, ['Hi 🌿'])
  assert.equal(text, output[0])
})
test('rejects unfinished answers', async () => {
  await assert.rejects(
    readCompletion(bytes('data: {"choices":[{"delta":{"content":"Partial"}}]}\n'), () => {}),
    /ended/,
  )
})
