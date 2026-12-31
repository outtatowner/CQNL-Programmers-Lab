/**
 * Pure Hardware-Aware Ollama Model Tier Recommender (Default / Plan / Max)
 *
 * Estimates fast VRAM / unified-memory budget and hybrid CPU+GPU offload
 * capacity so machines like `i7-10g / 48GB RAM / RTX 3060 12GB` receive
 * substantially higher-capability recommendations than an `Apple M1 8GB`.
 */

export type OllamaTierId = 'default' | 'plan' | 'max';

export interface OllamaHardwareProfile {
  id: string;
  label: string;
  cpuSummary: string;
  systemRamGb: number;
  vramGb: number;
  unifiedMemory: boolean;
  gpuName: string;
  source: 'detected' | 'preset' | 'custom';
}

export type ModelFitKind = 'full_vram' | 'unified_fit' | 'hybrid_offload' | 'cpu_only' | 'tight';

export interface OllamaTierRecommendation {
  tier: OllamaTierId;
  title: string;
  model: string;
  approxSizeGb: number;
  fit: ModelFitKind;
  fitLabel: string;
  rationale: string;
  expectedSpeed: string;
}

export interface OllamaHardwareRecommendation {
  fastBudgetGb: number;
  hybridBudgetGb: number;
  tierClass: string;
  tiers: Record<OllamaTierId, OllamaTierRecommendation>;
}

export const OLLAMA_HARDWARE_PRESETS: ReadonlyArray<OllamaHardwareProfile> = [
  {
    id: 'i7_10g_48_3060',
    label: 'i7-10g · 48GB · RTX 3060 12GB',
    cpuSummary: 'Intel Core i7 10th Gen (x64)',
    systemRamGb: 48,
    vramGb: 12,
    unifiedMemory: false,
    gpuName: 'NVIDIA RTX 3060 12GB',
    source: 'preset',
  },
  {
    id: 'm1_8gb',
    label: 'Apple M1 · 8GB Unified',
    cpuSummary: 'Apple M1 (arm64)',
    systemRamGb: 8,
    vramGb: 8,
    unifiedMemory: true,
    gpuName: 'Apple M1 Integrated GPU',
    source: 'preset',
  },
  {
    id: 'm1_16gb',
    label: 'Apple M1 · 16GB Unified',
    cpuSummary: 'Apple M1 (arm64)',
    systemRamGb: 16,
    vramGb: 16,
    unifiedMemory: true,
    gpuName: 'Apple M1 Integrated GPU',
    source: 'preset',
  },
  {
    id: 'm_pro_32gb',
    label: 'Apple M-Pro · 32GB Unified',
    cpuSummary: 'Apple Silicon Pro/Max (arm64)',
    systemRamGb: 32,
    vramGb: 32,
    unifiedMemory: true,
    gpuName: 'Apple Silicon GPU',
    source: 'preset',
  },
  {
    id: 'rtx_4070_32gb',
    label: 'Desktop · 32GB · RTX 4070 12GB',
    cpuSummary: 'Desktop x64',
    systemRamGb: 32,
    vramGb: 12,
    unifiedMemory: false,
    gpuName: 'NVIDIA RTX 4070 12GB',
    source: 'preset',
  },
  {
    id: 'rtx_3090_4090_64gb',
    label: 'Workstation · 64GB · 24GB VRAM',
    cpuSummary: 'Workstation x64',
    systemRamGb: 64,
    vramGb: 24,
    unifiedMemory: false,
    gpuName: 'NVIDIA RTX 3090 / 4090 24GB',
    source: 'preset',
  },
  {
    id: 'cpu_16gb',
    label: 'CPU Only · 16GB RAM',
    cpuSummary: 'Standard Laptop CPU',
    systemRamGb: 16,
    vramGb: 0,
    unifiedMemory: false,
    gpuName: 'None (CPU inference)',
    source: 'preset',
  },
  {
    id: 'cpu_32gb',
    label: 'CPU Only · 32GB RAM',
    cpuSummary: 'Desktop CPU',
    systemRamGb: 32,
    vramGb: 0,
    unifiedMemory: false,
    gpuName: 'None (CPU inference)',
    source: 'preset',
  },
];

