import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const MODEL_NAME = 'gemini-helium';

function createAiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

type AiAssistMode = 'idea' | 'handler' | 'lisp_loop' | '6nf';

const IDEA_SCHEMA = {
  type: 'object',
  properties: {
    appName: { type: 'string', description: 'Short ESP32 app title (2-4 words).' },
    summary: { type: 'string', description: 'One concise sentence describing the app architecture.' },
    lispLoop: {
      type: 'string',
      description: 'Valid runnable CQNL Lisp expression using (emit ...), (define ...), (+ - * / if).',
    },
    widgets: {
      type: 'array',
      description: '3 to 6 Qt<T> UI controls and optional sensor bindings for a 240x240 screen.',
      items: {
        type: 'object',
        properties: {
          qtClass: {
            type: 'string',
            description: 'Qt class such as QLabel, QLCDNumber, QPushButton, QSlider, QProgressBar, QCheckBox.',
          },
          label: { type: 'string' },
          value: { type: 'string' },
          x: { type: 'integer' },
          y: { type: 'integer' },
          w: { type: 'integer' },
          h: { type: 'integer' },
          action: { type: 'string' },
          partId: {
            type: 'string',
            description:
              'Optional hardware partId from: thermistor_ntc, ultrasonic_hcsr04, photoresistor_ldr, potentiometer, joystick, push_button, servo_sg90, dc_motor, active_buzzer, passive_buzzer, rgb_led, red_led, green_led, blue_led, led_bar, lcd1602_i2c, seg7_display, wifi_client, http_client, mqtt_client, ble_gatt, or empty string.',
          },
        },
        required: ['qtClass', 'label', 'value', 'x', 'y', 'w', 'h', 'action'],
      },
    },
    handlers: {
      type: 'array',
      description: '3 to 6 reactive event handlers connecting widgets/sensors to Lisp actions, live UI widget updates, and 6NF state writes.',
      items: {
        type: 'object',
        properties: {
          label: { type: 'string' },
          widgetIndex: { type: 'integer', description: '0-based index into widgets array, or -1 for system.' },
          event: { type: 'string', description: 'One of: onClick, onChange, onToggle, onTick, onBoot, onDbCommit.' },
          fromState: { type: 'string' },
          targetState: { type: 'string' },
          rawExpr: { type: 'string', description: 'Runnable CQNL Lisp expression encoding real domain logic (e.g. cursor wrap, turn flip, threshold compare, score math) ending in (emit ...).' },
          targetWidgetIndex: { type: 'integer', description: 'Optional 0-based index into widgets array to mutate when this handler fires.' },
          targetValue: { type: 'string', description: 'Optional new display/state value to write into targetWidgetIndex.' },
          dbEntityType: { type: 'string', description: 'Optional 6NF entityType to persist on fire (identifier-safe).' },
          dbEntityId: { type: 'string', description: 'Optional 6NF entityId to persist on fire (identifier-safe).' },
          dbAttr: { type: 'string', description: 'Optional 6NF attribute name to persist on fire (identifier-safe).' },
          dbValue: { type: 'string', description: 'Optional 6NF value string to persist on fire.' },
        },
        required: ['label', 'widgetIndex', 'event', 'fromState', 'targetState', 'rawExpr'],
      },
    },
    atoms6nf: {
      type: 'array',
      description: '3 to 6 normalized 6NF atomic tuples for the SPIFFS temporal store.',
      items: {
        type: 'object',
        properties: {
          entityType: { type: 'string' },
          entityId: { type: 'string' },
          attr: { type: 'string' },
          value: { type: 'string' },
          valueType: { type: 'string', description: 'One of: int, q16, text, bool.' },
        },
        required: ['entityType', 'entityId', 'attr', 'value', 'valueType'],
      },
    },
  },
  required: ['appName', 'summary', 'lispLoop', 'widgets', 'handlers', 'atoms6nf'],
};

const HANDLER_SCHEMA = {
  type: 'object',
  properties: {
    label: { type: 'string' },
    event: { type: 'string', description: 'One of: onClick, onChange, onToggle, onTick, onBoot, onDbCommit.' },
    fromState: { type: 'string' },
    targetState: { type: 'string' },
    rawExpr: {
      type: 'string',
      description: 'Runnable CQNL Lisp expression using (emit ...), arithmetic (+ - * /), or (if cond a b).',
    },
    explanation: { type: 'string' },
  },
  required: ['label', 'event', 'fromState', 'targetState', 'rawExpr', 'explanation'],
};

const LISP_LOOP_SCHEMA = {
  type: 'object',
  properties: {
    lispCode: {
      type: 'string',
      description: 'Runnable CQNL Lisp logic loop using S-expressions with (define ...), (if ...), arithmetic, and (emit ...).',
    },
    explanation: { type: 'string' },
  },
  required: ['lispCode', 'explanation'],
};

const ATOMS_6NF_SCHEMA = {
  type: 'object',
  properties: {
    atoms: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          entityType: { type: 'string' },
          entityId: { type: 'string' },
          attr: { type: 'string' },
          value: { type: 'string' },
          valueType: { type: 'string', description: 'One of: int, q16, text, bool.' },
        },
        required: ['entityType', 'entityId', 'attr', 'value', 'valueType'],
      },
    },
    explanation: { type: 'string' },
  },
  required: ['atoms', 'explanation'],
};

