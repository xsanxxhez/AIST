import { NextRequest, NextResponse } from 'next/server'
import { getToken } from 'next-auth/jwt'
import { chatFields, findChatOwner, messageFields } from '@/lib/chat-history'
import { prisma } from '@/lib/db'
import { renderMarkdown } from '@/lib/markdown'

type Context = { params: Promise<{ id: string }> }
const notFound = () => NextResponse.json({ error: 'Conversation not found.' }, { status: 404 })

export async function GET(request: NextRequest, { params }: Context) {
  const token = await getToken({ req: request })
  if (!token?.sub || !token.email) {
    return NextResponse.json({ error: 'Sign in to continue.' }, { status: 401 })
  }

  try {
    const { id } = await params
    const owner = await findChatOwner(token.email)
    if (!owner) return notFound()

    const chat = await prisma.chat.findUnique({
      where: { id, userId: owner.id },
      select: {
        ...chatFields,
        messages: {
          where: { role: { in: ['user', 'assistant'] } },
          select: messageFields,
          orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        },
      },
    })

    if (!chat) return notFound()
    const messages = await Promise.all(
      chat.messages.map(async (message) => ({
        ...message,
        ...(message.role === 'assistant' ? { html: await renderMarkdown(message.content) } : {}),
      })),
    )
    return NextResponse.json(
      { chat: { ...chat, messages } },
      { headers: { 'Cache-Control': 'private, no-store' } },
    )
  } catch (error) {
    console.error('Unable to load chat', error)
    return NextResponse.json({ error: 'Could not load the conversation.' }, { status: 500 })
  }
}

export async function DELETE(request: NextRequest, { params }: Context) {
  const token = await getToken({ req: request })
  if (!token?.sub || !token.email) {
    return NextResponse.json({ error: 'Sign in to continue.' }, { status: 401 })
  }

  try {
    const { id } = await params
    const owner = await findChatOwner(token.email)
    if (!owner) return notFound()

    const result = await prisma.chat.deleteMany({ where: { id, userId: owner.id } })
    return result.count ? new NextResponse(null, { status: 204 }) : notFound()
  } catch (error) {
    console.error('Unable to delete chat', error)
    return NextResponse.json({ error: 'Could not delete the conversation.' }, { status: 500 })
  }
}

export async function PATCH(request: NextRequest, { params }: Context) {
  const token = await getToken({ req: request })
  if (!token?.sub || !token.email)
    return NextResponse.json({ error: 'Sign in to continue.' }, { status: 401 })
  const body = await request.json().catch(() => null)
  const title = typeof body?.title === 'string' ? body.title.trim() : ''
  if (!title || title.length > 100 || typeof body?.version !== 'string')
    return NextResponse.json(
      { error: 'Enter a title of 1 to 100 characters and the current version.' },
      { status: 400 },
    )
  const { id } = await params
  const owner = await findChatOwner(token.email)
  if (!owner) return notFound()
  const chat = await prisma.chat.findUnique({ where: { id, userId: owner.id }, select: chatFields })
  if (!chat) return notFound()
  const conflict = () =>
    NextResponse.json({ error: 'Conversation changed. Reopen it and try again.' }, { status: 409 })
  if (chat.updatedAt.toISOString() !== body.version) return conflict()
  const updatedAt = new Date(Math.max(Date.now(), chat.updatedAt.getTime() + 1))
  const result = await prisma.chat.updateMany({
    where: { id, userId: owner.id, updatedAt: chat.updatedAt },
    data: { title, updatedAt },
  })
  if (!result.count) return conflict()
  return NextResponse.json(
    { chat: { id, title, updatedAt } },
    { headers: { 'Cache-Control': 'private, no-store' } },
  )
}
