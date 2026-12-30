# Studio forward-facing Ollama controls

## 1. Model config (`OllamaModelConfig`)

```tsx
import { OllamaModelConfig } from './components/OllamaModelConfig';

// e.g. in Idea / AI Design panel or a Settings drawer:
<OllamaModelConfig onSaved={(cfg) => console.log('using', cfg.model)} />
// compact strip:
<OllamaModelConfig compact />
```

- Lists models via `/api/ollama/tags` (and `/api/health`)
- Saves to `localStorage` (`cqnl_ollama_config_v1`)
- Fields: base URL, model, keep_alive, num_predict

## 2. Wait-loop bar (`OllamaWaitBar`)

```tsx
import { OllamaWaitBar, useOllamaWait } from './components/OllamaWaitBar';
import { requestMc5dAiAssist } from './engine/mc5d_ai_client';
import { loadOllamaConfig } from './engine/ollama_config';

const { active, phase, detail, runWithWait } = useOllamaWait();
const model = loadOllamaConfig().model;

async function onGenerate() {
  const result = await runWithWait(
    () => requestMc5dAiAssist('idea', prompt, context),
    model
  );
  // apply result.data
}

// in JSX:
<OllamaWaitBar active={active} phase={phase} model={model} detail={detail} />
```

Fuzzy phases: connecting → thinking → decoding (by elapsed time).  
Shows wall-clock elapsed and “no timeout” for overnight runs.  
Not fake % — honest indeterminate motion + time.

## 3. Client → server

`requestMc5dAiAssist` already attaches:

```json
"ollama": { "baseUrl", "model", "keepAlive", "numPredict" }
```

Server uses those overrides for the generation call.

## Drop-in checklist

1. Copy `src/engine/ollama_config.ts`
2. Copy `src/components/OllamaModelConfig.tsx`
3. Copy `src/components/OllamaWaitBar.tsx`
4. Replace `src/engine/mc5d_ai_client.ts`
5. Replace `server.ts`
6. Mount `<OllamaModelConfig />` + `<OllamaWaitBar />` next to Idea / Generate

## 4. Flow Board ↔ model sync (`mc5d_flow_studio.ts`)

`computeFlowStageStatuses` is now honest about local co-author output:

| Stage | Done when |
|-------|-----------|
| AI | app named **or** widgets **or** custom Lisp |
| Layout | widgets.length > 0 |
| Handlers | handlers.length > 0 |
| Logic | VM-legal Lisp with `(emit …)` **or** 6NF atoms, and **no** unbound helpers (`make-6nf-entity-*`, `set-game-state-*`, …) |
| Test | `vmOk` and not blocked by unbound helpers |

Also exports:

- `analyzeLispForFlow(lispCode)` — detects unbound AI mythology vs VM primitives
- `activeFlowStageId(statuses)` — first incomplete stage (for highlighting)

### Wire `lastModel` in Mc5dFlowStudio

```ts
const [lastModel, setLastModel] = useState<string | undefined>();

// after requestMc5dAiAssist:
setLastModel(result.model);

computeFlowStageStatuses({
  appName, world, widgets, handlers, lispCode, disk6nf,
  vmOk: !compiled.error && !vmState.error,
  lastModel,
});
```

Render `status.detail` under each Flow Board stage chip so “unbound helpers — tighten Lisp” is visible on the board itself (same truth as the CODE error toast).