function extractStatusAndMessage(err: unknown): { status: number; message: string } {
  const e = err as { status?: number; code?: number; message?: string };
  const status = typeof e?.status === 'number' && e.status >= 400 && e.status < 600 ? e.status : 502;
  const rawMsg = typeof e?.message === 'string' && e.message.trim().length > 0 ? e.message : 'Upstream Gemini request failed.';
  if (status === 400 || status === 403) {
    return {
      status,
      message: `${rawMsg} Check your GEMINI_API_KEY in Settings > Secrets.`,
    };
  }
  if (status === 429) {
    return {
      status,
      message: 'Quota exhausted (429). Try again shortly or verify billing in Settings > Secrets.',
    };
  }
  return { status, message: rawMsg };
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, aiConfigured: Boolean(createAiClient()) });
  });

  app.post('/api/mc5d/ai-assist', async (req, res) => {
    const body = req.body as {
      mode?: AiAssistMode;
      prompt?: string;
      context?: {
        appName?: string;
        chip?: string;
        profile?: string;
        widgets?: Array<{ id: string; qtClass: string; label: string; partId?: string }>;
        activeBlock?: string;
        currentLisp?: string;
        atomCount?: number;
      };
    };

    const mode = body?.mode;
    const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
    if (!mode || !['idea', 'handler', 'lisp_loop', '6nf'].includes(mode)) {
      res.status(400).json({ error: 'Invalid mode. Expected idea, handler, lisp_loop, or 6nf.' });
      return;
    }
    if (!prompt) {
      res.status(400).json({ error: 'Please enter a prompt describing what you want to build.' });
      return;
    }

    const ai = createAiClient();
    if (!ai) {
      res.status(503).json({
        error: 'GEMINI_API_KEY is not configured. Add it in Settings > Secrets to enable AI assistance.',
      });
      return;
    }

    const ctx = body?.context ?? {};
    const ctxSummary = JSON.stringify({
      appName: ctx.appName ?? 'ESP32 App',
      chip: ctx.chip ?? 's3',
      profile: ctx.profile ?? 'st7789_240',
      widgetCount: ctx.widgets?.length ?? 0,
      widgets: (ctx.widgets ?? []).slice(0, 12),
      activeBlock: ctx.activeBlock ?? 'HWA',
      atomCount: ctx.atomCount ?? 0,
      currentLisp: ctx.currentLisp?.slice(0, 600) ?? '',
    });

    const systemBase =
      'You are an embedded ESP32 engineer inside the Minecraft 5D IDE using the CQNL / EBBE / 4dOS paradigm: ' +
      '(. asm (. lisp ())) where every block is either HWA or (). ' +
      'All Lisp expressions must be minimal, integer-safe, parenthesized S-expressions runnable on a small VM using only ' +
      'define, if, emit, +, -, *, /, =, <, >, and literals (no macros, no lambdas, no strings inside math). ' +
      'For 6NF atoms, decompose every fact into irreducible (entityType, entityId, attr, value, valueType) rows with ' +
      'identifier-safe entityType/entityId/attr names (letters, digits, underscore only) and zero NULLs. ' +
      'Return strictly valid JSON matching the schema.';

    let schema: Record<string, unknown> = IDEA_SCHEMA;
    let userInput = '';

    if (mode === 'idea') {
      schema = IDEA_SCHEMA;
      userInput =
        `Design a complete, closed-loop ESP32 application for this idea: "${prompt}".\nCurrent context: ${ctxSummary}\n` +
        `Wire all layers deeply: practical non-overlapping 240x240 Qt<T> widgets (use QDial for circular dial controls, QLCDNumber/QLabel for readouts, QPushButton for confirm/reset), real hardware partIds from the schema, multi-step FSM handlers that set targetWidgetIndex/targetValue AND write 6NF state (dbEntityType/dbEntityId/dbAttr/dbValue), a runnable multi-line CQNL Lisp logic loop reflecting the app rules, and complete normalized 6NF initial state atoms (e.g. board cells, turn, score, mode, thresholds).`;
    } else if (mode === 'handler') {
      schema = HANDLER_SCHEMA;
      userInput = `Design one reactive CQNL Lisp handler for this request: "${prompt}".\nCurrent context: ${ctxSummary}\nKeep rawExpr clean and runnable on the integer VM, e.g. (emit (+ 20 22)) or (emit (if (> 25 22) 1 0)).`;
    } else if (mode === 'lisp_loop') {
      schema = LISP_LOOP_SCHEMA;
      userInput = `Design a concise, runnable CQNL Lisp logic loop for this request: "${prompt}".\nCurrent context: ${ctxSummary}\nUse valid top-level S-expressions with (define ...) and (emit ...).`;
    } else {
      schema = ATOMS_6NF_SCHEMA;
      userInput = `Generate 4 to 8 normalized 6NF atomic tuples for this request: "${prompt}".\nCurrent context: ${ctxSummary}\nUse identifier-safe entityType, entityId, and attr fields.`;
    }

    try {
      const interaction = await ai.interactions.create({
        model: MODEL_NAME,
        system_instruction: systemBase,
        input: userInput,
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema,
        },
      });

      const text = interaction.output_text?.trim();
      if (!text) {
        res.status(502).json({ error: 'Gemini returned an empty response.' });
        return;
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(text);
      } catch {
        res.status(502).json({ error: 'Gemini returned non-JSON output.', raw: text.slice(0, 400) });
        return;
      }

      res.json({ ok: true, mode, model: MODEL_NAME, data: parsed });
    } catch (err) {
      const { status, message } = extractStatusAndMessage(err);
      res.status(status).json({ error: message });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (isProd && fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get(/^(?!\/api).*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Minecraft 5D IDE server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
