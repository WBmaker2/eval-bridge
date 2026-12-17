import { useState } from 'react';
import { Download, FileSpreadsheet, FileText, MessageSquareText, Printer } from 'lucide-react';
import type { CurriculumEvalReport } from '../types/evalBridge';
import {
  buildEvalReportHwpxBlob,
  buildWorkshopHandoutHwpxBlob,
} from '../services/hwpx/evalReportHwpxBuilder';
import { buildOpenEndedClassificationCsv } from '../services/stats/topicAggregator';

interface ExportToolbarProps {
  report: CurriculumEvalReport;
  onRequestPrintWorkshop?: () => void;
  compact?: boolean;
}

function triggerDownload(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function ExportToolbar({
  report,
  onRequestPrintWorkshop,
  compact = false,
}: ExportToolbarProps) {
  const [busy, setBusy] = useState<'report' | 'workshop' | 'csv' | null>(null);

  const safeSchool = report.schoolProfile.schoolName.replace(/[/\\?%*:|"<>]/g, '_');

  const handleDownloadReportHwpx = async () => {
    setBusy('report');
    try {
      const blob = await buildEvalReportHwpxBlob(report);
      triggerDownload(
        blob,
        `${report.schoolProfile.academicYear}_${safeSchool}_교육과정평가_개선보고서.hwpx`,
      );
    } finally {
      setBusy(null);
    }
  };

  const handleDownloadWorkshopHwpx = async () => {
    setBusy('workshop');
    try {
      const blob = await buildWorkshopHandoutHwpxBlob(report);
      triggerDownload(
        blob,
        `${report.schoolProfile.nextAcademicYear}_${safeSchool}_교직원대토론회_발제지.hwpx`,
      );
    } finally {
      setBusy(null);
    }
  };

  const handleDownloadCsv = () => {
    setBusy('csv');
    try {
      const csvText = buildOpenEndedClassificationCsv(report.openEndedClassifications);
      const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
      triggerDownload(
        blob,
        `${report.schoolProfile.academicYear}_${safeSchool}_주관식분류결과.csv`,
      );
    } finally {
      setBusy(null);
    }
  };

  const handlePrint = () => {
    if (onRequestPrintWorkshop) {
      onRequestPrintWorkshop();
    } else {
      window.print();
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2 no-print">
      <button
        type="button"
        onClick={handleDownloadReportHwpx}
        disabled={busy !== null}
        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#1B365D] text-white hover:bg-[#142947] disabled:opacity-60 shadow-xs transition-colors cursor-pointer"
      >
        <FileText className="w-3.5 h-3.5" />
        <span>{busy === 'report' ? '생성 중...' : compact ? '보고서 .hwpx' : '평가·개선 보고서 .hwpx'}</span>
      </button>

      <button
        type="button"
        onClick={handleDownloadWorkshopHwpx}
        disabled={busy !== null}
        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-white text-[#1B365D] border border-[#1B365D]/30 hover:bg-[#1B365D]/5 disabled:opacity-60 transition-colors cursor-pointer"
      >
        <MessageSquareText className="w-3.5 h-3.5" />
        <span>{busy === 'workshop' ? '생성 중...' : compact ? '발제지 .hwpx' : '대토론회 발제지 .hwpx'}</span>
      </button>

      <button
        type="button"
        onClick={handlePrint}
        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 transition-colors cursor-pointer"
      >
        <Printer className="w-3.5 h-3.5" />
        <span>A4 인쇄/PDF</span>
      </button>

      {!compact && (
        <button
          type="button"
          onClick={handleDownloadCsv}
          disabled={busy !== null || report.openEndedClassifications.length === 0}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white text-emerald-700 border border-emerald-300 hover:bg-emerald-50 disabled:opacity-50 transition-colors cursor-pointer"
        >
          {busy === 'csv' ? (
            <Download className="w-3.5 h-3.5 animate-bounce" />
          ) : (
            <FileSpreadsheet className="w-3.5 h-3.5" />
          )}
          <span>주관식 분류 CSV</span>
        </button>
      )}
    </div>
  );
}
