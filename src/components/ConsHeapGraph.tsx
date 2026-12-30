import { useState } from 'react';
import { toHex } from '../engine/lisp';
import type { ConsCell, Value } from '../engine/types';

interface ConsHeapGraphProps {
  heap: ConsCell[];
  compact?: boolean;
  rootAddr?: number | null;
}

function shortAtom(v: Value): string {
  switch (v.kind) {
    case 'nil':
      return '()';
    case 'number':
      return String(v.value);
    case 'symbol':
      return v.name.length > 7 ? v.name.slice(0, 6) + '…' : v.name;
    case 'string': {
      const s = `"${v.value}"`;
      return s.length > 7 ? s.slice(0, 6) + '…' : s;
    }
    case 'bool':
      return v.value ? '#t' : '#f';
    case 'pair':
      return toHex(v.addr, 4).slice(2);
    case 'closure':
      return v.name ? `fn:${v.name}` : 'λ';
    case 'ret':
      return 'ret';
    case 'fp':
      return 'fp';
  }
}

export function ConsHeapGraph({ heap, compact = false, rootAddr = null }: ConsHeapGraphProps) {
  const [hoveredAddr, setHoveredAddr] = useState<number | null>(null);

  if (heap.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-md border border-dashed border-slate-200 px-4 py-8 text-center dark:border-slate-800">
        <p className="text-sm font-medium text-slate-700 dark:text-slate-300">No cons cells allocated</p>
        <p className="mt-1 max-w-xs text-xs text-slate-500 dark:text-slate-400">
          Run a program using <span className="font-mono">cons</span>, <span className="font-mono">list</span>,{' '}
          <span className="font-mono">quote</span>, or <span className="font-mono">(. a b)</span> to inspect live heap
          pointers.
        </p>
      </div>
    );
  }

  const maxVisible = compact ? Math.min(heap.length, 16) : Math.min(heap.length, 48);
  const cells = heap.slice(0, maxVisible);
  const cellW = compact ? 104 : 122;
  const cellH = compact ? 42 : 46;
  const slotW = cellW / 2;
  const gapX = compact ? 36 : 48;
  const gapY = compact ? 58 : 70;
  const cols = compact ? 2 : 4;
  const padX = 28;
  const padY = 30;

  const positions = new Map<number, { x: number; y: number; col: number; row: number }>();
  cells.forEach((cell, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    positions.set(cell.addr, {
      x: padX + col * (cellW + gapX),
      y: padY + row * (cellH + gapY),
      col,
      row,
    });
  });

  const rows = Math.ceil(cells.length / cols);
  const usedCols = Math.min(cols, cells.length);
  const svgW = padX * 2 + usedCols * cellW + Math.max(0, usedCols - 1) * gapX;
  const svgH = padY + rows * cellH + Math.max(0, rows - 1) * gapY + 46;

  const renderArrow = (fromCell: ConsCell, slot: 'car' | 'cdr', targetAddr: number) => {
    const src = positions.get(fromCell.addr);
    const dst = positions.get(targetAddr);
    if (!src || !dst) return null;

    const sx = slot === 'car' ? src.x + slotW * 0.5 : src.x + slotW * 1.5;
    const sy = src.y + cellH * 0.5;
    const highlighted = hoveredAddr === fromCell.addr || hoveredAddr === targetAddr;
    const strokeColor = highlighted ? '#2563EB' : slot === 'cdr' ? '#059669' : '#D97706';

    let d = '';
    if (dst.row === src.row && dst.col === src.col + 1 && slot === 'cdr') {
      d = `M ${sx} ${sy} L ${dst.x - 4} ${dst.y + cellH * 0.5}`;
    } else if (dst.row === src.row && dst.col < src.col) {
      // Route backward links cleanly beneath the cell boxes to avoid overlapping address headers
      const underY = src.y + cellH + 30;
      const entryX = dst.x + slotW;
      d = `M ${sx} ${sy} L ${sx} ${underY - 6} Q ${sx} ${underY} ${sx - 6} ${underY} L ${entryX + 6} ${underY} Q ${entryX} ${underY} ${entryX} ${underY - 6} L ${entryX} ${dst.y + cellH + 4}`;
    } else if (dst.row === src.row + 1 && dst.col === 0 && src.col === cols - 1 && slot === 'cdr') {
      const midY = src.y + cellH + gapY * 0.52;
      d = `M ${sx} ${sy} L ${src.x + cellW + 14} ${sy} L ${src.x + cellW + 14} ${midY} L ${
        dst.x + cellW * 0.5
      } ${midY} L ${dst.x + cellW * 0.5} ${dst.y - 4}`;
    } else if (dst.y > src.y) {
      d = `M ${sx} ${src.y + cellH} C ${sx} ${src.y + cellH + 22}, ${dst.x + cellW * 0.5} ${
        dst.y - 22
      }, ${dst.x + cellW * 0.5} ${dst.y - 4}`;
    } else {
      const underY = Math.max(src.y, dst.y) + cellH + 34;
      d = `M ${sx} ${src.y + cellH} C ${sx} ${underY}, ${dst.x + cellW * 0.5} ${underY}, ${
        dst.x + cellW * 0.5
      } ${dst.y + cellH + 4}`;
    }

    return (
      <g key={`${fromCell.addr}-${slot}-${targetAddr}`}>
        <circle cx={sx} cy={sy} r={2.75} fill={strokeColor} />
        <path
          d={d}
          fill="none"
          stroke={strokeColor}
          strokeWidth={highlighted ? 2 : 1.5}
          strokeOpacity={hoveredAddr !== null && !highlighted ? 0.25 : 0.85}
          markerEnd={slot === 'cdr' ? 'url(#arrow-cdr)' : 'url(#arrow-car)'}
        />
      </g>
    );
  };

  const maxDisplayWidth = compact ? svgW * 1.15 : svgW * 1.3;

  return (
    <div className="flex w-full justify-center overflow-x-auto rounded-md border border-slate-200 bg-slate-50/70 px-2 py-3 dark:border-slate-800 dark:bg-[#0D121C]">
      <svg
        viewBox={`0 0 ${svgW} ${svgH}`}
        className="h-auto w-full min-w-[240px]"
        style={{ maxWidth: `${Math.round(maxDisplayWidth)}px`, maxHeight: compact ? '300px' : '420px' }}
        role="img"
        aria-label={`Cons-cell heap graph showing ${cells.length} allocated pairs`}
      >
        <defs>
          <marker id="arrow-cdr" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
            <path d="M0,0 L6,3 L0,6 Z" fill="#059669" />
          </marker>
          <marker id="arrow-car" markerWidth="6" markerHeight="6" refX="5" refY="3" orient="auto">
            <path d="M0,0 L6,3 L0,6 Z" fill="#D97706" />
          </marker>
        </defs>

        {/* Pointer edges first so boxes sit crisply on top */}
        {cells.map((cell) => (
          <g key={`edges-${cell.addr}`}>
            {cell.car.kind === 'pair' && renderArrow(cell, 'car', cell.car.addr)}
            {cell.cdr.kind === 'pair' && renderArrow(cell, 'cdr', cell.cdr.addr)}
          </g>
        ))}

        {/* Cons cell boxes */}
        {cells.map((cell) => {
          const pos = positions.get(cell.addr)!;
          const isRoot = rootAddr === cell.addr;
          const isHovered = hoveredAddr === cell.addr;

          return (
            <g
              key={cell.addr}
              onMouseEnter={() => setHoveredAddr(cell.addr)}
              onMouseLeave={() => setHoveredAddr(null)}
              className="cursor-pointer"
            >
              {/* Address header */}
              <text
                x={pos.x}
                y={pos.y - 6}
                className="fill-slate-500 font-mono text-[9.5px] dark:fill-slate-400"
              >
                {toHex(cell.addr, 4)}
                {isRoot ? ' · R0' : ''}
              </text>

              {/* Outer cell frame */}
              <rect
                x={pos.x}
                y={pos.y}
                width={cellW}
                height={cellH}
                rx={5}
                className={`transition-colors ${
                  isHovered
                    ? 'fill-blue-50 stroke-blue-600 dark:fill-blue-950/50 dark:stroke-blue-400'
                    : isRoot
                      ? 'fill-white stroke-emerald-600 dark:fill-slate-900 dark:stroke-emerald-500'
                      : 'fill-white stroke-slate-300 dark:fill-slate-900 dark:stroke-slate-700'
                }`}
                strokeWidth={isHovered || isRoot ? 1.75 : 1}
              />

              {/* Mid divider between car and cdr */}
              <line
                x1={pos.x + slotW}
                y1={pos.y}
                x2={pos.x + slotW}
                y2={pos.y + cellH}
                className="stroke-slate-200 dark:stroke-slate-700"
                strokeWidth={1}
              />

              {/* CAR slot */}
              {cell.car.kind === 'nil' ? (
                <line
                  x1={pos.x + 8}
                  y1={pos.y + cellH - 8}
                  x2={pos.x + slotW - 8}
                  y2={pos.y + 8}
                  className="stroke-slate-400 dark:stroke-slate-500"
                  strokeWidth={1.25}
                />
              ) : cell.car.kind !== 'pair' ? (
                <text
                  x={pos.x + slotW / 2}
                  y={pos.y + cellH / 2 + 4}
                  textAnchor="middle"
                  className="fill-slate-900 font-mono text-[10.5px] font-medium dark:fill-slate-100"
                >
                  {shortAtom(cell.car)}
                </text>
              ) : null}

              {/* CDR slot */}
              {cell.cdr.kind === 'nil' ? (
                <line
                  x1={pos.x + slotW + 8}
                  y1={pos.y + cellH - 8}
                  x2={pos.x + cellW - 8}
                  y2={pos.y + 8}
                  className="stroke-slate-400 dark:stroke-slate-500"
                  strokeWidth={1.25}
                />
              ) : cell.cdr.kind !== 'pair' ? (
                <text
                  x={pos.x + slotW * 1.5}
                  y={pos.y + cellH / 2 + 4}
                  textAnchor="middle"
                  className="fill-slate-900 font-mono text-[10.5px] font-medium dark:fill-slate-100"
                >
                  {shortAtom(cell.cdr)}
                </text>
              ) : null}

              {/* Micro slot labels */}
              <text
                x={pos.x + slotW / 2}
                y={pos.y + cellH + 11}
                textAnchor="middle"
                className="fill-slate-400 font-mono text-[8.5px] dark:fill-slate-500"
              >
                car
              </text>
              <text
                x={pos.x + slotW * 1.5}
                y={pos.y + cellH + 11}
                textAnchor="middle"
                className="fill-slate-400 font-mono text-[8.5px] dark:fill-slate-500"
              >
                cdr
              </text>
            </g>
          );
        })}
      </svg>

      {heap.length > maxVisible && (
        <div className="border-t border-slate-200 px-3 py-1.5 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
          Showing {maxVisible} of {heap.length} allocated cons cells
        </div>
      )}
    </div>
  );
}