export const DEFAULT_HARDWARE_PROFILE: OllamaHardwareProfile = {
  ...OLLAMA_HARDWARE_PRESETS[0],
};

function computeFit(
  modelGb: number,
  hw: OllamaHardwareProfile,
  fastBudgetGb: number,
  hybridBudgetGb: number
): { fit: ModelFitKind; fitLabel: string; expectedSpeed: string } {
  if (hw.unifiedMemory) {
    if (modelGb <= fastBudgetGb * 0.72) {
      return { fit: 'unified_fit', fitLabel: 'Unified Fit', expectedSpeed: 'Fast' };
    }
    if (modelGb <= fastBudgetGb) {
      return { fit: 'tight', fitLabel: 'Tight Unified Fit', expectedSpeed: 'Moderate' };
    }
    return { fit: 'tight', fitLabel: 'Over Budget (Swap risk)', expectedSpeed: 'Slow' };
  }

  if (hw.vramGb <= 0) {
    if (modelGb <= hybridBudgetGb * 0.65) {
      return { fit: 'cpu_only', fitLabel: 'CPU RAM Fit', expectedSpeed: 'Moderate–Slow' };
    }
    return { fit: 'tight', fitLabel: 'Heavy CPU Fit', expectedSpeed: 'Slow' };
  }

  if (modelGb <= fastBudgetGb) {
    return { fit: 'full_vram', fitLabel: 'Full VRAM', expectedSpeed: 'Very Fast' };
  }
  if (modelGb <= hybridBudgetGb) {
    return { fit: 'hybrid_offload', fitLabel: 'GPU+RAM Offload', expectedSpeed: 'Moderate' };
  }
  return { fit: 'tight', fitLabel: 'Heavy Offload', expectedSpeed: 'Slow' };
}

function makeTier(
  tier: OllamaTierId,
  title: string,
  model: string,
  approxSizeGb: number,
  rationale: string,
  hw: OllamaHardwareProfile,
  fastBudgetGb: number,
  hybridBudgetGb: number
): OllamaTierRecommendation {
  const { fit, fitLabel, expectedSpeed } = computeFit(approxSizeGb, hw, fastBudgetGb, hybridBudgetGb);
  return {
    tier,
    title,
    model,
    approxSizeGb,
    fit,
    fitLabel,
    rationale,
    expectedSpeed,
  };
}

/**
 * Computes Default / Plan / Max model suggestions tailored to the machine's
 * usable GPU VRAM (or unified memory) and hybrid system RAM offload budget.
 */
