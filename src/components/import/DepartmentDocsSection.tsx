import { useState } from 'react';
import { FileArchive, Loader2, ScanText, Trash2, Upload } from 'lucide-react';
import { extractHwpxToMarkdown } from '../../services/parsers/hwpxTextExtractor';
import {
  extractPdfTextClientSide,
  extractPdfTextWithLocalOcr,
} from '../../services/parsers/pdfTextExtractor';
import { redactPiiText, type RedactOptions } from '../../services/parsers/piiRedactor';
import type { DepartmentReflectionDoc } from '../../types/evalBridge';

interface DepartmentDocsSectionProps {
  departmentDocs: DepartmentReflectionDoc[];
  redactOptions: RedactOptions;
  onAddDepartmentDoc: (doc: DepartmentReflectionDoc) => void;
  onUpdateDepartmentDoc: (id: string, patch: Partial<DepartmentReflectionDoc>) => void;
  onRemoveDepartmentDoc: (id: string) => void;
  onTogglePdfMultimodal: (id: string, allow: boolean) => void;
  onError: (msg: string | null) => void;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

export function DepartmentDocsSection({
  departmentDocs,
  redactOptions,
  onAddDepartmentDoc,
  onUpdateDepartmentDoc,
  onRemoveDepartmentDoc,
  onTogglePdfMultimodal,
  onError,
}: DepartmentDocsSectionProps) {
  const [expandedDocId, setExpandedDocId] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const [ocrState, setOcrState] = useState<Record<string, { status: string; progress: number }>>({});

  const handleDeptFiles = async (files: FileList | File[] | null) => {
    if (!files || files.length === 0) return;
    onError(null);

    for (const file of Array.from(files)) {
      const lower = file.name.toLowerCase();
      const deptName =
        file.name.replace(/\.(hwpx|pdf|txt|md)$/i, '').split(/[_-\s]/)[0] || '부서 반성자료';

      try {
        if (lower.endsWith('.hwpx')) {
          const buffer = await file.arrayBuffer();
          const extracted = await extractHwpxToMarkdown(buffer);
          const pii = redactPiiText(extracted.markdown, redactOptions);
          onAddDepartmentDoc({
            id: `dept-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            fileName: file.name,
            departmentName: deptName,
            fileType: 'hwpx',
            rawText: extracted.markdown,
            redactedText: pii.redactedText,
            maskedCount: pii.maskedCount,
            tableCount: extracted.tableCount,
            paragraphCount: extracted.paragraphCount,
          });
        } else if (lower.endsWith('.pdf')) {
          const buffer = await file.arrayBuffer();
          const pdfRes = await extractPdfTextClientSide(buffer);

          if (!pdfRes.isLikelyScanned && pdfRes.text.length > 0) {
            const pii = redactPiiText(pdfRes.text, redactOptions);
            onAddDepartmentDoc({
              id: `dept-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              fileName: file.name,
              departmentName: deptName,
              fileType: 'pdf',
              rawText: pdfRes.text,
              redactedText: pii.redactedText,
              maskedCount: pii.maskedCount,
              tableCount: 0,
              paragraphCount: pdfRes.paragraphCount,
              pageCount: pdfRes.pageCount,
              pdfMode: 'TEXT_EXTRACTED',
              allowMultimodalUpload: false,
            });
          } else {
            // Scanned PDF: retain ArrayBuffer for client-side local OCR AND base64 for optional multimodal consent!
            const pdfBase64 = arrayBufferToBase64(buffer);
            onAddDepartmentDoc({
              id: `dept-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
              fileName: file.name,
              departmentName: deptName,
              fileType: 'pdf',
              rawText: `[스캔 이미지 PDF (${pdfRes.pageCount}쪽) — 아래에서 '브라우저 로컬 OCR(Zero-PII)'을 실행하거나, 실명이 없는 경우 멀티모달 전송에 동의해 주세요.]`,
              redactedText: `[스캔 PDF 대기 중: ${file.name}]`,
              maskedCount: 0,
              tableCount: 0,
              paragraphCount: pdfRes.pageCount,
              pageCount: pdfRes.pageCount,
              pdfBase64,
              pdfBuffer: buffer,
              pdfMode: 'SCANNED_MULTIMODAL',
              allowMultimodalUpload: false,
            });
          }
        } else if (lower.endsWith('.txt') || lower.endsWith('.md')) {
          const rawText = await file.text();
          const pii = redactPiiText(rawText, redactOptions);
          onAddDepartmentDoc({
            id: `dept-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            fileName: file.name,
            departmentName: deptName,
            fileType: lower.endsWith('.md') ? 'md' : 'txt',
            rawText,
            redactedText: pii.redactedText,
            maskedCount: pii.maskedCount,
            tableCount: 0,
            paragraphCount: rawText.split(/\n{2,}/).filter(Boolean).length,
          });
        } else {
          onError(`지원하지 않는 파일 형식입니다: ${file.name} (.hwpx, .pdf, .txt, .md 지원)`);
        }
      } catch (err) {
        onError(err instanceof Error ? `${file.name}: ${err.message}` : `${file.name} 파싱 실패`);
      }
    }
  };

  const handleRunLocalOcr = async (doc: DepartmentReflectionDoc) => {
    if (!doc.pdfBuffer) {
      onError('로컬 OCR을 실행하려면 PDF 파일을 다시 업로드해 주세요.');
      return;
    }
    onError(null);
    setOcrState((prev) => ({
      ...prev,
      [doc.id]: { status: '로컬 OCR 준비 중...', progress: 3 },
    }));
    try {
      const res = await extractPdfTextWithLocalOcr(doc.pdfBuffer, (p) => {
        setOcrState((prev) => ({
          ...prev,
          [doc.id]: { status: p.status, progress: p.progress },
        }));
      });
      if (!res.text) {
        throw new Error('로컬 OCR에서 인식된 텍스트가 없습니다. 멀티모달 전송 옵션을 이용해 주세요.');
      }
      const pii = redactPiiText(res.text, redactOptions);
      onUpdateDepartmentDoc(doc.id, {
        rawText: res.text,
        redactedText: pii.redactedText,
        maskedCount: pii.maskedCount,
        paragraphCount: res.paragraphCount,
        pdfMode: 'LOCAL_OCR_EXTRACTED',
        allowMultimodalUpload: false,
      });
      setExpandedDocId(doc.id);
    } catch (err) {
      onError(err instanceof Error ? `${doc.fileName} OCR 실패: ${err.message}` : '로컬 OCR 실패');
    } finally {
      setOcrState((prev) => {
        const next = { ...prev };
        delete next[doc.id];
        return next;
      });
    }
  };

  return (
    <section
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        void handleDeptFiles(e.dataTransfer.files);
      }}
      className={`rounded-2xl bg-white border p-5 shadow-xs space-y-4 transition-colors ${
        dragging ? 'border-[#1B365D] bg-sky-50/40' : 'border-slate-200/90'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FileArchive className="w-4 h-4 text-[#1B365D]" />
          <h3 className="text-sm font-bold text-slate-900">
            3. 부서별 연간 반성자료 업로드 (<code>.hwpx</code> · <code>.pdf</code> 로컬 OCR/멀티모달 · <code>.txt</code> · <code>.md</code>)
          </h3>
        </div>
        <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200/80 text-xs font-semibold text-slate-800 cursor-pointer transition-colors">
          <Upload className="w-3.5 h-3.5" />
          <span>부서 반성파일 추가</span>
          <input
            type="file"
            multiple
            accept=".hwpx,.pdf,.txt,.md"
            className="sr-only"
            onChange={(e) => {
              void handleDeptFiles(e.target.files);
              e.target.value = '';
            }}
          />
        </label>
      </div>

      {departmentDocs.length === 0 ? (
        <p className="text-xs text-slate-500 bg-slate-50 rounded-xl p-4 border border-dashed border-slate-200">
          교무기획부·연구부·생활안전부·행정실 등의 연간 반성자료 <code>.hwpx</code> 또는 <code>.pdf</code> 파일을 끌어다 놓거나 추가하세요. 일반 PDF는 즉시 로컬 텍스트 추출되며, <strong>스캔 이미지 PDF는 브라우저 로컬 OCR(100% Zero-PII)과 멀티모달 동의 전송 중 원하는 방식을 선택</strong>할 수 있습니다.
        </p>
      ) : (
        <div className="space-y-2">
          {departmentDocs.map((doc) => {
            const expanded = expandedDocId === doc.id;
            const isScannedPdf = doc.fileType === 'pdf' && doc.pdfMode === 'SCANNED_MULTIMODAL';
            const ocrRunning = ocrState[doc.id];

            return (
              <div
                key={doc.id}
                className={`rounded-xl border overflow-hidden ${
                  isScannedPdf ? 'border-amber-300 bg-amber-50/40' : 'border-slate-200 bg-slate-50/50'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                  <button
                    type="button"
                    onClick={() => setExpandedDocId(expanded ? null : doc.id)}
                    className="flex flex-wrap items-center gap-2 min-w-0 text-left cursor-pointer"
                  >
                    <span className="px-2 py-0.5 rounded bg-[#1B365D]/10 text-[#1B365D] text-[11px] font-bold uppercase shrink-0">
                      .{doc.fileType}
                    </span>
                    <span className="text-xs font-bold text-slate-800 shrink-0">{doc.departmentName}</span>
                    <span className="text-xs text-slate-500 truncate">{doc.fileName}</span>
                    {doc.fileType === 'pdf' && doc.pdfMode === 'TEXT_EXTRACTED' && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                        PDF 로컬 텍스트 추출·Zero-PII ({doc.pageCount}쪽)
                      </span>
                    )}
                    {doc.fileType === 'pdf' && doc.pdfMode === 'LOCAL_OCR_EXTRACTED' && (
                      <span className="px-2 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-700 text-[10px] font-bold">
                        브라우저 로컬 OCR 완료·Zero-PII ({doc.pageCount}쪽)
                      </span>
                    )}
                    {isScannedPdf && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-100 border border-amber-300 text-amber-900 text-[10px] font-bold">
                        스캔 PDF (로컬 OCR 또는 멀티모달 선택)
                      </span>
                    )}
                    <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                      문단 {doc.paragraphCount} · 표 {doc.tableCount} · 마스킹 {doc.maskedCount}건
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemoveDepartmentDoc(doc.id)}
                    aria-label={`${doc.fileName} 삭제`}
                    className="text-slate-400 hover:text-red-600 p-1 rounded cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {isScannedPdf && (
                  <div className="px-4 py-3 border-t border-amber-200 bg-amber-50/70 space-y-2.5">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        disabled={Boolean(ocrRunning)}
                        onClick={() => void handleRunLocalOcr(doc)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#1B365D] text-white text-xs font-bold hover:bg-[#142947] disabled:opacity-60 cursor-pointer"
                      >
                        {ocrRunning ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <ScanText className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {ocrRunning
                            ? `${ocrRunning.status} (${ocrRunning.progress}%)`
                            : '방법 1: 브라우저 로컬 OCR 추출 (100% Zero-PII 권장)'}
                        </span>
                      </button>
                      {ocrRunning && (
                        <div className="w-40 h-2 rounded-full bg-white overflow-hidden border border-amber-200">
                          <div
                            className="h-full bg-[#1B365D] transition-all"
                            style={{ width: `${ocrRunning.progress}%` }}
                          />
                        </div>
                      )}
                    </div>

                    <label className="inline-flex items-start gap-2 text-xs text-amber-900 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(doc.allowMultimodalUpload)}
                        onChange={(e) => onTogglePdfMultimodal(doc.id, e.target.checked)}
                        className="mt-0.5 accent-amber-700"
                      />
                      <span>
                        <strong>방법 2 (멀티모달 직접 전송):</strong> 이 스캔 PDF에 개인 실명·연락처가 없음을 확인했으며, 표/도표 인식을 위해 Gemini 멀티모달 입력으로 전송하는 데 동의합니다.
                      </span>
                    </label>
                  </div>
                )}

                {expanded && (
                  <pre className="px-4 py-3 text-xs text-slate-700 bg-white border-t border-slate-200 whitespace-pre-wrap font-sans leading-relaxed max-h-48 overflow-y-auto">
                    {doc.redactedText}
                  </pre>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
