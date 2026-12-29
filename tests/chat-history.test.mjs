import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { setTimeout as delay } from 'node:timers/promises'
import { test } from 'node:test'
import { PrismaClient } from '@prisma/client'
import { encode } from 'next-auth/jwt'

const address = (server) => `http://127.0.0.1:${server.address().port}`

async function listen(server) {
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  return server
}

function pdfFixture() {
  const stream = 'BT /F1 12 Tf 35 140 Td (PDF context fixture) Tj ET'
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 220 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]
  let pdf = '%PDF-1.4\n'
  const offsets = [0]
  for (const [index, object] of objects.entries()) {
    offsets.push(pdf.length)
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`
  }
  const xref = pdf.length
  pdf += `xref\n0 ${offsets.length}\n0000000000 65535 f \n`
  pdf += offsets
    .slice(1)
    .map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`)
    .join('')
  return pdf + `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`
}

test(
  'chat history survives reload, isolates owners and keeps failed turns out of the transcript',
  { timeout: 120000 },
  async () => {
    assert.ok(process.env.DATABASE_URL, 'Set DATABASE_URL to a migrated test database')

    const prisma = new PrismaClient()
    const id = randomUUID()
    const emails = [`aist-${id}@example.test`, `aist-other-${id}@example.test`]
    const secret = randomUUID()
    let modelCalls = 0
    let received
    let app
    let appExit
    let logs = ''

    const model = await listen(
      createServer(async (req, res) => {
        assert.equal(req.url, '/v1/chat/completions')
        assert.equal(req.headers.authorization, 'Bearer integration-model-token')
        let body = ''
        for await (const chunk of req) body += chunk
        received = JSON.parse(body)
        modelCalls += 1
        const question = received.messages.at(-1).content
        if (received.stream) {
          res.writeHead(200, { 'content-type': 'text/event-stream' })
          for (const content of ['Hello, ', 'world!'])
            res.write('data: ' + JSON.stringify({ choices: [{ delta: { content } }] }) + '\n\n')
          res.end(question === 'Incomplete' ? '' : 'data: [DONE]\n\n')
          return
        }
        if (question === 'Provider temporarily unavailable') {
          res.writeHead(503).end()
          return
        }
        res.setHeader('content-type', 'application/json')
        res.end(JSON.stringify({ choices: [{ message: { content: '**Saved reply**' } }] }))
      }),
    )

    try {
      const portHolder = await listen(createServer())
      const base = address(portHolder)
      const port = String(portHolder.address().port)
      await new Promise((resolve) => portHolder.close(resolve))

      app = spawn(
        process.execPath,
        [
          'node_modules/next/dist/bin/next',
          process.env.AIST_TEST_SERVER === 'start' ? 'start' : 'dev',
          '-H',
          '127.0.0.1',
          '-p',
          port,
        ],
        {
          env: {
            ...process.env,
            NEXT_TELEMETRY_DISABLED: '1',
            NEXTAUTH_URL: base,
            NEXTAUTH_SECRET: secret,
            GOOGLE_CLIENT_ID: 'integration-google-id',
            GOOGLE_CLIENT_SECRET: 'integration-google-secret',
            AIST_MODEL_BASE_URL: address(model) + '/v1/',
            AIST_MODEL_NAME: 'integration-model',
            AIST_MODEL_API_KEY: 'integration-model-token',
          },
          stdio: ['ignore', 'pipe', 'pipe'],
        },
      )
      appExit = once(app, 'exit')
      app.stdout.on('data', (chunk) => {
        logs = (logs + chunk).slice(-6000)
      })
      app.stderr.on('data', (chunk) => {
        logs = (logs + chunk).slice(-6000)
      })
      for (let attempt = 0; attempt < 120; attempt += 1) {
        if (app.exitCode !== null) throw new Error('Next.js exited: ' + logs)
        const ready = await fetch(base + '/api/chats').catch(() => null)
        if (ready?.status === 401) break
        if (attempt === 119) throw new Error('Next.js did not become ready: ' + logs)
        await delay(250)
      }

      const cookie = (email) => encode({ secret, token: { sub: email, email } })
      const [own, other] = await Promise.all(emails.map(cookie))
      const request = (path, session = own, init = {}) =>
        fetch(base + path, {
          ...init,
          headers: { cookie: 'next-auth.session-token=' + session, ...init.headers },
        })
      const send = (payload, session = own) =>
        request('/api/chat', session, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })

      assert.equal((await request('/api/chats', 'invalid')).status, 401)
      assert.deepEqual(await (await request('/api/chats')).json(), { chats: [] })

      const upload = new FormData()
      upload.set(
        'file',
        new File(['Local reference material'], 'reference.txt', { type: 'text/plain' }),
      )
      const uploaded = await request('/api/upload', own, { method: 'POST', body: upload })
      assert.equal(uploaded.status, 200)
      const attachment = (await uploaded.json()).file.content
      assert.equal(attachment, 'Local reference material')

      const pdf = new FormData()
      pdf.set('file', new File([pdfFixture()], 'reference.pdf', { type: 'application/pdf' }))
      const uploadedPdf = await request('/api/upload', own, { method: 'POST', body: pdf })
      assert.equal(uploadedPdf.status, 200)
      assert.match((await uploadedPdf.json()).file.content, /PDF context fixture/)

      const first = { message: 'First question', requestId: randomUUID(), fileContext: attachment }
      const firstResponse = await send(first)
      assert.equal(firstResponse.status, 200, await firstResponse.clone().text())
      const saved = await firstResponse.json()
      assert.equal(saved.message, '**Saved reply**')
      assert.match(saved.messageHtml, /<strong>Saved reply<\/strong>/)
      assert.equal(received.model, 'integration-model')
      assert.match(received.messages.at(-1).content, /Local reference material/)
      const path = '/api/chats/' + saved.chatId

      const replay = await send(first)
      assert.equal((await replay.json()).chatId, saved.chatId)
      assert.equal(modelCalls, 1)

      const list = await (await request('/api/chats')).json()
      assert.deepEqual(
        list.chats.map((chat) => chat.title),
        ['First question'],
      )
      const reopened = await (await request(path, await cookie(emails[0]))).json()
      assert.deepEqual(
        reopened.chat.messages.map(({ role, content }) => [role, content]),
        [
          ['user', 'First question'],
          ['assistant', '**Saved reply**'],
        ],
      )
      assert.match(reopened.chat.messages[1].html, /<strong>Saved reply<\/strong>/)

      assert.deepEqual(await (await request('/api/chats', other)).json(), { chats: [] })
      assert.equal((await request(path, other)).status, 404)
      assert.equal((await request(path, other, { method: 'DELETE' })).status, 404)
      assert.equal(
        (await send({ chatId: saved.chatId, message: 'Second user' }, other)).status,
        404,
      )
      assert.equal(modelCalls, 1)

      assert.equal(
        (
          await send({
            chatId: saved.chatId,
            chatVersion: saved.chatVersion,
            message: 'Provider temporarily unavailable',
            requestId: randomUUID(),
          })
        ).status,
        502,
      )
      assert.equal((await (await request(path)).json()).chat.messages.length, 2)

      const followUp = {
        chatId: saved.chatId,
        chatVersion: saved.chatVersion,
        requestId: randomUUID(),
        message: 'Follow-up',
      }
      const [a, b] = await Promise.all([
        send(followUp),
        send({ ...followUp, requestId: randomUUID() }),
      ])
      assert.deepEqual([a.status, b.status].sort(), [200, 409])
      assert.equal(received.messages[1].content, 'First question')
      assert.equal((await (await request(path)).json()).chat.messages.length, 4)
      assert.equal((await send({ ...followUp, requestId: randomUUID() })).status, 409)

      const streamRequest = { message: 'Streaming test', stream: true, requestId: randomUUID() }
      const streamReply = await send(streamRequest)
      assert.match(streamReply.headers.get('content-type'), /ndjson/)
      const events = (await streamReply.text())
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line))
      assert.equal(
        events
          .slice(0, -1)
          .map((e) => e.delta)
          .join(''),
        'Hello, world!',
      )
      const streamed = events.at(-1)
      assert.equal(streamed.message, 'Hello, world!')
      const streamPath = '/api/chats/' + streamed.chatId
      const interrupted = await send({
        chatId: streamed.chatId,
        message: 'Incomplete',
        stream: true,
        requestId: randomUUID(),
      })
      assert.match(await interrupted.text(), /interrupted/)
      assert.equal((await (await request(streamPath)).json()).chat.messages.length, 2)
      assert.equal((await (await send(streamRequest)).json()).chatId, streamed.chatId)
      await request(streamPath, own, { method: 'DELETE' })
      const current = (await (await request(path)).json()).chat
      const rename = (session, title, version = current.updatedAt) =>
        request(path, session, {
          method: 'PATCH',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ title, version }),
        })
      assert.equal((await rename(other, 'Wrong user')).status, 404)
      assert.equal((await rename(own, '  ')).status, 400)
      assert.equal((await rename(own, 'New title')).status, 200)
      assert.equal((await rename(own, 'Stale title')).status, 409)
      assert.equal((await (await request(path)).json()).chat.title, 'New title')
      assert.equal((await request(path, own, { method: 'DELETE' })).status, 204)
      assert.equal((await request(path)).status, 404)
      assert.deepEqual(await (await request('/api/chats')).json(), { chats: [] })
    } finally {
      if (app && app.exitCode === null) {
        app.kill('SIGTERM')
        await appExit
      }
      await new Promise((resolve) => model.close(resolve))
      await prisma.user.deleteMany({ where: { email: { in: emails } } })
      await prisma.$disconnect()
    }
  },
)
