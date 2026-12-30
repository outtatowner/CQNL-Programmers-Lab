import { useMemo, useState } from 'react';
import { ArrowRight, CheckCircle2, Sparkles } from 'lucide-react';
import {
  BE_IDEA_TEMPLATES,
  brainstormFromIdea,
  type BeBlueprint,
} from '../engine/be_brainstorm';
import { ESP32_PROFILES, getEsp32Profile, type Esp32DisplayProfile } from '../engine/esp32s3';
import { CodeHighlight } from './CodeHighlight';

interface BeBrainstormPanelProps {
  profile: Esp32DisplayProfile;
  onChangeProfile: (next: Esp32DisplayProfile) => void;
  onAcceptBlueprint: (blueprint: BeBlueprint) => void;
}

export function BeBrainstormPanel({
  profile,
  onChangeProfile,
  onAcceptBlueprint,
}: BeBrainstormPanelProps) {
  const blankTemplate = BE_IDEA_TEMPLATES.find((t) => t.id === 'blank') ?? BE_IDEA_TEMPLATES[0];
  const [prompt, setPrompt] = useState<string>(blankTemplate.prompt);
  const [appTitle, setAppTitle] = useState<string>(blankTemplate.title);
  const [selectedTemplateId, setSelectedTemplateId] = useState<string>(blankTemplate.id);

  const blueprint = useMemo(
    () => brainstormFromIdea(prompt, profile, appTitle),
    [prompt, profile, appTitle]
  );

  const meta = getEsp32Profile(profile);

  const handlePickTemplate = (id: string) => {
    const found = BE_IDEA_TEMPLATES.find((t) => t.id === id);
    if (!found) return;
    setSelectedTemplateId(found.id);
    setPrompt(found.prompt);
    setAppTitle(found.title);
  };

  return (
    <div className="grid min-w-0 gap-3 xl:grid-cols-[minmax(0,1fr)_minmax(340px,0.95fr)]">
      {/* Left: Idea Prompt & BE <> Template Composer */}
      <section className="flex min-w-0 flex-col gap-4 rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0F141F]">
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-slate-200 pb-3 dark:border-slate-800">
          <div>
            <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold text-sky-600 dark:text-sky-400">
              <Sparkles className="h-3.5 w-3.5" />
              <span>Stage 1 · Idea with BE &lt;&gt;</span>
            </div>
            <h2 className="mt-1 font-display text-lg font-semibold tracking-tight text-slate-900 dark:text-slate-50">
              Shape your app from <code className="font-mono text-sm">Be &lt;&gt; := (. asm (. lisp ()))</code>
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
              Describe what you want to build or pick a starter blueprint. The IDE emits pixel-fitted mocless Qt&lt;T&gt; elements and runnable Lisp bindings ready for debugging and ESP32-S3 simulation.
            </p>
          </div>
        </div>

        {/* Starter Templates Grid */}
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {BE_IDEA_TEMPLATES.map((tmpl) => {
            const active = selectedTemplateId === tmpl.id;
            const isBlank = tmpl.id === 'blank';
            return (
              <button
                key={tmpl.id}
                type="button"
                onClick={() => handlePickTemplate(tmpl.id)}
                className={`flex rounded-md border p-2.5 text-left transition-colors ${
                  isBlank
                    ? 'flex-row items-center justify-between gap-3 sm:col-span-2 lg:col-span-3'
                    : 'flex-col items-start'
                } ${
                  active
                    ? 'border-sky-500 bg-sky-50/70 dark:border-sky-400/70 dark:bg-sky-500/12'
                    : 'border-slate-200 bg-slate-50/60 hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-[#0B0F17] dark:hover:border-slate-700'
                }`}
              >
                <div className={isBlank ? 'flex flex-wrap items-baseline gap-2' : 'flex flex-col items-start'}>
                  <span className="font-mono text-[10px] font-medium uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    {tmpl.category}
                  </span>
                  <span className={`${isBlank ? '' : 'mt-0.5'} text-xs font-semibold text-slate-900 dark:text-slate-100`}>
                    {tmpl.title}
                  </span>
                </div>
                <span className={`${isBlank ? 'text-right' : 'mt-1'} text-[11px] leading-snug text-slate-500 dark:text-slate-400`}>
                  {tmpl.description}
                </span>
              </button>
            );
          })}
        </div>

        {/* Custom App Name + Target Display + Free-form Idea */}
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">App Name</span>
            <input
              type="text"
              value={appTitle}
              onChange={(e) => setAppTitle(e.target.value)}
              placeholder="Smart Thermostat"
              className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-xs text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
            />
          </label>

          <label className="flex flex-col gap-1 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">Target Display Module</span>
            <select
              value={profile}
              onChange={(e) => onChangeProfile(e.target.value as Esp32DisplayProfile)}
              className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-xs font-medium text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
            >
              {ESP32_PROFILES.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="flex flex-col gap-1.5 text-xs">
          <span className="font-medium text-slate-700 dark:text-slate-300">
            BE &lt;&gt; Idea Prompt
          </span>
          <textarea
            rows={4}
            value={prompt}
            onChange={(e) => {
              setSelectedTemplateId('custom');
              setPrompt(e.target.value);
            }}
            placeholder="Describe controls, sensors, modes, or interactions (e.g. thermostat, timer, wave synth, habit tracker, sensor HUD)..."
            className="w-full resize-y rounded-md border border-slate-200 bg-slate-50 p-3 text-xs leading-relaxed text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-100"
          />
        </label>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3 dark:border-slate-800">
          <span className="font-mono text-[11px] text-slate-500 tabular-nums dark:text-slate-400">
            {blueprint.widgets.length} Qt&lt;T&gt; elements · ~{blueprint.estimatedRamBytes} B RAM · {blueprint.asmOpCount} ASM ops
          </span>

          <button
            type="button"
            onClick={() => onAcceptBlueprint(blueprint)}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md bg-sky-600 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
          >
            <span>Send to Qt&lt;T&gt; &amp; Lisp</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </section>

      {/* Right: Live Blueprint Preview */}
      <aside className="flex min-w-0 flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-[#0F141F]">
        <div className="flex items-center justify-between border-b border-slate-200 pb-2.5 dark:border-slate-800">
          <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
            Generated Blueprint
          </span>
          <span className="inline-flex items-center gap-1 font-mono text-[11px] text-emerald-700 dark:text-emerald-400">
            <CheckCircle2 className="h-3.5 w-3.5" />
            <span>{blueprint.hasCompileErrors ? 'Needs fix' : 'Compiles clean'}</span>
          </span>
        </div>

        <div className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2 font-mono text-[11px] text-slate-800 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-sky-300">
          {blueprint.beExpression}
        </div>

        <div className="space-y-1.5 text-xs">
          <div className="font-medium text-slate-700 dark:text-slate-300">
            Platform Target
          </div>
          <p className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
            {blueprint.platformSummary}
          </p>
        </div>

        <div className="space-y-1.5 text-xs">
          <div className="font-medium text-slate-700 dark:text-slate-300">
            Bound Features ({meta.hasScreen ? `${meta.width}×${meta.height}` : 'Headless'})
          </div>
          <ul className="space-y-1 text-[11px] text-slate-600 dark:text-slate-300">
            {blueprint.features.map((feat) => (
              <li key={feat} className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-sky-500" />
                <span>{feat}</span>
              </li>
            ))}
          </ul>
        </div>

        <div className="space-y-1.5 text-xs">
          <div className="font-medium text-slate-700 dark:text-slate-300">
            Mocless Qt&lt;T&gt; Elements ({blueprint.widgets.length})
          </div>
          <div className="flex flex-wrap gap-1.5 font-mono text-[10px]">
            {blueprint.widgets.map((w) => (
              <span
                key={w.id}
                className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 text-slate-700 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300"
              >
                {w.qtClass}#{w.id}
              </span>
            ))}
            {blueprint.widgets.length === 0 && (
              <span className="text-slate-500 dark:text-slate-400">() Empty canvas</span>
            )}
          </div>
        </div>

        <div className="flex min-h-0 flex-col overflow-hidden rounded-md border border-slate-800 bg-slate-950">
          <div className="border-b border-slate-800 bg-slate-900 px-3 py-1.5 font-mono text-[10px] font-semibold text-slate-300">
            Preview · logic/app.lisp
          </div>
          <CodeHighlight code={blueprint.lispCode} lang="lisp" className="max-h-[260px] p-3" />
        </div>
      </aside>
    </div>
  );
}

