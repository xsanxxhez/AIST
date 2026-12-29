# AIST

[Open AIST](https://aist-mono3-true.vercel.app/) · [Try local search](https://aist-mono3-true.vercel.app/demo) · [Model notes](docs/model-notes.md)

A document research workspace built with Next.js, React, TypeScript, PostgreSQL and Prisma. Ask a question across several documents, inspect the passages supplied to the model and export the conversation.

![AIST home page](docs/home.png)

## Try it without credentials

Use Node.js 22.17 or newer in the 22.x series and npm.

```sh
npm ci
npm run demo
```

Open **out/AIST.html** in a browser. Choose “When will the pilot open?”, open S1 to read the matching passage, then drop in a text file and ask a question. The offline demo ranks passages locally. It uses no model, database or API key. Its conversations reset on reload. The same workspace is available at /demo on the hosted app.

![Local search with passage references](docs/workspace.png)

## Two ways to work

| Capability | Local demo | Signed-in workspace |
| --- | --- | --- |
| Response | Keyword-ranked excerpts | Streamed model answer with Markdown |
| File types | TXT, Markdown, JSON | Also text-based PDF and DOCX |
| Documents | Up to three, 4 MiB each | Same |
| History | Memory in this tab | PostgreSQL, scoped to the signed-in user |
| Export | Markdown | Markdown |
| Controls | Theme, search, rename, delete, copy, reuse | Also stop generation and retry |

Use **Cmd/Ctrl + K** to search recent conversation titles. **Enter** sends the question and **Shift + Enter** adds a line break. Use Preview to check the selected passages before sending.

## How evidence works

1. The signed-in app posts each attachment to the upload endpoint for text extraction. It retains up to 100,000 characters per document in the active workspace. Images and scanned pages require separate OCR.
2. The browser splits text by paragraph into passages of at most 550 Unicode characters. It ranks distinct question term matches, reserves a passage per nonempty document and fills the remaining slots by relevance. At most eight passages are selected.
3. The server sends the question, selected passages and up to 24 earlier messages to the configured model. References such as [S1] are scoped to one answer. Click the corresponding source button to check the actual text. Model citations can be incorrect.
4. The app streams plain text while waiting for completion. It renders sanitized Markdown after saving the question and reply in a single database operation. Request IDs protect saved turns from duplicate retries. Stale versions return HTTP 409.

The app does not persist uploaded files or a separate copy of the extracted text. Replies may quote source material and remain in history. Switching or reopening a saved chat clears active attachments and passage previews. Reattach the original files to continue. Only the most recent 50 conversations are listed. The model provider may retain submitted content under its own policy.

## Run the signed-in app

Prepare PostgreSQL, Google OAuth credentials and either OpenRouter or an OpenAI-compatible chat completions service.

```sh
npm ci
cp .env.example .env
```

Set DATABASE_URL, NEXTAUTH_URL, NEXTAUTH_SECRET, GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET. Generate a unique session secret, for example with openssl rand -base64 32. Register http://localhost:3000/api/auth/callback/google as a Google redirect URI. Use the corresponding HTTPS origin in production.

- **OpenRouter** uses OPENROUTER_API_KEY and defaults to deepseek/deepseek-chat. Override OPENROUTER_MODEL to change the model.
- **Custom endpoint** uses AIST_MODEL_BASE_URL ending in /v1 and AIST_MODEL_NAME. Set AIST_MODEL_API_KEY if needed. The endpoint must accept chat completions with stream enabled. A single JSON completion is also accepted.

```sh
npx prisma migrate deploy
npm run dev
```

Open [localhost:3000](http://localhost:3000). Sign-in requires a verified Google email. Production builds use npm run build followed by npm start. Apply migrations to the intended database before serving requests.

## Verification

```sh
npm run lint
npm run typecheck
npm test
npm run build
```

For the integration test use a separate migrated PostgreSQL database. Set DATABASE_URL to that test database in the shell, then run:

```sh
AIST_TEST_SERVER=start npm run test:integration
```

The test starts a local model stub and a production Next.js server. It verifies PDF and text extraction, streamed and non-streamed completions, interrupted streams, retry deduplication, user isolation, concurrent edits, renaming and deletion. It uses synthetic sessions and does not contact Google or a live model. The [CI workflow](.github/workflows/verify.yml) runs the checks with PostgreSQL 17 and produces an offline HTML artifact.
