import { Prisma } from '@prisma/client';
import type { JWT } from 'next-auth/jwt';
import { prisma } from '@/lib/db';

export const messageFields = {
  id: true,
  role: true,
  content: true,
  createdAt: true,
} satisfies Prisma.MessageSelect;

export const chatFields = {
  id: true,
  title: true,
  updatedAt: true,
} satisfies Prisma.ChatSelect;

export function findChatOwner(email: string) {
  return prisma.user.findUnique({ where: { email }, select: { id: true } });
}

export function ensureChatOwner(token: JWT & { email: string }) {
  const { email, name, picture } = token;
  return prisma.user.upsert({
    where: { email },
    update: {},
    create: { email, name, image: picture },
    select: { id: true },
  });
}

export function findSavedTurn(userId: string, turnId: string | null) {
  if (!turnId) return null;
  return prisma.message.findFirst({
    where: { turnId, role: 'assistant', chat: { userId } },
    select: { ...messageFields, chat: { select: chatFields } },
  });
}
