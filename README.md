# /AIST

**A document-aware AI assistant for Belarus-focused workflows.**

Sign in with Google, ask questions about documents, and reopen conversations from your history. The web app uses Next.js 15, React 19, and PostgreSQL through Prisma.

## How it works

| Area | Implementation |
| --- | --- |
| Access | Google OAuth with NextAuth JWT sessions and verified Google email |
| History | PostgreSQL stores chats and messages. Reads, writes, and deletes are scoped to the signed-in user |
| Message delivery | Successful turns write both messages together. Request IDs prevent duplicate saved turns, and a version check handles concurrent edits |
| Document context | PDF, DOCX, text, and JSON extraction, up to 4 MiB per file. File bytes and extracted text are processed without saving an upload copy. Images can be selected, but the app does not extract image contents |
| Inference | DeepSeek through OpenRouter by default. A separate OpenAI-compatible service such as vLLM can be configured through environment variables |

The [chat API](src/app/api/chat/route.ts) uses the recent saved messages and the current question to build model context. The app forwards extracted document text when the attachment is active. It stores the question and reply, and the attachment is cleared when you switch or reopen chats.

## Run locally

Use Node.js 22, npm, PostgreSQL, Google OAuth credentials and an OpenRouter key, or credentials for your own inference service.

```bash
npm ci
cp .env.example .env
npx prisma migrate deploy
npm run dev
```

Set your actual values in the local `.env` before applying the migrations. Register `http://localhost:3000/api/auth/callback/google` as an authorized Google OAuth redirect URI, then open [localhost:3000](http://localhost:3000).

For a separate vLLM service, set `AIST_MODEL_BASE_URL` to its OpenAI-compatible `/v1` endpoint and `AIST_MODEL_NAME` to the served model or adapter name. Set `AIST_MODEL_API_KEY` only if that endpoint requires one. The local web app expects a running service and the corresponding model artifacts.

## Verification

Run the formatter-independent lint check and production build:

```bash
npm run lint
npm run build
```

For the integration test, set `DATABASE_URL` to a separate migrated PostgreSQL test database, then run `npm run test:integration`. The test starts its own local web server and model stub. It verifies authenticated persistence, reopening, request retries, concurrent updates, owner isolation, text uploads, provider errors, and deletion. It uses synthetic accounts and no external OAuth or model calls.

## Qwen adaptation case study

The documented Belarus-focused workflow used **Qwen2.5-7B-Instruct**, supervised fine-tuning, and **4-bit QLoRA** with Transformers, PEFT, TRL and bitsandbytes. The training task was to explain local material in plain language, ask clarifying questions, and answer from supplied documents.

- **Data preparation.** Normalize source text, record provenance, remove duplicate examples, and build source-grounded question/answer pairs. Keep each source document and its revisions together when splitting data.
- **Evaluation.** Compare the base model and adapter on the same held-out documents with matched prompts and decoding settings. Review source fidelity, local context, readability, and behavior when the evidence is incomplete.
- **Serving.** The web app can connect to a separately hosted base model and LoRA adapter through vLLM. The repository does not ship an adapter checkpoint or report a numeric quality improvement.
