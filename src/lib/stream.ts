// Buffer partial lines so TCP boundaries never split a JSON object or a UTF-8 character.
export async function* lines(stream: ReadableStream<Uint8Array>) {
  const reader = stream.getReader()
  const decoder = new TextDecoder()
  let pending = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) {
        pending += decoder.decode()
        break
      }
      const records = (pending + decoder.decode(value, { stream: true })).split('\n')
      pending = records.pop() ?? ''
      if (pending.length > 1_000_000) throw Error('Response record too large.')
      for (const record of records) yield record.trim()
    }
    if (pending.trim()) yield pending.trim()
  } finally {
    await reader.cancel().catch(() => {})
  }
}
export async function readCompletion(
  stream: ReadableStream<Uint8Array>,
  emit: (text: string) => void,
) {
  let answer = ''
  for await (const line of lines(stream)) {
    if (!line.startsWith('data:')) continue
    const data = line.slice(5).trim()
    if (data === '[DONE]') {
      if (!answer.trim()) throw Error('Empty response.')
      return answer
    }
    const result = JSON.parse(data)
    if (result.error) throw Error('Provider stream failed.')
    const choice = result.choices?.[0]
    if (choice?.finish_reason && choice.finish_reason !== 'stop')
      throw Error('Incomplete response.')
    const part = choice?.delta?.content
    if (typeof part === 'string' && part) {
      answer += part
      if (answer.length > 100000) throw Error('Answer too long.')
      emit(part)
    }
  }
  throw Error('Stream ended before completion.')
}
