# Local Ollama AI backend

The Studio no longer depends on Gemini / cloud API keys.

## Prerequisites

1. [Ollama](https://ollama.com) installed and running
2. A model pulled locally, e.g.:

```bash
ollama pull llama3.2
# or: ollama pull qwen2.5-coder:7b
# or: ollama pull mistral
```

## Configure

Copy `.env.example` → `.env` (optional; defaults are fine):

```bash
OLLAMA_BASE_URL=http://127.0.0.1:11434
OLLAMA_MODEL=llama3.2
PORT=3000
```

## Run

```bash
# terminal 1 — Ollama (if not already a service)
ollama serve

# terminal 2 — Studio
npm run dev
```

Health check: `GET http://localhost:3000/api/health`  
should report `{ "aiConfigured": true, "provider": "ollama", "model": "llama3.2" }`.

## Optional: drop the Gemini package

In `package.json` you can remove:

```json
"@google/genai": "..."
```

then reinstall:

```bash
rm -rf node_modules package-lock.json
npm install --legacy-peer-deps
```

## Swap models

```bash
ollama pull qwen2.5-coder:7b
# then in .env:
OLLAMA_MODEL=qwen2.5-coder:7b
```

Restart `npm run dev` after changing the model.
