import type { CurriculumEvalReport, DomainLikertStats } from '../../types/evalBridge';
import { escapeXml } from './xmlEscape';

export interface HwpxEmbeddedImage {
  id: string; // e.g. 'chart_3party'
  fileName: string; // e.g. 'chart_3party.png'
  pngBytes: Uint8Array;
  widthPx: number;
  heightPx: number;
  caption?: string;
}

export function buildThreePartyBarSvgString(domains: DomainLikertStats[]): string {
  const width = 760;
  const height = 300;
  const padLeft = 46;
  const padRight = 22;
  const padTop = 36;
  const padBottom = 54;
  const chartW = width - padLeft - padRight;
  const chartH = height - padTop - padBottom;
  const slotW = domains.length > 0 ? chartW / domains.length : chartW;
  const barW = Math.min(22, Math.max(10, (slotW - 26) / 3));
  const yScale = (score: number) => padTop + chartH - ((score - 1) / 4) * chartH;

  const gridLines = [1, 2, 3, 4, 5]
    .map((tick) => {
      const y = yScale(tick).toFixed(1);
      const dash = tick === 4 ? ' stroke-dasharray="4 4"' : '';
      return `<line x1="${padLeft}" y1="${y}" x2="${width - padRight}" y2="${y}" stroke="${tick === 4 ? '#CBD5E1' : '#E2E8F0'}"${dash}/>
      <text x="${padLeft - 8}" y="${(Number(y) + 4).toFixed(1)}" text-anchor="end" fill="#64748B" font-size="11">${tick.toFixed(1)}</text>`;
    })
    .join('\n');

  const barsSvg = domains
    .map((d, idx) => {
      const cx = padLeft + slotW * idx + slotW / 2;
      const highlight = d.isBlindSpot
        ? `<rect x="${(padLeft + slotW * idx + 4).toFixed(1)}" y="${padTop - 6}" width="${(slotW - 8).toFixed(1)}" height="${chartH + 8}" rx="8" fill="#FEF2F2" opacity="0.85"/>`
        : d.isTeacherBurnoutGap
          ? `<rect x="${(padLeft + slotW * idx + 4).toFixed(1)}" y="${padTop - 6}" width="${(slotW - 8).toFixed(1)}" height="${chartH + 8}" rx="8" fill="#F5F3FF" opacity="0.85"/>`
          : '';

      const bars = [
        { val: d.student?.mean ?? null, color: '#2563EB', offset: -barW - 3 },
        { val: d.parent?.mean ?? null, color: '#0D9488', offset: 0 },
        { val: d.teacher?.mean ?? null, color: '#D97706', offset: barW + 3 },
      ]
        .map((b) => {
          if (b.val === null) return '';
          const topY = yScale(b.val);
          const barH = Math.max(2, padTop + chartH - topY);
          return `<rect x="${(cx + b.offset - barW / 2).toFixed(1)}" y="${topY.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}" rx="3" fill="${b.color}"/>
          <text x="${(cx + b.offset).toFixed(1)}" y="${(topY - 5).toFixed(1)}" text-anchor="middle" fill="#334155" font-size="9.5" font-weight="700">${b.val.toFixed(1)}</text>`;
        })
        .join('\n');

      const gapBadge = d.isBlindSpot
        ? `<text x="${cx.toFixed(1)}" y="${height - 10}" text-anchor="middle" fill="#DC2626" font-size="10" font-weight="700">Gap +${d.gapMax.toFixed(2)}</text>`
        : d.isTeacherBurnoutGap
          ? `<text x="${cx.toFixed(1)}" y="${height - 10}" text-anchor="middle" fill="#7C3AED" font-size="10" font-weight="700">교직원 ${d.gapMin.toFixed(2)}</text>`
          : '';

      return `${highlight}\n${bars}
      <text x="${cx.toFixed(1)}" y="${height - 26}" text-anchor="middle" fill="${d.isBlindSpot ? '#B91C1C' : '#1E293B'}" font-size="11" font-weight="700">${escapeXml(d.domain)}</text>
      ${gapBadge}`;
    })
    .join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="${width}" height="${height}" fill="#FFFFFF"/>
  <g font-family="Apple SD Gothic Neo, Malgun Gothic, Noto Sans KR, sans-serif">
    <text x="${padLeft}" y="20" fill="#1B365D" font-size="13" font-weight="700">영역별 3주체 만족도 비교 (5점 척도)</text>
    <circle cx="${width - 210}" cy="15" r="4.5" fill="#2563EB"/><text x="${width - 200}" y="19" fill="#334155" font-size="11">학생</text>
    <circle cx="${width - 150}" cy="15" r="4.5" fill="#0D9488"/><text x="${width - 140}" y="19" fill="#334155" font-size="11">학부모</text>
    <circle cx="${width - 80}" cy="15" r="4.5" fill="#D97706"/><text x="${width - 70}" y="19" fill="#334155" font-size="11">교직원</text>
    ${gridLines}
    ${barsSvg}
  </g>
</svg>`;
}

export function buildDumbbellGapSvgString(domains: DomainLikertStats[]): string {
  const sorted = [...domains].sort(
    (a, b) => Math.max(b.gapMax, Math.abs(b.gapMin)) - Math.max(a.gapMax, Math.abs(a.gapMin)),
  );
  const width = 760;
  const rowH = 42;
  const padTop = 44;
  const padLeft = 138;
  const padRight = 96;
  const height = Math.max(160, padTop + sorted.length * rowH + 28);
  const trackW = width - padLeft - padRight;
  const xScale = (score: number) => padLeft + ((Math.max(1, Math.min(5, score)) - 1) / 4) * trackW;

  const ticks = [1, 2, 3, 4, 5]
    .map((t) => {
      const x = xScale(t).toFixed(1);
      return `<line x1="${x}" y1="${padTop - 8}" x2="${x}" y2="${height - 22}" stroke="#E2E8F0" stroke-dasharray="${t === 1 || t === 5 ? '' : '3 3'}"/>
      <text x="${x}" y="${height - 6}" text-anchor="middle" fill="#64748B" font-size="10">${t.toFixed(1)}</text>`;
    })
    .join('\n');

  const rows = sorted
    .map((d, idx) => {
      const y = padTop + idx * rowH + 16;
      const vals = [d.student?.mean, d.parent?.mean, d.teacher?.mean].filter(
        (v): v is number => typeof v === 'number',
      );
      const minV = vals.length > 0 ? Math.min(...vals) : 3;
      const maxV = vals.length > 0 ? Math.max(...vals) : 3;

      const x1 = xScale(minV).toFixed(1);
      const x2 = xScale(maxV).toFixed(1);

      const dots = [
        d.student ? `<circle cx="${xScale(d.student.mean).toFixed(1)}" cy="${y}" r="6" fill="#2563EB" stroke="#FFFFFF" stroke-width="1.5"/>` : '',
        d.parent ? `<circle cx="${xScale(d.parent.mean).toFixed(1)}" cy="${y}" r="6" fill="#0D9488" stroke="#FFFFFF" stroke-width="1.5"/>` : '',
        d.teacher ? `<circle cx="${xScale(d.teacher.mean).toFixed(1)}" cy="${y}" r="6" fill="#D97706" stroke="#FFFFFF" stroke-width="1.5"/>` : '',
      ].join('\n');

      const labelText = d.isBlindSpot
        ? `Gap +${d.gapMax.toFixed(2)}`
        : d.isTeacherBurnoutGap
          ? `소진 ${d.gapMin.toFixed(2)}`
          : `Gap ${d.gapMax > 0 ? '+' : ''}${d.gapMax.toFixed(2)}`;
      const labelColor = d.isBlindSpot ? '#DC2626' : d.isTeacherBurnoutGap ? '#7C3AED' : '#475569';

      return `<text x="${padLeft - 10}" y="${y + 4}" text-anchor="end" fill="#1E293B" font-size="11.5" font-weight="700">${escapeXml(d.domain)}</text>
      <rect x="${padLeft}" y="${y - 9}" width="${trackW}" height="18" rx="6" fill="#F8FAFC"/>
      <line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="${d.isBlindSpot ? '#FCA5A5' : '#CBD5E1'}" stroke-width="6" stroke-linecap="round"/>
      ${dots}
      <text x="${width - 10}" y="${y + 4}" text-anchor="end" fill="${labelColor}" font-size="11" font-weight="700">${labelText}</text>`;
    })
    .join('\n');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
  <rect width="${width}" height="${height}" fill="#FFFFFF"/>
  <g font-family="Apple SD Gothic Neo, Malgun Gothic, Noto Sans KR, sans-serif">
    <text x="14" y="22" fill="#1B365D" font-size="13" font-weight="700">3주체 인식 괴리(Blind Spot) 덤벨 차트</text>
    ${ticks}
    ${rows}
  </g>
</svg>`;
}

