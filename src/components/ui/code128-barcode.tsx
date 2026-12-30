"use client";

import React, { useMemo } from "react";
import { encodeCode128B } from "@/lib/codificacion-corporativa";

interface Code128BarcodeProps {
  value: string;
  height?: number;
  showLabel?: boolean;
  className?: string;
}

/** Componente React puro que renderiza un código de barras Code 128B en SVG nítido. */
export function Code128Barcode({
  value,
  height = 38,
  showLabel = true,
  className = "",
}: Code128BarcodeProps) {
  const clean = String(value || "").trim();
  const { bits, bars } = useMemo(() => {
    const b = encodeCode128B(clean);
    const r: Array<{ x: number; w: number }> = [];
    let i = 0;
    while (i < b.length) {
      if (b[i] === 1) {
        let j = i;
        while (j < b.length && b[j] === 1) j++;
        r.push({ x: i, w: j - i });
        i = j;
      } else {
        i++;
      }
    }
    return { bits: b, bars: r };
  }, [clean]);

  if (!clean || !bits.length) return null;

  return (
    <div className={`inline-flex flex-col items-center bg-white rounded border px-2 py-1.5 ${className}`}>
      <svg
        viewBox={`0 0 ${bits.length} ${height}`}
        className="w-full max-w-[220px]"
        style={{ height }}
        preserveAspectRatio="none"
        role="img"
        aria-label={`Code 128 ${clean}`}
      >
        <rect width={bits.length} height={height} fill="#ffffff" />
        {bars.map((bar, idx) => (
          <rect key={idx} x={bar.x} y={0} width={bar.w} height={height} fill="#0f172a" />
        ))}
      </svg>
      {showLabel && (
        <span className="font-mono text-[10px] font-semibold tracking-wider text-slate-900 mt-0.5">
          {clean}
        </span>
      )}
    </div>
  );
}
