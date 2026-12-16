import { NextRequest, NextResponse } from 'next/server';
import { getToken } from 'next-auth/jwt';
import { chatFields, findChatOwner, messageFields } from '@/lib/chat-history';
import { prisma } from '@/lib/db';
import { renderMarkdown } from '@/lib/markdown';

type Context = { params: Promise<{ id: string }> };
const notFound = () => NextResponse.json({ error: 'Чат не найден' }, { status: 404 });

export async function GET(request: NextRequest, { params }: Context) {
  const token = await getToken({ req: request });
  if (!token?.sub || !token.email) {
    return NextResponse.json({ error: 'Не авторизован' }, { status: 401 });
  }

  try {
    const { id } = await params;
    const owner = await findChatOwner(token.email);
    if (!owner) return notFound();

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
    });

    if (!chat) return notFound();
    const messages = await Promise.all(chat.messages.map(async message => ({
      ...message,
      ...(message.role === 'assistant' ? { html: await renderMarkdown(message.content) } : {}),
    })));
    return NextResponse.json({ chat: { ...chat, messages } }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (error) {
    console.error('Unable to load chat', error);
    return NextResponse.json({ error: 'Не удалось загрузить чат' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest, { params }: Context) {
  const token = await getToken({ req: request });
  if (!token?.sub || !token.email) {
    return NextResponse.json({ error: 'Не авторизован' }, { status: 401 });
  }

  try {
    const { id } = await params;
    const owner = await findChatOwner(token.email);
    if (!owner) return notFound();

    const result = await prisma.chat.deleteMany({ where: { id, userId: owner.id } });
    return result.count ? new NextResponse(null, { status: 204 }) : notFound();
  } catch (error) {
    console.error('Unable to delete chat', error);
    return NextResponse.json({ error: 'Не удалось удалить чат' }, { status: 500 });
  }
}
