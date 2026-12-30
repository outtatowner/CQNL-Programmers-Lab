import { useMemo, useState } from 'react';
import {
  Check,
  Copy,
  Cpu,
  Globe,
  Monitor,
  Play,
  Radio,
  RotateCcw,
  Send,
  Server,
  Wifi,
  Zap,
} from 'lucide-react';
import {
  CQNL_NET_ERA_TABLE,
  buildCqnlNetProjectBundle,
  createInitialCqnlNetSim,
  generateCqnlNetCppHeader,
  generateCqnlNetPerl5005Bridge,
  runCqnlNetStressBurst,
  setCqnlNetDistance,
  stepCqnlNetProtocol,
  transmitVariableStatusReport,
  type CqnlNetDualSimState,
  type CqnlNetNodeRole,
  type CqnlNetProjectBundle,
  type ReportVerbosity,
} from '../engine/cqnl_net_ab';
import { CodeHighlight } from './CodeHighlight';

interface CqnlNetProofPanelProps {
  onLoadProjectBundle: (bundle: CqnlNetProjectBundle, targetView: 'studio' | 'wysiwyg' | 'trace') => void;
}

type BottomTab = 'frames' | 'era' | 'cpp' | 'perl5005';

const PHASE_STEPS = [
  { id: 'ADVERTISING', label: '1. Wi-Fi/BLE Adv' },
  { id: 'DISCOVERED', label: '2. Peer Found' },
  { id: 'HANDSHAKE', label: '3. 44:16:4 Seal' },
  { id: 'JOINED_CQNL_NET', label: '4. cqnl_net Live' },
] as const;