export function recommendOllamaModels(hw: OllamaHardwareProfile): OllamaHardwareRecommendation {
  const ram = Math.max(4, hw.systemRamGb);
  const vram = hw.unifiedMemory ? ram : Math.max(0, hw.vramGb);

  const fastBudgetGb = hw.unifiedMemory
    ? Number((ram * 0.72).toFixed(1))
    : vram > 0
      ? Number(Math.max(0, vram - 0.8).toFixed(1))
      : 0;

  const hybridBudgetGb = hw.unifiedMemory
    ? fastBudgetGb
    : Number((vram + ram * 0.65).toFixed(1));

  // Tier 1: High-VRAM Workstation (20+ GB dedicated VRAM or 48+ GB unified)
  if ((hw.unifiedMemory && ram >= 48) || (!hw.unifiedMemory && vram >= 20)) {
    return {
      fastBudgetGb,
      hybridBudgetGb,
      tierClass: 'Workstation (24GB+ VRAM / 48GB+ Unified)',
      tiers: {
        default: makeTier(
          'default',
          'Default · Daily Coder',
          'qwen2.5-coder:14b',
          9.0,
          'Rapid full-memory iteration for handlers, widgets, and CQNL Lisp edits.',
          hw,
          fastBudgetGb,
          hybridBudgetGb
        ),
        plan: makeTier(
          'plan',
          'Plan · Reasoning & UML',
          'deepseek-r1:32b',
          19.8,
          'Deep multi-step reasoning for Datum/Factum/Qualia story splits and architecture.',
          hw,
          fastBudgetGb,
          hybridBudgetGb
        ),
        max: makeTier(
          'max',
          'Max · Flagship Code',
          'qwen2.5-coder:32b',
          19.8,
          'Full-VRAM 32B coder delivering highest JSON/Lisp/C++ accuracy.',
          hw,
          fastBudgetGb,
          hybridBudgetGb
        ),
      },
    };
  }

  // Tier 2: Enthusiast 12–16 GB Discrete VRAM + High System RAM (e.g. i7-10g / 48GB / RTX 3060 12GB)
  if (!hw.unifiedMemory && vram >= 10 && ram >= 32) {
    return {
      fastBudgetGb,
      hybridBudgetGb,
      tierClass: 'Mid-High GPU + High RAM Hybrid',
      tiers: {
        default: makeTier(
          'default',
          'Default · Fast VRAM',
          'qwen2.5-coder:7b',
          4.7,
          'Fits entirely in 12GB VRAM with huge headroom for snappy edits and loops.',
          hw,
          fastBudgetGb,
          hybridBudgetGb
        ),
        plan: makeTier(
          'plan',
          'Plan · Full-VRAM Coder',
          'qwen2.5-coder:14b',
          9.0,
          'Best balance for UML→Studio 5D and story synthesis while staying inside VRAM.',
          hw,
          fastBudgetGb,
          hybridBudgetGb
        ),
        max: makeTier(
          'max',
          'Max · 32B Hybrid Offload',
          'qwen2.5-coder:32b',
          19.8,
          `Splits across ${vram}GB VRAM + ${ram}GB system RAM for maximum code quality.`,
          hw,
          fastBudgetGb,
          hybridBudgetGb
        ),
      },
    };
  }

  // Tier 3: 10–16 GB Discrete VRAM with modest RAM, OR 24–36 GB Unified
  if ((hw.unifiedMemory && ram >= 24) || (!hw.unifiedMemory && vram >= 10)) {
    return {
      fastBudgetGb,
      hybridBudgetGb,
      tierClass: hw.unifiedMemory ? 'Mid-High Unified (24–36GB)' : '12GB+ Discrete GPU',
      tiers: {
        default: makeTier(
          'default',
          'Default · Fast Coder',
          'qwen2.5-coder:7b',
          4.7,
          'Responsive everyday coding, widget wiring, and JSON output.',
          hw,
          fastBudgetGb,
          hybridBudgetGb
        ),
        plan: makeTier(
          'plan',
          'Plan · Architecture',
          'qwen2.5-coder:14b',
          9.0,
          'Stronger UML planning and multi-handler generation inside memory.',
          hw,
          fastBudgetGb,
          hybridBudgetGb
        ),
        max: makeTier(
          'max',
          'Max · Deep Reasoning',
          'deepseek-r1:14b',
          9.0,
          'Full-budget reasoning model for complex FSM & contract checks.',
          hw,
          fastBudgetGb,
          hybridBudgetGb
        ),
      },
    };
  }

  // Tier 4: Apple M1/M2/M3 16GB Unified or 6–8 GB Discrete VRAM
  if ((hw.unifiedMemory && ram >= 14) || (!hw.unifiedMemory && vram >= 6)) {
    return {
      fastBudgetGb,
      hybridBudgetGb,
      tierClass: hw.unifiedMemory ? 'Compact Unified (16GB)' : 'Entry-Mid GPU (6–8GB VRAM)',
      tiers: {
        default: makeTier(
          'default',
          'Default · Balanced',
          'qwen2.5-coder:7b',
          4.7,
          'Sweet-spot speed and accuracy for ESP32 Lisp, handlers, and 6NF.',
          hw,
          fastBudgetGb,
          hybridBudgetGb
        ),
        plan: makeTier(
          'plan',
          'Plan · Reasoning',
          'deepseek-r1:8b',
          4.9,
          'Structured reasoning for UML user-story decomposition.',
          hw,
          fastBudgetGb,
          hybridBudgetGb
        ),
        max: makeTier(
          'max',
          'Max · High Quality',
          'qwen2.5-coder:14b',
          9.0,
          'Higher accuracy model; close heavy background apps for smooth runs.',
          hw,
          fastBudgetGb,
          hybridBudgetGb
        ),
      },
    };
  }

  // Tier 5: Apple M1 8GB Unified (tight shared memory)
  if (hw.unifiedMemory && ram < 14) {
    return {
      fastBudgetGb,
      hybridBudgetGb,
      tierClass: 'Compact Unified (8GB)',
      tiers: {
        default: makeTier(
          'default',
          'Default · Lightweight',
          'qwen2.5-coder:3b',
          1.9,
          'Stays cool and fast inside 8GB shared memory with room for browser tabs.',
          hw,
          fastBudgetGb,
          hybridBudgetGb
        ),
        plan: makeTier(
          'plan',
          'Plan · Concise',
          'llama3.2:3b',
          2.0,
          'Quick story parsing and structured planning without swapping.',
          hw,
          fastBudgetGb,
          hybridBudgetGb
        ),
        max: makeTier(
          'max',
          'Max · Tight 7B',
          'qwen2.5-coder:7b',
          4.7,
          'Best coding output on 8GB unified, though near macOS swap ceiling.',
          hw,
          fastBudgetGb,
          hybridBudgetGb
        ),
      },
    };
  }

  // Tier 6: CPU-only / Low-VRAM (< 6GB VRAM)
  if (ram >= 28) {
    return {
      fastBudgetGb,
      hybridBudgetGb,
      tierClass: 'CPU-Only (32GB+ RAM)',
      tiers: {
        default: makeTier(
          'default',
          'Default · Responsive CPU',
          'qwen2.5-coder:3b',
          1.9,
          'Fastest usable latency for interactive editing on CPU.',
          hw,
          fastBudgetGb,
          hybridBudgetGb
        ),
        plan: makeTier(
          'plan',
          'Plan · Balanced CPU',
          'qwen2.5-coder:7b',
          4.7,
          'Solid JSON and Lisp generation when you can wait a bit longer.',
          hw,
          fastBudgetGb,
          hybridBudgetGb
        ),
        max: makeTier(
          'max',
          'Max · Overnight CPU',
          'qwen2.5-coder:14b',
          9.0,
          'Highest quality on CPU-only rigs with ample RAM; slow per turn.',
          hw,
          fastBudgetGb,
          hybridBudgetGb
        ),
      },
    };
  }

  return {
    fastBudgetGb,
    hybridBudgetGb,
    tierClass: 'CPU-Only (Compact RAM)',
    tiers: {
      default: makeTier(
        'default',
        'Default · Ultra-Light',
        'qwen2.5-coder:1.5b',
        1.0,
        'Minimal RAM footprint for responsive CPU completions.',
        hw,
        fastBudgetGb,
        hybridBudgetGb
      ),
      plan: makeTier(
        'plan',
        'Plan · Compact',
        'qwen2.5-coder:3b',
        1.9,
        'Decent planning and story extraction inside compact RAM.',
        hw,
        fastBudgetGb,
        hybridBudgetGb
      ),
      max: makeTier(
        'max',
        'Max · Best Fit 7B',
        'qwen2.5-coder:7b',
        4.7,
        'Maximum accuracy on CPU-only laptops; expect slower generation.',
        hw,
        fastBudgetGb,
        hybridBudgetGb
      ),
    },
  };
}

/**
 * Checks whether a local Ollama model tag matches a recommended tag
 * (handles implicit `:latest` or exact tag match).
 */
export function isModelInstalled(
  recommendedTag: string,
  installedNames: ReadonlyArray<string>
): boolean {
  const target = recommendedTag.trim().toLowerCase();
  return installedNames.some((raw) => {
    const name = raw.trim().toLowerCase();
    return name === target || name === `${target}:latest` || `${name}:latest` === target;
  });
}

export function normalizeOllamaBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return 'http://127.0.0.1:11434';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `http://${trimmed}`;
}

export function isValidOllamaModelTag(raw: string): boolean {
  return /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/.test(raw.trim());
}
