'use client'
import { signIn, useSession } from 'next-auth/react'
import Link from 'next/link'
import { ArrowUpRight, Files, ScanText, History, ArrowRight } from 'lucide-react'
import { useEffect, useState } from 'react'
export default function Home() {
  const { status } = useSession()
  const [failed, setFailed] = useState(false)
  useEffect(() => setFailed(new URLSearchParams(location.search).has('error')), [])
  return (
    <main className="home">
      <nav>
        <b className="brand">
          <i />
          AIST
        </b>
        <a href="https://github.com/xsanxxhez/AIST">
          GitHub <ArrowUpRight />
        </a>
      </nav>
      <section className="hero">
        <div>
          <small>DOCUMENT RESEARCH</small>
          <h1>
            Answers you can
            <br />
            trace <em>back.</em>
          </h1>
          <p>
            Ask a question across your documents. Read the passages behind the answer and keep the
            conversation for later.
          </p>
          <div className="actions">
            {status === 'authenticated' ? (
              <Link className="primary" href="/chat">
                Open workspace <ArrowRight />
              </Link>
            ) : (
              <button
                className="primary"
                onClick={() => signIn('google', { callbackUrl: '/chat' })}
              >
                Continue with Google <ArrowRight />
              </button>
            )}
            <Link className="ghost" href="/demo">
              Explore demo
            </Link>
          </div>
          {failed && (
            <p role="alert">Sign-in failed. Check Google OAuth settings or try the local demo.</p>
          )}
        </div>
        <div className="art" aria-hidden="true">
          <svg viewBox="0 0 500 500">
            {Array.from({ length: 42 }, (_, i) => (
              <ellipse
                key={i}
                cx="250"
                cy="250"
                rx={222 - i * 2.7}
                ry={90 + i * 0.45}
                transform={'rotate(' + i * 3.4 + ' 250 250)'}
                stroke="currentColor"
                fill="none"
                strokeWidth=".85"
              />
            ))}
          </svg>
          <div className="paper">
            <div>
              <ScanText /> Field study.md
            </div>
            <p>
              Eight of twelve participants wanted to <mark>inspect the exact evidence</mark> behind
              an answer before sharing it with a colleague.
            </p>
            <small>EXCERPT &nbsp; / &nbsp; S1</small>
          </div>
        </div>
      </section>
      <section className="features">
        {[
          [
            <Files key="f" />,
            'Read together',
            'Combine up to three files. Upload PDF, DOCX, Markdown, text or JSON.',
          ],
          [
            <ScanText key="s" />,
            'Check the evidence',
            'Preview the excerpts sent with each question and inspect quoted passages.',
          ],
          [
            <History key="h" />,
            'Pick up later',
            'Search recent conversations, rename them or download a Markdown copy.',
          ],
        ].map(([icon, title, description]) => (
          <article key={String(title)}>
            {icon}
            <h2>{title}</h2>
            <p>{description}</p>
          </article>
        ))}
      </section>
      <footer>
        Live answers use a configured model provider. The demo searches text in your browser without
        sending it to a model.
      </footer>
    </main>
  )
}
