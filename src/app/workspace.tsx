'use client'
import { lines } from '../lib/stream'
import Link from 'next/link'
import { useState, useRef, useEffect, useCallback } from 'react'
import {
  ArrowUp,
  BookOpen,
  Check,
  ChevronRight,
  Copy,
  Download,
  FileText,
  FolderOpen,
  LogOut,
  Menu,
  Moon,
  Paperclip,
  Pencil,
  Plus,
  Search,
  Square,
  Sun,
  Trash2,
  X,
} from 'lucide-react'
import { context, examples, rank, type Passage, type Source } from '../lib/sources'
type Chat = { title: string; id: string; updatedAt: string }
type Message = { role: 'user' | 'assistant'; content: string; html?: string; passages?: Passage[] }
type Thread = { messages: Message[]; sources: Source[] }
type Props = { account?: string; logout?: () => void }
const formats = '.txt,.md,.json'
const welcome = [
  'What did participants want to verify?',
  'When will the pilot open?',
  'Which features support keyboard navigation?',
]
const prompts = [
  'Summarize the main points with evidence.',
  'Compare the documents and flag discrepancies.',
  'List deadlines, owners and unresolved questions.',
]
const errorText = (e: unknown) =>
  e instanceof Error ? e.message : 'Something went wrong. Please retry.'