async function svgStringToPngBytes(
  svgString: string,
  width: number,
  height: number,
  scale = 2,
): Promise<Uint8Array | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return null;
  }

  return new Promise<Uint8Array | null>((resolve) => {
    const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const url = URL.createObjectURL(svgBlob);
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(width * scale);
        canvas.height = Math.round(height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(url);
          resolve(null);
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.scale(scale, scale);
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob((blob) => {
          URL.revokeObjectURL(url);
          if (!blob) {
            resolve(null);
            return;
          }
          blob
            .arrayBuffer()
            .then((buf) => resolve(new Uint8Array(buf)))
            .catch(() => resolve(null));
        }, 'image/png');
      } catch {
        URL.revokeObjectURL(url);
        resolve(null);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve(null);
    };
    img.src = url;
  });
}

/**
 * Renders the 3-party grouped bar chart & Blind Spot dumbbell chart as crisp 2x PNG images
 * ready to be embedded inside `.hwpx` (`BinData/*.png` + `<hp:pic>`).
 */
export async function renderReportChartsAsPng(
  report: CurriculumEvalReport,
): Promise<HwpxEmbeddedImage[]> {
  const domains = report.quantSummary.domainScores;
  if (domains.length === 0) return [];

  const images: HwpxEmbeddedImage[] = [];

  const barSvg = buildThreePartyBarSvgString(domains);
  const barPng = await svgStringToPngBytes(barSvg, 760, 300, 2);
  if (barPng) {
    images.push({
      id: 'chart_3party',
      fileName: 'chart_3party.png',
      pngBytes: barPng,
      widthPx: 760,
      heightPx: 300,
      caption: '[그림 1] 영역별 학생·학부모·교직원 3주체 만족도 비교 차트',
    });
  }

  const dumbbellHeight = Math.max(160, 44 + domains.length * 42 + 28);
  const dumbbellSvg = buildDumbbellGapSvgString(domains);
  const dumbbellPng = await svgStringToPngBytes(dumbbellSvg, 760, dumbbellHeight, 2);
  if (dumbbellPng) {
    images.push({
      id: 'chart_gap',
      fileName: 'chart_gap.png',
      pngBytes: dumbbellPng,
      widthPx: 760,
      heightPx: dumbbellHeight,
      caption: '[그림 2] 영역별 3주체 인식 괴리(Blind Spot) 덤벨 차트',
    });
  }

  return images;
}
