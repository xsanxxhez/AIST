import { NextRequest, NextResponse } from 'next/server'
import { getToken } from 'next-auth/jwt'
import { chatFields, findChatOwner } from '@/lib/chat-history'
import { prisma } from '@/lib/db'

export async function GET(request: NextRequest) {
  const token = await getToken({ req: request })
  if (!token?.sub || !token.email) {
    return NextResponse.json({ error: 'Sign in to continue.' }, { status: 401 })
  }

  try {
    const owner = await findChatOwner(token.email)
    const chats = owner
      ? await prisma.chat.findMany({
          where: { userId: owner.id },
          orderBy: [{ updatedAt: 'desc' }, { id: 'desc' }],
          select: chatFields,
          take: 50,
        })
      : []
    return NextResponse.json({ chats }, { headers: { 'Cache-Control': 'private, no-store' } })
  } catch (error) {
    console.error('Unable to list chats', error)
    return NextResponse.json({ error: 'Could not load conversation history.' }, { status: 500 })
  }
}