async function api(url: string, init?: RequestInit, onDelta?: (s: string) => void) {
  const response = await fetch(url, init)
  if (response.body && response.headers.get('content-type')?.includes('application/x-ndjson')) {
    for await (const line of lines(response.body)) {
      if (!line) continue
      const item = JSON.parse(line)
      if (item.error) throw Error(item.error)
      if (item.chatId) return item
      if (typeof item.delta === 'string') onDelta?.(item.delta)
    }
    throw Error('No saved response received. Please retry.')
  }
  if (response.status === 204) return {}
  const data = await response.json().catch(() => null)
  if (!data || !response.ok) throw Error(data?.error || 'Could not reach the server. Try again.')
  return data
}
function address(id?: string) {
  const url = new URL(location.href)
  if (id) url.searchParams.set('chat', id)
  else url.searchParams.delete('chat')
  history.replaceState(null, '', url)
}
function download(text: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/markdown' }))
  a.download = 'aist-notes.md'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
export default function Workspace({ account, logout }: Props) {
  const demo = !account
  const [partial, setPartial] = useState('')
  const [dark, setDark] = useState(false),
    [side, setSide] = useState(false),
    [busy, setBusy] = useState(''),
    [error, setError] = useState('')
  const [query, setQuery] = useState(''),
    [input, setInput] = useState(''),
    [copied, setCopied] = useState(-1)
  const [chats, setChats] = useState<Chat[]>([]),
    [chat, setChat] = useState<Chat | null>(null)
  const [messages, setMessages] = useState<Message[]>([]),
    [sources, setSources] = useState<Source[]>(demo ? examples : [])
  const [preview, setPreview] = useState<Source | null>(null)
  const threads = useRef(new Map<string, Thread>()),
    pending = useRef<AbortController | null>(null),
    retry = useRef({ key: '', id: '' })
  const field = useRef<HTMLTextAreaElement>(null),
    search = useRef<HTMLInputElement>(null),
    upload = useRef<HTMLInputElement>(null),
    end = useRef<HTMLDivElement>(null),
    dialog = useRef<HTMLDialogElement>(null)
  const update = (c: Chat) => {
    setChat(c)
    setChats((list) => [c, ...list.filter((v) => v.id !== c.id)])
  }
  const begin = useCallback((label: string) => {
    pending.current?.abort()
    const controller = new AbortController()
    pending.current = controller
    setBusy(label)
    setError('')
    return controller.signal
  }, [])
  const finish = (signal: AbortSignal) => {
    if (!signal.aborted) {
      setBusy('')
      pending.current = null
    }
  }
  const open = useCallback(
    async (id: string) => {
      const signal = begin('Loading conversation')
      try {
        const c = await api('/api/chats/' + encodeURIComponent(id), { signal })
        if (signal.aborted) return
        setChat({ id: c.chat.id, title: c.chat.title, updatedAt: c.chat.updatedAt })
        setMessages(c.chat.messages)
        setInput('')
        setSources([])
        setSide(false)
        address(id)
      } catch (e) {
        if (!signal.aborted) setError(errorText(e))
      } finally {
        finish(signal)
      }
    },
    [begin],
  )
  useEffect(() => {
    try {
      setDark(localStorage.getItem('aist-theme') === 'dark')
    } catch {}
    if (demo) return
    const signal = begin('Loading history')
    api('/api/chats', { signal })
      .then((data) => {
        if (signal.aborted) return
        setChats(data.chats)
        const id = new URLSearchParams(location.search).get('chat')
        if (id) void open(id)
      })
      .catch((e) => {
        if (!signal.aborted) setError(errorText(e))
      })
      .finally(() => finish(signal))
    return () => pending.current?.abort()
  }, [begin, demo, open])
  useEffect(() => {
    if (preview) dialog.current?.showModal()
  }, [preview])
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' })
  }, [messages, busy, partial])
  useEffect(() => {
    const keys = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key === 'k') {
        event.preventDefault()
        setSide(true)
        requestAnimationFrame(() => search.current?.focus())
      }
      if (event.key === 'Escape') setSide(false)
    }
    window.addEventListener('keydown', keys)
    return () => window.removeEventListener('keydown', keys)
  }, [])
  function fresh() {
    setSide(false)
    setInput('')
    setChat(null)
    setMessages([])
    setSources([])
    setError('')
    retry.current = { key: '', id: '' }
    if (!demo) address()
    field.current?.focus()
  }
  function select(c: Chat) {
    if (!demo) return void open(c.id)
    const thread = threads.current.get(c.id)
    if (thread) {
      setMessages(thread.messages)
      setSources(thread.sources)
      setChat(c)
      setSide(false)
      setInput('')
      setError('')
    }
  }
  async function edit(remove: boolean) {
    if (!chat || busy) return
    const title = remove ? chat.title : prompt('Conversation title', chat.title)?.trim()
    if (!title) return
    if (title.length > 100) return setError('Use at most 100 characters.')
    if (remove && !confirm('Delete this conversation and all of its messages?')) return
    const signal = begin('Updating conversation')
    try {
      const data = demo
        ? { chat: { ...chat, title } }
        : await api('/api/chats/' + chat.id, {
            method: remove ? 'DELETE' : 'PATCH',
            signal,
            headers: { 'Content-Type': 'application/json' },
            body: remove ? undefined : JSON.stringify({ title, version: chat.updatedAt }),
          })
      if (remove) {
        threads.current.delete(chat.id)
        setChats((v) => v.filter((c) => c.id !== chat.id))
        fresh()
      } else update(data.chat)
    } catch (e) {
      setError(errorText(e))
    } finally {
      finish(signal)
    }
  }
  async function add(files: File[]) {
    if (!files.length || busy) return
    if (files.length + sources.length > 3)
      return setError('Attach up to three sources. Remove a source first.')
    const signal = begin('Reading documents')
    try {
      const next: Source[] = []
      for (const file of files) {
        if (!file.size || file.size > 4194304) throw Error('Choose a nonempty file up to 4 MiB.')
        if (demo && !/\.(txt|md|json)$/i.test(file.name))
          throw Error('The local demo accepts TXT, MD and JSON. Sign in for PDF and DOCX.')
        const form = new FormData()
        form.append('file', file)
        const text = demo
          ? (await file.text()).trim().slice(0, 100000)
          : (await api('/api/upload', { method: 'POST', body: form, signal })).file.content
        if (!text) throw Error('No readable text in this document.')
        next.push({ name: file.name, text })
      }
      if (!signal.aborted) setSources([...sources, ...next])
    } catch (e) {
      if (!signal.aborted) setError(errorText(e))
    } finally {
      finish(signal)
    }
  }

  async function send(question: string) {
    const q = question.trim()
    if (!q || pending.current) return
    if (demo && !sources.length) return setError('Add text or load the sample documents first.')
    const signal = begin(demo ? 'Searching passages' : 'Waiting for the model')
    const refs = rank(sources, q)
    const evidence = context(refs)
    const key = JSON.stringify([chat?.id, chat?.updatedAt, q, evidence])
    if (retry.current.key !== key) retry.current = { key, id: crypto.randomUUID() }
    setInput(q)
    try {
      const result = demo
        ? null
        : await api(
            '/api/chat',
            {
              method: 'POST',
              signal,
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                message: q,
                chatId: chat?.id,
                chatVersion: chat?.updatedAt,
                requestId: retry.current.id,
                fileContext: evidence,
                stream: true,
              }),
            },
            (part) => {
              if (!signal.aborted) setPartial((s) => s + part)
            },
          )
      if (signal.aborted) return
      const current = {
        id: result?.chatId ?? chat?.id ?? crypto.randomUUID(),
        title: chat?.title ?? q.slice(0, 72),
        updatedAt: result?.chatVersion ?? new Date().toISOString(),
      }
      const reply: Message = demo
        ? {
            role: 'assistant',
            content: refs
              .slice(0, 2)
              .map((p) => '[' + p.id + '] ' + p.quote)
              .join('\n\n'),
            passages: refs.slice(0, 2),
          }
        : { role: 'assistant', content: result.message, html: result.messageHtml, passages: refs }
      const next: Message[] = [...messages, { role: 'user', content: q }, reply]
      if (demo) threads.current.set(current.id, { messages: next, sources })
      else address(current.id)
      update(current)
      setMessages(next)
      setInput('')
      retry.current = { key: '', id: '' }
    } catch (e) {
      if (!signal.aborted) setError(errorText(e))
    } finally {
      if (!signal.aborted) setPartial('')
      finish(signal)
    }
  }
  function stop() {
    setPartial('')
    pending.current?.abort()
    pending.current = null
    setBusy('')
    setError('Stopped waiting. Reopen the conversation to check whether the reply was saved.')
  }
  const inspect = (name: string, text: string) => setPreview({ name, text })
  const filtered = chats.filter((c) => c.title.toLowerCase().includes(query.toLowerCase()))
  return (
    <main
      className={'desk' + (dark ? ' dark' : '')}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        void add(Array.from(e.dataTransfer.files))
      }}
    >
      {side && <button className="shade" aria-label="Close menu" onClick={() => setSide(false)} />}
      <aside className={side ? 'visible' : ''}>
        <Link href="/" className="brand">
          <i />
          AIST
        </Link>
        <button className="primary" disabled={!!busy} onClick={fresh}>
          <Plus /> New conversation
        </button>
        <label className="find">
          <Search />
          <input
            placeholder="Search recent chats"
            ref={search}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <kbd>⌘K</kbd>
        </label>
        <small>RECENT</small>
        <div className="recent">
          {!filtered.length && (
            <p>{query ? 'No matches' : 'Your conversations will appear here.'}</p>
          )}
          {filtered.map((c) => (
            <button
              key={c.id}
              disabled={!!busy}
              className={c.id === chat?.id ? 'selected' : ''}
              onClick={() => select(c)}
            >
              {c.title}
            </button>
          ))}
        </div>
        <button
          onClick={() => {
            setDark(!dark)
            try {
              localStorage.setItem('aist-theme', dark ? 'light' : 'dark')
            } catch {}
          }}
        >
          {dark ? <Sun /> : <Moon />}
          {dark ? 'Light' : 'Dark'} theme
        </button>
        {demo ? (
          <Link href="/" className="account">
            Exit local demo <LogOut />
          </Link>
        ) : (
          <button className="account" title="Sign out" onClick={logout}>
            {account}
            <LogOut />
          </button>
        )}
      </aside>
      <section className="work">
        <header>
          <button aria-label="Open menu" className="hamburger" onClick={() => setSide(true)}>
            <Menu />
          </button>
          <b>{chat?.title || 'Research workspace'}</b>
          <span>{demo ? 'Local demo' : 'AI chat'}</span>
          {chat && (
            <>
              <button title="Rename" disabled={!!busy} onClick={() => edit(false)}>
                <Pencil />
              </button>
              <button
                title="Export Markdown"
                onClick={() =>
                  download(
                    '# ' +
                      chat.title +
                      '\n\n' +
                      messages
                        .map(
                          (m) =>
                            '## ' +
                            (m.role === 'user' ? 'You' : demo ? 'Local search' : 'AIST') +
                            '\n\n' +
                            m.content,
                        )
                        .join('\n\n'),
                  )
                }
              >
                <Download />
              </button>
              <button title="Delete" disabled={!!busy} onClick={() => edit(true)}>
                <Trash2 />
              </button>
            </>
          )}
        </header>
        <section className="stream">
          <div className="thread">
            {!messages.length && !partial && (
              <div className="empty">
                <div className="symbol">
                  <BookOpen />
                </div>
                <small>{demo ? 'LOCAL PASSAGE SEARCH' : 'DOCUMENT ASSISTANT'}</small>
                <h1>{demo ? 'Explore the evidence.' : 'What are you reading?'}</h1>
                <p>
                  {demo
                    ? 'Try a sample question or add your own text. Results are excerpts ranked in your browser. No model is called.'
                    : 'Attach up to three sources or start a conversation. Check answers against the supporting passages.'}
                </p>
                <div className="ideas">
                  {(demo ? welcome : prompts).map((q) => (
                    <button
                      key={q}
                      disabled={!!busy}
                      onClick={() => (demo ? send(q) : setInput(q))}
                    >
                      {q}
                      <ChevronRight />
                    </button>
                  ))}
                </div>
              </div>
            )}
            {messages.map((m, i) => (
              <article className={m.role} key={i}>
                <small>{m.role === 'user' ? 'YOU' : demo ? 'LOCAL MATCHES' : 'AIST'}</small>
                {m.html ? (
                  <div className="prose" dangerouslySetInnerHTML={{ __html: m.html }} />
                ) : (
                  <div className="plain">{m.content}</div>
                )}
                <div className="tools">
                  {m.passages?.map((p) => (
                    <button
                      title={p.name}
                      key={p.id}
                      onClick={() => inspect(p.id + ' · ' + p.name, p.quote)}
                    >
                      <BookOpen />
                      {p.id}
                    </button>
                  ))}
                  <button
                    title="Copy message"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(m.content)
                        setCopied(i)
                        setTimeout(() => setCopied(-1), 1400)
                      } catch {
                        setError('Clipboard unavailable. Select the text to copy it.')
                      }
                    }}
                  >
                    {copied === i ? <Check /> : <Copy />}
                  </button>
                  {m.role === 'user' && (
                    <button
                      title="Reuse question"
                      disabled={!!busy}
                      onClick={() => {
                        setInput(m.content)
                        field.current?.focus()
                      }}
                    >
                      <Pencil />
                    </button>
                  )}
                </div>
              </article>
            ))}
            {partial ? (
              <article className="plain">{partial}</article>
            ) : (
              busy && <p role="status">{busy}…</p>
            )}
            <div ref={end} />
          </div>
        </section>
        <section className="composer">
          {error && (
            <div role="alert">
              {error}
              <button aria-label="Dismiss" onClick={() => setError('')}>
                <X />
              </button>
            </div>
          )}
          <div className="compose">
            <div className="tools">
              {sources.map((s, i) => (
                <div className="chip" key={i}>
                  <button onClick={() => inspect(s.name, s.text)}>
                    <FileText />
                    {s.name}
                  </button>
                  <button
                    aria-label={'Remove ' + s.name}
                    disabled={!!busy}
                    onClick={() => setSources(sources.filter((_, idx) => idx !== i))}
                  >
                    <X />
                  </button>
                </div>
              ))}
            </div>
            <textarea
              ref={field}
              value={input}
              maxLength={8000}
              disabled={!!busy}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  void send(input)
                }
              }}
              placeholder={demo ? 'Search your sources…' : 'Ask AIST…'}
            />
            <div className="buttons">
              <input
                ref={upload}
                hidden
                type="file"
                multiple
                accept={demo ? formats : formats + ',.docx,.pdf'}
                onChange={(e) => {
                  void add(Array.from(e.target.files ?? []))
                  e.target.value = ''
                }}
              />
              <button
                disabled={!!busy || sources.length >= 3}
                title="Add documents"
                onClick={() => upload.current?.click()}
              >
                <Paperclip />
                Attach
              </button>
              {sources.length > 0 ? (
                <button onClick={() => inspect('Selected passages', context(rank(sources, input)))}>
                  <FolderOpen />
                  Preview
                </button>
              ) : demo ? (
                <button onClick={() => setSources(examples)}>Load sample</button>
              ) : null}
              {busy === 'Waiting for the model' ? (
                <button className="go" title="Stop" onClick={stop}>
                  <Square />
                </button>
              ) : (
                <button
                  className="go"
                  title="Send"
                  disabled={!!busy || !input.trim()}
                  onClick={() => send(input)}
                >
                  <ArrowUp />
                </button>
              )}
            </div>
          </div>
          <p>
            {demo
              ? 'TXT, MD or JSON · This demo resets on reload.'
              : 'Source text goes to your model provider. Replies are saved. Reattach files after reopening.'}
          </p>
        </section>
      </section>
      <dialog ref={dialog} onClose={() => setPreview(null)}>
        <header>
          <b>{preview?.name}</b>
          <button aria-label="Close" onClick={() => dialog.current?.close()}>
            <X />
          </button>
        </header>
        <pre>{preview?.text}</pre>
      </dialog>
    </main>
  )
}