export function CqnlNetProofPanel({ onLoadProjectBundle }: CqnlNetProofPanelProps) {
  const [sim, setSim] = useState<CqnlNetDualSimState>(() => createInitialCqnlNetSim());
  const [selectedMsgId, setSelectedMsgId] = useState<number | null>(null);
  const [bottomTab, setBottomTab] = useState<BottomTab>('frames');
  const [cppRole, setCppRole] = useState<CqnlNetNodeRole>('node_a');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const activePacket = useMemo(() => {
    if (selectedMsgId !== null) {
      const found = sim.history.find((h) => h.msgId === selectedMsgId);
      if (found) return found;
    }
    return sim.history[0] ?? null;
  }, [sim.history, selectedMsgId]);

  const cppSource = useMemo(() => generateCqnlNetCppHeader(cppRole), [cppRole]);
  const perlSource = useMemo(() => generateCqnlNetPerl5005Bridge(), []);

  const handleLoadRole = (role: CqnlNetNodeRole, targetView: 'studio' | 'wysiwyg' | 'trace') => {
    const bundle = buildCqnlNetProjectBundle(role);
    onLoadProjectBundle(bundle, targetView);
  };

  const handleCopy = (key: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1400);
  };

  const handleVerbosityChange = (next: ReportVerbosity) => {
    setSim((prev) => ({
      ...prev,
      nodeB: { ...prev.nodeB, verbosity: next },
    }));
  };

  const phaseIndex = PHASE_STEPS.findIndex((p) => p.id === sim.phase);
  const isJoined = sim.phase === 'JOINED_CQNL_NET';

  // Puddle graphic visual state (tactile homage to NetManager2's classic puddle link graphic)
  const puddleColor =
    isJoined && sim.nodeA.linkHealthPct >= 65
      ? '#0ea5e9'
      : isJoined
        ? '#f59e0b'
        : '#94a3b8';

  return (
    <div className="flex min-w-0 flex-col gap-2">
      {/* Header & One-Click End-to-End Project Loaders */}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-md border border-slate-200 bg-white px-3 py-2 xl:flex-nowrap dark:border-slate-800 dark:bg-[#0F141F]">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              CQNL_NET_A|B · Dual-Node Proof &amp; Stress Test
            </h2>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              2001 IDC SRA &amp; NetManager2 → 2026 Dual ESP32-S3
            </span>
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-400">
            Node A (ST7789 NetManager2 display) &amp; Node B (Headless SRA Webmin) advertise over Wi-Fi + BLE, join native <span className="font-mono">cqnl_net</span> in range, and exchange variable-length status text over 64-byte 44:16:4 frames.
          </p>
        </div>

        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => handleLoadRole('node_a', 'studio')}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded bg-sky-600 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
          >
            <Monitor className="h-3.5 w-3.5" />
            <span>Load Node A (NetManager2) → Studio 5D</span>
          </button>
          <button
            type="button"
            onClick={() => handleLoadRole('node_b', 'studio')}
            className="inline-flex items-center gap-1.5 whitespace-nowrap rounded border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Server className="h-3.5 w-3.5" />
            <span>Load Node B (SRA Headless) → Studio 5D</span>
          </button>
        </div>
      </section>

      {/* Main 3-Zone Dual-Node Hardware & RF Channel Proof Stage */}
      <div className="grid min-w-0 gap-2 xl:grid-cols-[minmax(0,1fr)_292px_minmax(0,1fr)]">
        {/* LEFT: Node A — ESP32-S3 + ST7789 240x240 Display (NetManager2) */}
        <section className="flex min-w-0 flex-col gap-2 rounded-md border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2 dark:border-slate-800">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <Monitor className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                <h3 className="truncate font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                  Node A · NetManager2
                </h3>
              </div>
              <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                ESP32-S3 · ST7789 240×240 · 6NF Atom Store (replaces Postgres)
              </div>
            </div>
            <span
              className={`shrink-0 font-mono text-[10.5px] font-semibold ${
                isJoined
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-amber-700 dark:text-amber-400'
              }`}
            >
              {isJoined ? 'CQNL_NET LINKED' : 'BEACON SCAN'}
            </span>
          </div>

          {/* Simulated ST7789 240x240 NetManager2 Screen (Puddle Status + Live Stats) */}
          <div className="grid gap-2.5 sm:grid-cols-[176px_minmax(0,1fr)]">
            {/* ST7789 Display Bezel */}
            <div
              data-testid="node-a-display"
              className="flex flex-col justify-between rounded-md border-2 border-slate-800 bg-[#070B12] p-2 font-mono text-slate-100"
            >
              <div className="flex items-center justify-between border-b border-slate-800 pb-1 text-[9px] text-sky-300">
                <span>NM2 · /dev/fb1</span>
                <span className="tabular-nums">240×240</span>
              </div>

              {/* NetManager2 Puddle Topology Graphic (SVG homage) */}
              <div className="my-1.5 flex flex-col items-center">
                <svg
                  viewBox="0 0 160 86"
                  className="h-[82px] w-full"
                  role="img"
                  aria-label={`NetManager2 puddle link health ${sim.nodeA.linkHealthPct} percent`}
                >
                  <defs>
                    <radialGradient id="nm2-puddle-grad" cx="50%" cy="54%" r="52%">
                      <stop offset="0%" stopColor={puddleColor} stopOpacity="0.65" />
                      <stop offset="68%" stopColor={puddleColor} stopOpacity="0.24" />
                      <stop offset="100%" stopColor={puddleColor} stopOpacity="0.03" />
                    </radialGradient>
                  </defs>
                  {/* Organic puddle silhouette */}
                  <path
                    d="M28,50 C20,34 42,20 74,22 C102,24 134,18 140,38 C145,54 126,72 92,72 C62,72 36,68 28,50 Z"
                    fill="url(#nm2-puddle-grad)"
                    stroke={puddleColor}
                    strokeWidth="1.4"
                  />
                  {/* Concentric RF ripple rings inside puddle */}
                  <ellipse
                    cx="82"
                    cy="47"
                    rx="42"
                    ry="17"
                    fill="none"
                    stroke={puddleColor}
                    strokeOpacity="0.45"
                    strokeDasharray={isJoined ? undefined : '4 3'}
                    strokeWidth="1"
                  />
                  <ellipse
                    cx="82"
                    cy="47"
                    rx="23"
                    ry="9.5"
                    fill="none"
                    stroke={puddleColor}
                    strokeOpacity="0.7"
                    strokeWidth="1"
                  />
                  {/* Node A and Node B markers */}
                  <circle cx="48" cy="47" r="4.5" fill="#38bdf8" />
                  <circle cx="116" cy="47" r="4.5" fill={isJoined ? '#34d399' : '#94a3b8'} />
                  <line
                    x1="54"
                    y1="47"
                    x2="110"
                    y2="47"
                    stroke={isJoined ? '#34d399' : '#64748b'}
                    strokeWidth="1.5"
                    strokeDasharray={isJoined ? undefined : '3 3'}
                  />
                  <text x="48" y="38" textAnchor="middle" fill="#e0f2fe" fontSize="8">
                    A
                  </text>
                  <text x="116" y="38" textAnchor="middle" fill="#e0f2fe" fontSize="8">
                    B
                  </text>
                  <text
                    x="82"
                    y="63"
                    textAnchor="middle"
                    fill="#f8fafc"
                    fontSize="9"
                    fontWeight="bold"
                  >
                    {sim.nodeA.linkHealthPct}% · {sim.nodeA.lastSnrDb}dB
                  </text>
                </svg>
              </div>

              <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 border-t border-slate-800 pt-1 text-[9px] tabular-nums">
                <span className="text-slate-400">RSSI</span>
                <span className="text-right text-sky-300">{sim.nodeA.lastRssiDbm} dBm</span>
                <span className="text-slate-400">BEACON</span>
                <span className="text-right text-emerald-300">#{sim.nodeA.beaconCount}</span>
                <span className="text-slate-400">6NF DB</span>
                <span className="text-right text-amber-300">{sim.nodeA.atomsLogged} atoms</span>
              </div>
            </div>

            {/* Live NetManager2 Telemetry Table */}
            <div className="flex min-w-0 flex-col justify-between gap-2">
              <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 font-mono text-[11px] tabular-nums">
                <div className="border-b border-slate-100 pb-1 dark:border-slate-800">
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">RX Reports</div>
                  <div className="font-bold text-slate-900 dark:text-slate-100">
                    {sim.nodeA.rxReports} ({sim.nodeA.crcPassCount} CRC OK)
                  </div>
                </div>
                <div className="border-b border-slate-100 pb-1 dark:border-slate-800">
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">64B Frames RX</div>
                  <div className="font-bold text-slate-900 dark:text-slate-100">
                    {sim.nodeA.rxFrames} ({sim.nodeA.rxBytes} B)
                  </div>
                </div>
                <div className="border-b border-slate-100 pb-1 dark:border-slate-800">
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">Peer Node</div>
                  <div className="truncate font-semibold text-sky-700 dark:text-sky-300">
                    {sim.nodeA.peerOnline ? 'CQNL_NET_B' : 'Searching...'}
                  </div>
                </div>
                <div className="border-b border-slate-100 pb-1 dark:border-slate-800">
                  <div className="text-[10px] text-slate-500 dark:text-slate-400">6NF Facts</div>
                  <div className="font-bold text-emerald-700 dark:text-emerald-400">
                    {sim.nodeA.atomsLogged} static atoms
                  </div>
                </div>
              </div>

              <div className="min-w-0">
                <div className="mb-0.5 flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
                  <span>Latest Reassembled Status Report (RX)</span>
                  {activePacket && (
                    <span className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400">
                      #{activePacket.msgId} · {activePacket.byteLength}B · {activePacket.frameCount}×64B
                    </span>
                  )}
                </div>
                <pre
                  data-testid="node-a-rx-report"
                  className="max-h-24 overflow-auto whitespace-pre-wrap break-words rounded border border-slate-200 bg-slate-50 p-1.5 font-mono text-[10px] leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-200"
                >
                  {sim.nodeA.lastReportText || 'Waiting for first cqnl_net status report...'}
                </pre>
              </div>
            </div>
          </div>
        </section>

        {/* CENTER: Live Wi-Fi + BLE -> native cqnl_net RF Channel & Protocol Controller */}
        <section className="flex min-w-0 flex-col justify-between gap-2 rounded-md border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between border-b border-slate-200 pb-2 dark:border-slate-800">
              <div className="flex items-center gap-1.5">
                <Radio className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                <h3 className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                  Wi-Fi + BLE → cqnl_net
                </h3>
              </div>
              <span className="font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                CH{sim.wifiChannel} · BLE {sim.bleChannel}
              </span>
            </div>

            {/* 4-Stage Discovery & Join Stepper */}
            <div className="grid grid-cols-2 gap-1 font-mono text-[10px]">
              {PHASE_STEPS.map((step, idx) => {
                const active = step.id === sim.phase;
                const done = idx < phaseIndex;
                return (
                  <div
                    key={step.id}
                    className={`rounded border px-1.5 py-1 ${
                      active
                        ? 'border-sky-500 bg-sky-50 font-semibold text-sky-900 dark:border-sky-400 dark:bg-sky-500/15 dark:text-sky-200'
                        : done
                          ? 'border-emerald-300 bg-emerald-50/50 text-emerald-800 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300'
                          : 'border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400'
                    }`}
                  >
                    {step.label}
                  </div>
                );
              })}
            </div>

            {/* Physical Distance / RF Range Slider */}
            <div className="flex flex-col gap-1 border-y border-slate-100 py-2 dark:border-slate-800">
              <div className="flex items-center justify-between text-[11px]">
                <label htmlFor="cqnl-net-distance" className="font-medium text-slate-700 dark:text-slate-300">
                  Node Separation
                </label>
                <span className="font-mono font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                  {sim.distanceMeters} m{' '}
                  <span className="text-[10px] font-normal text-slate-500 dark:text-slate-400">
                    ({sim.distanceMeters <= sim.maxRangeMeters ? 'in range' : '> 35m out of range'})
                  </span>
                </span>
              </div>
              <input
                id="cqnl-net-distance"
                type="range"
                min={2}
                max={60}
                value={sim.distanceMeters}
                onChange={(e) => setSim((prev) => setCqnlNetDistance(prev, Number(e.target.value)))}
                className="w-full accent-sky-600"
              />
              <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 font-mono text-[10px] text-slate-500 tabular-nums dark:text-slate-400">
                <span>
                  RSSI {sim.rssiDbm} dBm · SNR {sim.snrDb} dB
                </span>
                <span className="font-semibold text-slate-700 dark:text-slate-200">
                  Phase: {sim.phase}
                </span>
              </div>
            </div>

            {/* Protocol Action Buttons */}
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setSim((prev) => stepCqnlNetProtocol(prev))}
                className="inline-flex items-center justify-center gap-1 whitespace-nowrap rounded border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Play className="h-3 w-3" />
                <span>Step Protocol</span>
              </button>
              <button
                type="button"
                onClick={() => setSim((prev) => transmitVariableStatusReport(prev))}
                className="inline-flex items-center justify-center gap-1 whitespace-nowrap rounded bg-sky-600 px-2 py-1.5 text-[11px] font-semibold text-white hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950"
              >
                <Send className="h-3 w-3" />
                <span>Send Report</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedMsgId(null);
                  setSim((prev) => runCqnlNetStressBurst(prev, 5));
                }}
                className="inline-flex items-center justify-center gap-1 whitespace-nowrap rounded border border-emerald-500/50 bg-emerald-50 px-2 py-1.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200"
              >
                <Zap className="h-3 w-3" />
                <span>Stress Burst ×5</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setSelectedMsgId(null);
                  setSim(createInitialCqnlNetSim());
                }}
                className="inline-flex items-center justify-center gap-1 whitespace-nowrap rounded border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-[#0B0F17] dark:text-slate-300"
              >
                <RotateCcw className="h-3 w-3" />
                <span>Reset</span>
              </button>
            </div>
          </div>

          {/* Live RF Trace Log */}
          <div className="mt-1">
            <div className="mb-0.5 font-mono text-[10px] font-semibold text-slate-500 dark:text-slate-400">
              RF &amp; Protocol Trace
            </div>
            <div className="max-h-20 overflow-y-auto rounded border border-slate-200 bg-slate-50 p-1.5 font-mono text-[9.5px] leading-snug text-slate-700 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-300">
              {sim.eventLog.slice(0, 6).map((line, i) => (
                <div key={i} className="truncate">
                  {line}
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* RIGHT: Node B — ESP32-S3 Headless (SRA + Embedded Webmin Console) */}
        <section className="flex min-w-0 flex-col gap-2 rounded-md border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-[#0F141F]">
          <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2 dark:border-slate-800">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <Server className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                <h3 className="truncate font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                  Node B · SRA Headless
                </h3>
              </div>
              <div className="text-[10.5px] text-slate-500 dark:text-slate-400">
                ESP32-S3 Headless · No Display · Embedded Webmin HTTP Console
              </div>
            </div>
            <span className="shrink-0 font-mono text-[10.5px] font-semibold text-slate-600 dark:text-slate-300">
              HTTP :80
            </span>
          </div>

          {/* Embedded SRA Webmin Browser Frame */}
          <div className="flex flex-col gap-2 rounded border border-slate-200 bg-slate-50/70 p-2 dark:border-slate-800 dark:bg-[#0B0F17]">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-1.5 font-mono text-[10px] dark:border-slate-800">
              <span className="inline-flex min-w-0 items-center gap-1 truncate text-slate-700 dark:text-slate-300">
                <Globe className="h-3 w-3 shrink-0 text-sky-600 dark:text-sky-400" />
                <span className="truncate">{sim.nodeB.webminEndpoint}</span>
              </span>
              <span className="shrink-0 text-emerald-700 tabular-nums dark:text-emerald-400">
                200 OK · {sim.nodeB.httpRequests} req
              </span>
            </div>

            {/* Variable Packet Payload Controls */}
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <span className="text-[11px] font-medium text-slate-700 dark:text-slate-300">
                Report Size (Variable Text)
              </span>
              <div
                role="group"
                aria-label="Status report verbosity"
                className="flex items-center gap-0.5 rounded border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-[#0F141F]"
              >
                {(
                  [
                    { id: 'short', label: 'Short' },
                    { id: 'standard', label: 'Standard' },
                    { id: 'diagnostic', label: 'Full Diag' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handleVerbosityChange(opt.id)}
                    className={`rounded px-2 py-0.5 text-[10.5px] font-semibold transition-colors ${
                      sim.nodeB.verbosity === opt.id
                        ? 'bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {/* SRA Node Telemetry Counters */}
            <div className="grid grid-cols-4 gap-2 border-y border-slate-200 py-1.5 font-mono text-[10.5px] tabular-nums dark:border-slate-800">
              <div>
                <div className="text-[9.5px] text-slate-500 dark:text-slate-400">TX Reports</div>
                <div className="font-bold text-slate-900 dark:text-slate-100">{sim.nodeB.txReports}</div>
              </div>
              <div>
                <div className="text-[9.5px] text-slate-500 dark:text-slate-400">64B Frags</div>
                <div className="font-bold text-slate-900 dark:text-slate-100">{sim.nodeB.txFrames}</div>
              </div>
              <div>
                <div className="text-[9.5px] text-slate-500 dark:text-slate-400">TX Bytes</div>
                <div className="font-bold text-slate-900 dark:text-slate-100">{sim.nodeB.txBytes}B</div>
              </div>
              <div>
                <div className="text-[9.5px] text-slate-500 dark:text-slate-400">Eb/N0</div>
                <div className="font-bold text-emerald-700 dark:text-emerald-400">
                  {(sim.nodeB.satEbNoTenths / 10).toFixed(1)}dB
                </div>
              </div>
            </div>

            {/* Node B Generated Text Preview */}
            <div className="min-w-0">
              <div className="mb-0.5 flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
                <span>Generated Network Status Payload (TX Buffer)</span>
                <span className="font-mono tabular-nums">
                  {sim.nodeB.lastGeneratedText.length} B · Uptime {sim.nodeB.uptimeSec}s
                </span>
              </div>
              <pre
                data-testid="node-b-tx-report"
                className="max-h-24 overflow-auto whitespace-pre-wrap break-words rounded border border-slate-200 bg-white p-1.5 font-mono text-[10px] leading-relaxed text-slate-800 dark:border-slate-800 dark:bg-[#0F141F] dark:text-slate-200"
              >
                {sim.nodeB.lastGeneratedText || 'No report generated yet.'}
              </pre>
            </div>
          </div>
        </section>
      </div>

      {/* Bottom Proof & Wire-Frame Inspector */}
      <section className="flex min-w-0 flex-col overflow-hidden rounded-md border border-slate-200 bg-white dark:border-slate-800 dark:bg-[#0F141F]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-3 py-1.5 dark:border-slate-800">
          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                { id: 'frames', label: '44:16:4 Wire Frames' },
                { id: 'era', label: '2001 SRA vs 2026 ESP32-S3' },
                { id: 'cpp', label: 'C++17 Firmware' },
                { id: 'perl5005', label: 'Perl 5.005 Bridge' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setBottomTab(tab.id)}
                className={`rounded px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                  bottomTab === tab.id
                    ? 'bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {bottomTab === 'frames' && sim.history.length > 0 && (
            <div className="flex flex-wrap items-center gap-1 font-mono text-[10px]">
              <span className="text-slate-500 dark:text-slate-400">Packets:</span>
              {sim.history.slice(0, 6).map((pkt) => {
                const isSel = activePacket?.msgId === pkt.msgId;
                return (
                  <button
                    key={pkt.msgId}
                    type="button"
                    onClick={() => setSelectedMsgId(pkt.msgId)}
                    className={`rounded border px-1.5 py-0.5 tabular-nums transition-colors ${
                      isSel
                        ? 'border-sky-500 bg-sky-50 font-semibold text-sky-900 dark:border-sky-400 dark:bg-sky-500/15 dark:text-sky-200'
                        : 'border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300'
                    }`}
                  >
                    #{pkt.msgId} ({pkt.byteLength}B · {pkt.frameCount}f)
                  </button>
                );
              })}
            </div>
          )}

          {(bottomTab === 'cpp' || bottomTab === 'perl5005') && (
            <div className="flex items-center gap-1.5">
              {bottomTab === 'cpp' && (
                <div className="flex items-center gap-0.5 rounded border border-slate-200 p-0.5 dark:border-slate-700">
                  <button
                    type="button"
                    onClick={() => setCppRole('node_a')}
                    className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                      cppRole === 'node_a'
                        ? 'bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Node A
                  </button>
                  <button
                    type="button"
                    onClick={() => setCppRole('node_b')}
                    className={`rounded px-2 py-0.5 text-[10px] font-semibold ${
                      cppRole === 'node_b'
                        ? 'bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    Node B
                  </button>
                </div>
              )}
              <button
                type="button"
                onClick={() =>
                  handleCopy(
                    bottomTab,
                    bottomTab === 'cpp' ? cppSource : perlSource
                  )
                }
                className="inline-flex items-center gap-1 rounded border border-slate-200 px-2 py-0.5 text-[10.5px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
              >
                {copiedKey === bottomTab ? (
                  <Check className="h-3 w-3 text-emerald-600" />
                ) : (
                  <Copy className="h-3 w-3" />
                )}
                <span>{copiedKey === bottomTab ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          )}
        </div>

        {/* Tab 1: 44:16:4 Wire Frame Fragmentation Proof Table */}
        {bottomTab === 'frames' && (
          <div className="overflow-x-auto">
            {activePacket ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/70 px-3 py-1.5 font-mono text-[10.5px] dark:border-slate-800 dark:bg-[#0B0F17]">
                  <span className="text-slate-700 dark:text-slate-300">
                    Packet #{activePacket.msgId} ({activePacket.fromNode} → {activePacket.toNode}) ·{' '}
                    <strong className="tabular-nums">{activePacket.byteLength} bytes</strong> split into{' '}
                    <strong className="tabular-nums">{activePacket.frameCount} × 64B</strong> frames (44B workspace + 16B self-state + 4B bind)
                  </span>
                  <span
                    className={`font-semibold ${
                      activePacket.crcOk && activePacket.reassemblyMatch
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-rose-700 dark:text-rose-400'
                    }`}
                  >
                    {activePacket.crcOk && activePacket.reassemblyMatch
                      ? 'REASSEMBLY EXACT · CRC-16 VERIFIED'
                      : 'INTEGRITY FAULT'}
                  </span>
                </div>
                <table className="w-full border-collapse text-left font-mono text-[11px] tabular-nums">
                  <thead>
                    <tr className="border-b border-slate-200 text-[10px] text-slate-500 dark:border-slate-800 dark:text-slate-400">
                      <th className="px-3 py-1.5 font-semibold">Frag</th>
                      <th className="px-3 py-1.5 font-semibold">Bus Layout</th>
                      <th className="px-3 py-1.5 font-semibold">Text Len</th>
                      <th className="px-3 py-1.5 font-semibold">Bind (4B)</th>
                      <th className="px-3 py-1.5 font-semibold">CRC-16</th>
                      <th className="px-3 py-1.5 font-semibold">Payload Slice (40B max / frame)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                    {activePacket.frames.map((frame) => (
                      <tr
                        key={frame.frameIndex}
                        className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30"
                      >
                        <td className="px-3 py-1.5 font-semibold text-sky-700 dark:text-sky-300">
                          {frame.fragIdx + 1}/{frame.fragTotal}
                        </td>
                        <td className="px-3 py-1.5 text-slate-600 dark:text-slate-400">
                          44:16:4 (64B)
                        </td>
                        <td className="px-3 py-1.5 text-slate-900 dark:text-slate-100">
                          {frame.chunkLen} B
                        </td>
                        <td className="px-3 py-1.5 text-violet-700 dark:text-violet-300">
                          {frame.bindMaskHex}
                        </td>
                        <td className="px-3 py-1.5 text-emerald-700 dark:text-emerald-400">
                          {frame.crc16Hex}
                        </td>
                        <td className="max-w-[440px] truncate px-3 py-1.5 text-slate-800 dark:text-slate-200">
                          {frame.chunkText.replace(/\n/g, ' ↵ ')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            ) : (
              <div className="p-4 text-center text-xs text-slate-500">
                Bring nodes into range and transmit a status report to inspect live 44:16:4 wire frames.
              </div>
            )}
          </div>
        )}

        {/* Tab 2: 2001 IDC SRA & NetManager2 vs 2026 ESP32-S3 Comparison */}
        {bottomTab === 'era' && (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] text-slate-600 dark:border-slate-800 dark:bg-[#0B0F17] dark:text-slate-300">
                  <th className="px-3 py-2 font-semibold">Architecture Dimension</th>
                  <th className="px-3 py-2 font-semibold">2001 IDC SRA</th>
                  <th className="px-3 py-2 font-semibold">NetManager2 (Production)</th>
                  <th className="px-3 py-2 font-semibold text-sky-700 dark:text-sky-300">
                    2026 CQNL_NET_A|B (ESP32-S3)
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {CQNL_NET_ERA_TABLE.map((row) => (
                  <tr key={row.dimension}>
                    <td className="px-3 py-2 font-semibold text-slate-800 dark:text-slate-200">
                      {row.dimension}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                      {row.sra2001}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-slate-600 dark:text-slate-400">
                      {row.netManager2}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] font-semibold text-emerald-800 dark:text-emerald-300">
                      {row.cqnlNet2026}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Tab 3: C++17 Zero-Heap Firmware */}
        {bottomTab === 'cpp' && (
          <div className="max-h-64 overflow-auto bg-[#0B0F17] p-3">
            <CodeHighlight code={cppSource} lang="cpp" />
          </div>
        )}

        {/* Tab 4: Perl 5.005 Legacy Bridge */}
        {bottomTab === 'perl5005' && (
          <div className="max-h-64 overflow-auto bg-[#0B0F17] p-3">
            <CodeHighlight code={perlSource} lang="plain" />
          </div>
        )}
      </section>

      {/* Quick Cross-Panel Launch Footer (zero fake telemetry — pure user navigation actions) */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
        <div className="flex items-center gap-2">
          <Wifi className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
          <span>
            Both Node A &amp; Node B bundles populate Qt&lt;T&gt;, FSM handlers, 6NF atoms, 4-rail EPOC 44:16:4, UML→Scheme, and Flash ZIP.
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => handleLoadRole('node_a', 'wysiwyg')}
            className="inline-flex items-center gap-1 font-medium text-sky-700 hover:underline dark:text-sky-300"
          >
            <Cpu className="h-3 w-3" />
            <span>Inspect Node A in Qt&lt;T&gt;</span>
          </button>
          <span aria-hidden="true">·</span>
          <button
            type="button"
            onClick={() => handleLoadRole('node_b', 'trace')}
            className="inline-flex items-center gap-1 font-medium text-emerald-700 hover:underline dark:text-emerald-300"
          >
            <Server className="h-3 w-3" />
            <span>Simulate Node B Headless</span>
          </button>
        </div>
      </div>
    </div>
  );
}
