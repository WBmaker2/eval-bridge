import { useState } from 'react';
import {
  Download,
  FileJson2,
  FileSpreadsheet,
  FileText,
  FolderArchive,
  Mail,
  MessageSquareText,
  Presentation,
  Printer,
} from 'lucide-react';
import { buildEvalReportPptxBlob } from '../services/export/pptxReportBuilder';
import {
  buildDepartmentExcerptsZipBlob,
  buildEvalReportHwpxBlob,
  buildParentNoticeHwpxBlob,
  buildWorkshopHandoutHwpxBlob,
} from '../services/hwpx/evalReportHwpxBuilder';
import {
  buildFullExcelWorkbookBlob,
  buildOpenEndedClassificationCsv,
} from '../services/stats/topicAggregator';
import { serializeReportProjectJson } from '../services/storage/evalSessionDb';
import type { CurriculumEvalReport, HwpxReportFormat } from '../types/evalBridge';

interface ExportToolbarProps {
  report: CurriculumEvalReport;
  onRequestPrintWorkshop?: () => void;
  compact?: boolean;
}

export function triggerDownload(blob: Blob, fileName: string) {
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
  const [busy, setBusy] = useState<
    'report' | 'workshop' | 'notice' | 'pptx' | 'deptZip' | 'xlsx' | 'csv' | 'json' | null
  >(null);
  const [hwpxFormat, setHwpxFormat] = useState<HwpxReportFormat>('MODERN');

  const safeSchool = report.schoolProfile.schoolName.replace(/[/\\?%*:|"<>]/g, '_');

  const handleDownloadReportHwpx = async () => {
    setBusy('report');
    try {
      const blob = await buildEvalReportHwpxBlob(report, {
        format: hwpxFormat,
        includeCharts: true,
        includeApprovalBox: hwpxFormat === 'OFFICIAL',
      });
      const suffix = hwpxFormat === 'OFFICIAL' ? '공문서표준' : '보고서';
      triggerDownload(
        blob,
        `${report.schoolProfile.academicYear}_${safeSchool}_교육과정평가_${suffix}.hwpx`,
      );
    } finally {
      setBusy(null);
    }
  };

  const handleDownloadWorkshopHwpx = async () => {
    setBusy('workshop');
    try {
      const blob = await buildWorkshopHandoutHwpxBlob(report, hwpxFormat);
      triggerDownload(
        blob,
        `${report.schoolProfile.nextAcademicYear}_${safeSchool}_교직원대토론회_발제지.hwpx`,
      );
    } finally {
      setBusy(null);
    }
  };

  const handleDownloadParentNoticeHwpx = async () => {
    setBusy('notice');
    try {
      const blob = await buildParentNoticeHwpxBlob(report, hwpxFormat);
      triggerDownload(
        blob,
        `${report.schoolProfile.academicYear}_${safeSchool}_평가결과안내_가정통신문.hwpx`,
      );
    } finally {
      setBusy(null);
    }
  };

  const handleDownloadPptx = async () => {
    setBusy('pptx');
    try {
      const blob = await buildEvalReportPptxBlob(report);
      triggerDownload(
        blob,
        `${report.schoolProfile.academicYear}_${safeSchool}_교육과정평가_발표자료.pptx`,
      );
    } finally {
      setBusy(null);
    }
  };

  const handleDownloadDeptZip = async () => {
    setBusy('deptZip');
    try {
      const blob = await buildDepartmentExcerptsZipBlob(report, hwpxFormat);
      triggerDownload(
        blob,
        `${report.schoolProfile.nextAcademicYear}_${safeSchool}_부서별개선과제_hwpx묶음.zip`,
      );
    } finally {
      setBusy(null);
    }
  };

  const handleDownloadExcel = async () => {
    setBusy('xlsx');
    try {
      const blob = await buildFullExcelWorkbookBlob(report);
      triggerDownload(
        blob,
        `${report.schoolProfile.academicYear}_${safeSchool}_교육과정평가_통합데이터.xlsx`,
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

  const handleDownloadProjectJson = () => {
    setBusy('json');
    try {
      const jsonText = serializeReportProjectJson(report);
      const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8;' });
      triggerDownload(
        blob,
        `${report.schoolProfile.academicYear}_${safeSchool}.evalbridge.json`,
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
      {!compact && (
        <select
          aria-label="HWPX 문서 서식 선택"
          value={hwpxFormat}
          onChange={(e) => setHwpxFormat(e.target.value as HwpxReportFormat)}
          className="rounded-xl border border-slate-300 bg-slate-50 px-2.5 py-2 text-xs font-semibold text-slate-700"
        >
          <option value="MODERN">모던 보고서형 (맑은고딕·차트포함)</option>
          <option value="OFFICIAL">행정 공문서형 (함초롬바탕·결재란·쪽번호)</option>
        </select>
      )}

      <button
        type="button"
        onClick={() => void handleDownloadReportHwpx()}
        disabled={busy !== null}
        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#1B365D] text-white hover:bg-[#142947] disabled:opacity-60 shadow-xs transition-colors cursor-pointer"
      >
        <FileText className="w-3.5 h-3.5" />
        <span>
          {busy === 'report'
            ? '차트·HWPX 생성 중...'
            : compact
              ? '보고서 .hwpx'
              : '평가·개선 보고서 .hwpx'}
        </span>
      </button>

      <button
        type="button"
        onClick={() => void handleDownloadPptx()}
        disabled={busy !== null}
        title="교직원 대토론회 및 학교운영위원회 발표용 9슬라이드 PowerPoint 파일 생성"
        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-orange-600 text-white hover:bg-orange-700 disabled:opacity-60 shadow-xs transition-colors cursor-pointer"
      >
        <Presentation className="w-3.5 h-3.5" />
        <span>{busy === 'pptx' ? 'PPTX 생성 중...' : compact ? '발표 .pptx' : '발표자료 .pptx (9쪽)'}</span>
      </button>

      <button
        type="button"
        onClick={() => void handleDownloadWorkshopHwpx()}
        disabled={busy !== null}
        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white text-[#1B365D] border border-[#1B365D]/30 hover:bg-[#1B365D]/5 disabled:opacity-60 transition-colors cursor-pointer"
      >
        <MessageSquareText className="w-3.5 h-3.5" />
        <span>
          {busy === 'workshop' ? '생성 중...' : compact ? '발제지' : '대토론회 발제지 .hwpx'}
        </span>
      </button>

      {!compact && (
        <>
          <button
            type="button"
            onClick={() => void handleDownloadParentNoticeHwpx()}
            disabled={busy !== null}
            title="학부모·학생에게 평가 결과와 차년도 개선 약속(You Said, We Did)을 안내하는 가정통신문 .hwpx"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white text-teal-800 border border-teal-300 hover:bg-teal-50 disabled:opacity-60 transition-colors cursor-pointer"
          >
            <Mail className="w-3.5 h-3.5" />
            <span>{busy === 'notice' ? '생성 중...' : '학부모 환류 가정통신문 .hwpx'}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleDownloadDeptZip()}
            disabled={busy !== null || report.nextYearActionPlan.length === 0}
            title="담당 부서별로 자기 부서 과제만 발췌한 .hwpx 파일 묶음(.zip) 다운로드"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white text-indigo-700 border border-indigo-200 hover:bg-indigo-50 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <FolderArchive className="w-3.5 h-3.5" />
            <span>{busy === 'deptZip' ? '묶는 중...' : '부서별 과제 ZIP'}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleDownloadExcel()}
            disabled={busy !== null}
            title="3주체 통계·세부문항·주관식·개선과제·하위집단 교차분석이 담긴 통합 엑셀(.xlsx)"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white text-emerald-800 border border-emerald-300 hover:bg-emerald-50 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span>{busy === 'xlsx' ? '생성 중...' : '통합 엑셀 .xlsx'}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadCsv}
            disabled={busy !== null || report.openEndedClassifications.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white text-emerald-700 border border-emerald-200 hover:bg-emerald-50 disabled:opacity-50 transition-colors cursor-pointer"
          >
            {busy === 'csv' ? (
              <Download className="w-3.5 h-3.5 animate-bounce" />
            ) : (
              <FileSpreadsheet className="w-3.5 h-3.5" />
            )}
            <span>주관식 CSV</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadProjectJson}
            disabled={busy !== null}
            title="비식별 보고서 전체를 .evalbridge.json으로 백업해 기획위원과 공유"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer"
          >
            <FileJson2 className="w-3.5 h-3.5" />
            <span>프로젝트 JSON</span>
          </button>
        </>
      )}

      <button
        type="button"
        onClick={handlePrint}
        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 transition-colors cursor-pointer"
      >
        <Printer className="w-3.5 h-3.5" />
        <span>A4 인쇄</span>
      </button>
    </div>
  );
}
