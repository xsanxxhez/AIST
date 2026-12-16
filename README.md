# /AIST

**A document-aware AI assistant for Belarus-focused workflows.**

/AIST combines an authenticated web chat with file-based context. This repository contains the Next.js application and an engineering write-up of a separate Qwen adaptation workflow.

## What runs from this repository

| Area | Public implementation |
| --- | --- |
| Sign-in | Google OAuth with NextAuth and JWT sessions |
| Chat | Next.js 15 and React 19, with server-side calls to DeepSeek through OpenRouter |
| Document context | PDF, Word and plain-text extraction, with extracted text passed into the conversation |
| Image attachments | The upload route can accept image files. Image analysis requires a separate OCR or computer vision component |
| Data model | Prisma schema and PostgreSQL migrations for accounts, chats, messages and files. Chat history is disabled in this public snapshot |

The [chat route](src/app/api/chat/route.ts), [upload route](src/app/api/upload/route.ts), [file processor](src/lib/fileProcessor.ts), and [Prisma schema](prisma/schema.prisma) show how these pieces are split.

## Model adaptation case study

The documented Belarus-focused workflow used **Qwen2.5-7B-Instruct**, supervised fine-tuning, and **4-bit QLoRA** with Transformers, PEFT, TRL and bitsandbytes. The training task was to explain local material in plain language, ask clarifying questions, and answer from supplied documents.

- **Data preparation.** Normalize source text, record provenance, remove duplicate examples, and build source-grounded question/answer pairs. Keep each source document and its revisions together when splitting data.
- **Evaluation.** Compare the base model and adapter on the same held-out documents with matched prompts and decoding settings. Review source fidelity, local context, readability, and behavior when the evidence is incomplete.
- **Serving design.** Serve the base model and LoRA adapter through a separate OpenAI-compatible vLLM service. The public web route uses DeepSeek. Running a Qwen variant requires the adapter and a separate integration with the serving endpoint.

The project documentation does not include published benchmark scores or a reproducible training artifact.

## Run the web app

Use Node.js 22, npm, Google OAuth credentials and your own OpenRouter key. Keep these values in an untracked `.env.local` at the repository root.

```dotenv
NEXTAUTH_URL=http://localhost:3000
NEXTAUTH_SECRET=replace-with-a-random-secret
GOOGLE_CLIENT_ID=replace-with-your-google-client-id
GOOGLE_CLIENT_SECRET=replace-with-your-google-client-secret
OPENROUTER_API_KEY=replace-with-your-openrouter-key
```

Register `http://localhost:3000/api/auth/callback/google` as an authorized Google OAuth redirect URI.

```bash
npm ci
npm run dev
```

Open [localhost:3000](http://localhost:3000). Set `DATABASE_URL` when working with the PostgreSQL schema. Apply the checked-in migrations to a fresh local database with `npx prisma migrate deploy`.

