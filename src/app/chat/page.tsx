'use client'
import { useSession, signOut } from 'next-auth/react'
import Link from 'next/link'
import Workspace from '../workspace'
export default function Chat() {
  const { data, status } = useSession()
  if (status === 'loading') return <p className="loading">Opening your workspace…</p>
  if (!data)
    return (
      <main className="loading">
        Sign in to open your conversations. <Link href="/">Go to sign in</Link>
      </main>
    )
  return (
    <Workspace
      key={data.user?.id}
      account={data.user?.name || 'Your account'}
      logout={() => signOut({ callbackUrl: '/' })}
    />
  )
}
