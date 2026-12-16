'use client'

import { useSession, signOut } from 'next-auth/react'
import Image from 'next/image'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useState, useRef } from 'react'

type Message = {
  role: 'user' | 'assistant'
  content: string
  timestamp: string
  html?: string // HTML версия сообщения для markdown
}

type FileContext = {
  content: string
  filename: string
  fileType: string
}

type SavedChat = { id: string; title: string; updatedAt: string }
type SavedMessage = Omit<Message, 'timestamp'> & { createdAt: string }

function updateChatUrl(id: string | null) {
  const url = new URL(window.location.href)
  if (id) url.searchParams.set('chat', id)
  else url.searchParams.delete('chat')
  window.history.replaceState(null, '', url)
}

async function responseError(response: Response, fallback: string) {
  const data = await response.json().catch(() => null)
  return new Error(data?.error || fallback)
}

// SVG иконки (замена для lucide-react)
const SendIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z"/>
  </svg>
)

const UploadIcon = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>
  </svg>
)

const CloseIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M18 6L6 18M6 6l12 12"/>
  </svg>
)

const LogoutIcon = () => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>
  </svg>
)

const FileIcon = () => (
  <svg width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/>
    <polyline points="14,2 14,8 20,8"/>
  </svg>
)

const LoadingSpinner = () => (
  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83" strokeLinecap="round"/>
  </svg>
)

const UserIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/>
    <circle cx="12" cy="7" r="4"/>
  </svg>
)

export default function ChatPage() {
  const { data: session, status } = useSession()
  const router = useRouter()
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [activeChat, setActiveChat] = useState<SavedChat | null>(null)
  const [chats, setChats] = useState<SavedChat[]>([])
  const [historyOpen, setHistoryOpen] = useState(false)
  const [historyLoading, setHistoryLoading] = useState(true)
  const [historyError, setHistoryError] = useState('')
  const [error, setError] = useState('')
  const inFlight = useRef(false)
  const pendingTurn = useRef<{ id: string; key: string } | null>(null)
  const [fileContext, setFileContext] = useState<FileContext | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const messagesEndRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const refreshChats = useCallback(async (signal?: AbortSignal) => {
    setHistoryLoading(true)
    setHistoryError('')
    try {
      const response = await fetch('/api/chats', { signal })
      if (!response.ok) throw await responseError(response, 'Не удалось загрузить историю')
      const data: { chats: SavedChat[] } = await response.json()
      setChats(data.chats)
    } catch (error) {
      if (!signal?.aborted) setHistoryError(error instanceof Error ? error.message : 'История недоступна')
    } finally {
      if (!signal?.aborted) setHistoryLoading(false)
    }
  }, [])

  const openChat = useCallback(async (id: string, signal?: AbortSignal) => {
    if (inFlight.current) return
    inFlight.current = true
    setIsLoading(true)
    setError('')
    try {
      const response = await fetch('/api/chats/' + encodeURIComponent(id), { signal })
      if (!response.ok) throw await responseError(response, 'Не удалось открыть чат')
      const data: { chat: SavedChat & { messages: SavedMessage[] } } = await response.json()
      const { messages: saved, ...chat } = data.chat
      setActiveChat(chat)
      setMessages(saved.map(({ role, content, html, createdAt }) => ({ role, content, html, timestamp: createdAt })))
      setInput('')
      setFileContext(null)
      setHistoryOpen(false)
      pendingTurn.current = null
      updateChatUrl(id)
    } catch (error) {
      if (!signal?.aborted) setError(error instanceof Error ? error.message : 'Чат недоступен')
    } finally {
      inFlight.current = false
      if (!signal?.aborted) setIsLoading(false)
    }
  }, [])

  useEffect(() => {
    if (status === 'unauthenticated') router.push('/')
    if (status !== 'authenticated') return

    const controller = new AbortController()
    void refreshChats(controller.signal)
    const chat = new URLSearchParams(window.location.search).get('chat')
    if (chat) void openChat(chat, controller.signal)
    return () => controller.abort()
  }, [status, router, refreshChats, openChat])

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const startNewChat = () => {
    if (inFlight.current) return
    setActiveChat(null)
    setMessages([])
    setInput('')
    setFileContext(null)
    setError('')
    setHistoryOpen(false)
    pendingTurn.current = null
    updateChatUrl(null)
  }

  const deleteActiveChat = async () => {
    if (!activeChat || inFlight.current || !window.confirm('Удалить чат и все сообщения в нём?')) return
    inFlight.current = true
    setIsLoading(true)
    setError('')
    try {
      const response = await fetch('/api/chats/' + encodeURIComponent(activeChat.id), { method: 'DELETE' })
      if (!response.ok) throw await responseError(response, 'Не удалось удалить чат')
      inFlight.current = false
      startNewChat()
      setChats(current => current.filter(chat => chat.id !== activeChat.id))
      void refreshChats()
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Не удалось удалить чат')
    } finally {
      inFlight.current = false
      setIsLoading(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    const question = input.trim()
    if (!question || inFlight.current) return

    const key = JSON.stringify([activeChat?.id, question, fileContext?.content])
    if (pendingTurn.current?.key !== key) pendingTurn.current = { id: crypto.randomUUID(), key }

    const userMessage: Message = { role: 'user', content: question, timestamp: new Date().toISOString() }
    const optimistic = [...messages, userMessage]
    inFlight.current = true
    setMessages(optimistic)
    setInput('')
    setError('')
    setIsLoading(true)

    try {
      const response = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: question,
          chatId: activeChat?.id,
          chatVersion: activeChat?.updatedAt,
          requestId: pendingTurn.current.id,
          fileContext: fileContext?.content,
        }),
      })
      if (!response.ok) throw await responseError(response, 'Не удалось отправить сообщение')
      const data = await response.json()
      const chat: SavedChat = {
        id: data.chatId,
        title: activeChat?.title ?? [...question.replace(/\s+/g, ' ')].slice(0, 72).join(''),
        updatedAt: data.chatVersion,
      }
      setMessages([...optimistic, {
        role: 'assistant',
        content: data.message,
        html: data.messageHtml,
        timestamp: data.timestamp,
      }])
      setActiveChat(chat)
      setChats(current => [chat, ...current.filter(item => item.id !== chat.id)].slice(0, 50))
      updateChatUrl(chat.id)
      pendingTurn.current = null
    } catch (error) {
      setMessages(messages)
      setInput(question)
      setError(error instanceof Error ? error.message : 'Не удалось отправить сообщение')
    } finally {
      inFlight.current = false
      setIsLoading(false)
    }
  }

  const handleFileUpload = async (file: File) => {
    if (inFlight.current) return
    inFlight.current = true
    setError('')
    setIsLoading(true)

    const formData = new FormData()
    formData.append('file', file)

    try {
      const response = await fetch('/api/upload', {
        method: 'POST',
        body: formData,
      })

      if (!response.ok) {
        const errorData = await response.json()
        throw new Error(errorData.error || 'Ошибка загрузки')
      }

      const data = await response.json()

      setFileContext({
        content: data.file.content,
        filename: data.file.originalName,
        fileType: data.file.mimeType
      })

    } catch (error) {
      setError(error instanceof Error ? error.message : 'Не удалось загрузить файл')
    } finally {
      inFlight.current = false
      setIsLoading(false)
    }
  }

  const handleFileInput = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (file) void handleFileUpload(file)
    event.target.value = ''
  }

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(true)
  }

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(false)
  }

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault()
    setIsDragging(false)

    const files = e.dataTransfer.files
    if (files.length > 0) {
      handleFileUpload(files[0])
    }
  }

  const clearFileContext = () => {
    setFileContext(null)
  }

  const formatTime = (date: string) => {
    return new Date(date).toLocaleTimeString('ru-RU', {
      hour: '2-digit',
      minute: '2-digit'
    })
  }

  const getFileIcon = (fileType: string) => {
    if (fileType === 'application/pdf') return '📕'
    if (fileType.includes('word')) return '📘'
    if (fileType.includes('image')) return '🖼️'
    return '📄'
  }

  if (status === 'loading') {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 border-4 border-blue-500 border-t-transparent rounded-full animate-spin"></div>
          <p className="text-white text-lg font-light">Загрузка...</p>
        </div>
      </div>
    )
  }

  if (!session) {
    return null
  }

  return (
    <div className="h-dvh bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 flex flex-col">
      {/* Header */}
      <header className="border-b border-white/10 bg-white/5 backdrop-blur-xl">
        <div className="h-16 px-6 flex items-center justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <button type="button" className="rounded-lg border border-white/15 px-3 py-2 text-sm text-white lg:hidden"
              aria-expanded={historyOpen} aria-controls="chat-history" onClick={() => setHistoryOpen(open => !open)}>
              Чаты
            </button>
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 bg-gradient-to-r from-blue-500 to-purple-600 rounded-lg flex items-center justify-center">
                <span className="text-white font-bold text-sm">AI</span>
              </div>
              <h1 className="text-xl font-bold text-white">/AIST</h1>
            </div>

            {fileContext && (
              <div className="hidden md:flex items-center gap-2 px-3 py-1.5 bg-white/10 rounded-full border border-white/20">
                <span className="text-sm">{getFileIcon(fileContext.fileType)}</span>
                <span className="text-white text-sm font-medium max-w-xs truncate">
                  {fileContext.filename}
                </span>
                <button
                  onClick={clearFileContext}
                  className="text-white/60 hover:text-white transition-colors"
                >
                  <CloseIcon />
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-4">
            <div className="flex items-center gap-3">
              {session.user?.image && (
                <Image src={session.user.image} width={32} height={32} alt=""
                  unoptimized className="h-8 w-8 rounded-full border-2 border-white/20" />
              )}
              <span className="text-white text-sm font-medium hidden sm:block">
                {session.user?.name}
              </span>
            </div>
            <button
              onClick={() => signOut()}
              className="p-2 text-white/60 hover:text-white hover:bg-white/10 rounded-lg transition-all duration-200"
              title="Выйти"
            >
              <LogoutIcon />
            </button>
          </div>
        </div>
      </header>

      <div className="relative flex min-h-0 flex-1">
        <aside id="chat-history" aria-label="История чатов"
          className={`${historyOpen ? 'flex' : 'hidden'} absolute inset-y-0 left-0 z-10 w-72 max-w-[85vw] flex-col border-r border-white/10 bg-slate-950/95 p-4 text-white shadow-xl lg:static lg:flex lg:shadow-none`}>
          <button type="button" disabled={isLoading} onClick={startNewChat}
            className="rounded-xl bg-blue-500/20 px-4 py-3 text-left font-semibold hover:bg-blue-500/30 disabled:opacity-50">
            + Новый чат
          </button>
          <div className="mt-5 flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">Недавние чаты</h2>
            <button type="button" disabled={historyLoading} onClick={() => void refreshChats()}
              className="rounded px-2 py-1 text-xs text-blue-200 hover:bg-white/10 disabled:opacity-50">
              Обновить
            </button>
          </div>
          <nav className="mt-2 min-h-0 flex-1 space-y-1 overflow-y-auto" aria-label="Недавние чаты">
            {historyError && <p role="status" className="px-2 py-2 text-sm text-rose-200">{historyError}</p>}
            {historyLoading && chats.length === 0 && <p className="px-2 py-2 text-sm text-white/60">Загрузка…</p>}
            {!historyLoading && !historyError && chats.length === 0 && (
              <p className="px-2 py-2 text-sm text-white/60">Здесь появятся сохранённые чаты.</p>
            )}
            {chats.map(chat => (
              <button key={chat.id} type="button" title={chat.title} disabled={isLoading}
                aria-current={activeChat?.id === chat.id ? 'true' : undefined}
                onClick={() => void openChat(chat.id)}
                className="w-full truncate rounded-lg px-3 py-2.5 text-left text-sm text-white/80 hover:bg-white/10 aria-[current=true]:bg-white/15 disabled:opacity-50">
                {chat.title}
              </button>
            ))}
          </nav>
          {activeChat && (
            <button type="button" disabled={isLoading} onClick={() => void deleteActiveChat()}
              className="mt-2 rounded-lg px-3 py-2 text-left text-sm text-rose-200 hover:bg-rose-500/10 disabled:opacity-50">
              Удалить текущий чат
            </button>
          )}
        </aside>

        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
        {/* Messages */}
        <div
          className={`flex-1 overflow-y-auto p-6 transition-all duration-200 ${
            isDragging ? 'bg-blue-500/10 border-2 border-dashed border-blue-400' : ''
          }`}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
        >
          <div className="max-w-4xl mx-auto space-y-6">
            {messages.length === 0 ? (
              <div className="text-center text-white/60 mt-20 space-y-6">
                <div className="w-24 h-24 mx-auto bg-white/5 rounded-3xl flex items-center justify-center border border-white/10">
                  <FileIcon />
                </div>
                <div className="space-y-3">
                  <h2 className="text-2xl font-light text-white">Добро пожаловать в /AIST</h2>
                  <p className="text-lg">Задайте вопрос или загрузите файл для начала работы</p>
                  <div className="flex justify-center gap-4 pt-4">
                    <div className="text-sm bg-white/5 px-3 py-2 rounded-lg border border-white/10">
                      📄 PDF, DOCX, Текст
                    </div>
                    <div className="text-sm bg-white/5 px-3 py-2 rounded-lg border border-white/10">
                      🖼️ Изображения без OCR
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              messages.map((message, index) => (
                <div
                  key={index}
                  className={`flex gap-4 ${
                    message.role === 'user' ? 'flex-row-reverse' : 'flex-row'
                  }`}
                >
                  {/* Avatar */}
                  <div className={`flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center ${
                    message.role === 'user'
                      ? 'bg-gradient-to-r from-blue-500 to-purple-600'
                      : 'bg-gradient-to-r from-gray-600 to-gray-700'
                  }`}>
                    {message.role === 'user' ? (
                      <UserIcon />
                    ) : (
                      <div className="w-3 h-3 bg-white rounded-sm"></div>
                    )}
                  </div>

                  {/* Message */}
                  <div className={`flex flex-col gap-2 max-w-[70%] ${
                    message.role === 'user' ? 'items-end' : 'items-start'
                  }`}>
                    <div className={`px-4 py-3 rounded-2xl ${
                      message.role === 'user'
                        ? 'bg-gradient-to-r from-blue-500 to-purple-600 text-white'
                        : 'bg-white/10 text-white backdrop-blur-xl border border-white/20'
                    }`}>
                      {message.html ? (
                        <div
                          className="prose prose-invert max-w-none break-words"
                          dangerouslySetInnerHTML={{ __html: message.html }}
                        />
                      ) : (
                        <div className="whitespace-pre-wrap break-words">
                          {message.content}
                        </div>
                      )}
                    </div>
                    <div className="text-xs text-white/40 px-1">
                      {formatTime(message.timestamp)}
                    </div>
                  </div>
                </div>
              ))
            )}

            {/* Loading Indicator */}
            {isLoading && (
              <div className="flex gap-4">
                <div className="w-8 h-8 rounded-full bg-gradient-to-r from-gray-600 to-gray-700 flex items-center justify-center">
                  <div className="w-3 h-3 bg-white rounded-sm"></div>
                </div>
                <div className="bg-white/10 backdrop-blur-xl border border-white/20 rounded-2xl px-4 py-3">
                  <div className="flex space-x-2">
                    <div className="w-2 h-2 bg-white/60 rounded-full animate-bounce"></div>
                    <div className="w-2 h-2 bg-white/60 rounded-full animate-bounce" style={{ animationDelay: '0.2s' }}></div>
                    <div className="w-2 h-2 bg-white/60 rounded-full animate-bounce" style={{ animationDelay: '0.4s' }}></div>
                  </div>
                </div>
              </div>
            )}
            <div ref={messagesEndRef} />
          </div>
        </div>

        {/* Input Area */}
        <div className="border-t border-white/10 bg-white/5 backdrop-blur-xl p-6">
          <div className="max-w-4xl mx-auto">
            {/* File Context Bar */}
            {fileContext && (
              <div className="flex items-center justify-between mb-4 p-3 bg-white/10 rounded-xl border border-white/20">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 bg-white/10 rounded-lg flex items-center justify-center">
                    <span className="text-sm">{getFileIcon(fileContext.fileType)}</span>
                  </div>
                  <div>
                    <p className="text-white text-sm font-medium">{fileContext.filename}</p>
                    <p className="text-white/40 text-xs">{fileContext.content ? 'Текст файла добавлен к вопросу' : 'Изображение без извлечения текста'}</p>
                  </div>
                </div>
                <button
                  onClick={clearFileContext}
                  className="p-1.5 text-white/40 hover:text-white hover:bg-white/10 rounded-lg transition-all"
                >
                  <CloseIcon />
                </button>
              </div>
            )}

            {error && <p role="alert" className="mb-3 rounded-lg bg-rose-500/10 px-4 py-2 text-sm text-rose-100">{error}</p>}
            <form onSubmit={handleSubmit} className="flex gap-3">
              <input
                type="file"
                ref={fileInputRef}
                onChange={handleFileInput}
                className="hidden"
                accept=".txt,.md,.json,.pdf,.docx,image/*"
              />

              <button
                type="button"
                aria-label="Прикрепить файл"
                onClick={() => fileInputRef.current?.click()}
                disabled={isLoading}
                className="flex-shrink-0 w-12 h-12 bg-white/10 hover:bg-white/20 border border-white/20 rounded-xl flex items-center justify-center text-white/60 hover:text-white transition-all duration-200 disabled:opacity-50"
              >
                <UploadIcon />
              </button>

              <div className="flex-1 relative">
                <input
                  type="text"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="Введите ваш вопрос..."
                  aria-label="Сообщение"
                  maxLength={8000}
                  className="w-full h-12 bg-white/10 border border-white/20 rounded-xl px-4 pr-12 text-white placeholder-white/40 focus:outline-none focus:ring-2 focus:ring-blue-500/50 focus:border-blue-500 transition-all duration-200 backdrop-blur-xl"
                  disabled={isLoading}
                />
              </div>

              <button
                type="submit"
                aria-label="Отправить сообщение"
                disabled={isLoading || !input.trim()}
                className="flex-shrink-0 w-12 h-12 bg-gradient-to-r from-blue-500 to-purple-600 hover:from-blue-600 hover:to-purple-700 rounded-xl flex items-center justify-center text-white transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed shadow-lg shadow-blue-500/25"
              >
                {isLoading ? (
                  <LoadingSpinner />
                ) : (
                  <SendIcon />
                )}
              </button>
            </form>

            {/* Drag & Drop Hint */}
            {isDragging && (
              <div className="absolute inset-0 bg-blue-500/10 border-2 border-dashed border-blue-400 rounded-xl flex items-center justify-center pointer-events-none">
                <div className="text-center text-blue-400">
                  <UploadIcon />
                  <p className="text-lg font-medium">Отпустите файл для загрузки</p>
                </div>
              </div>
            )}
          </div>
        </div>
        </div>
      </div>
    </div>
  )
}
