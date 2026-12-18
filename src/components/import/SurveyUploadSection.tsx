import { useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  Flame,
  Layers,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import {
  parseMultiPartyExcelWorkbook,
  parseSurveyExcelBytes,
  parseSurveyFile,
} from '../../services/parsers/surveyCsvMapper';
import {
  RESPONDENT_GROUP_LABELS,
  type ParsedSurveyDataset,
  type QuantSummary,
  type RespondentGroup,
  type SurveyColumnMapping,
} from '../../types/evalBridge';

interface SurveyUploadSectionProps {
  activeDomains: string[];
  datasets: Partial<Record<RespondentGroup, ParsedSurveyDataset | null>>;
  onUploadDataset: (group: RespondentGroup, ds: ParsedSurveyDataset | null) => void;
  onUpdateColumnMapping: (
    group: RespondentGroup,
    columnName: string,
    patch: Partial<Pick<SurveyColumnMapping, 'kind' | 'domain' | 'reverseScored' | 'scaleMax'>>,
  ) => void;
  quantSummary: QuantSummary;
  openEndedCount: number;
  onError: (msg: string | null) => void;
  onResetPiiConfirm: () => void;
}

const GROUP_STYLES: Record<
  RespondentGroup,
  { badge: string; border: string; accent: string; desc: string }
> = {
  STUDENT: {
    badge: 'bg-blue-50 text-blue-700 border-blue-200',
    border: 'hover:border-blue-400',
    accent: 'text-blue-700',
    desc: '구글폼·유레카 학생 설문 (.csv / .xlsx)',
  },
  PARENT: {
    badge: 'bg-teal-50 text-teal-700 border-teal-200',
    border: 'hover:border-teal-400',
    accent: 'text-teal-700',
    desc: '학부모 교육과정 만족도 (.csv / .xlsx)',
  },
  TEACHER: {
    badge: 'bg-amber-50 text-amber-800 border-amber-200',
    border: 'hover:border-amber-400',
    accent: 'text-amber-700',
    desc: '교직원 자체평가 설문 (.csv / .xlsx)',
  },
};

export function SurveyUploadSection({
  activeDomains,
  datasets,
  onUploadDataset,
  onUpdateColumnMapping,
  quantSummary,
  openEndedCount,
  onError,
  onResetPiiConfirm,
}: SurveyUploadSectionProps) {
  const [showColumnMapper, setShowColumnMapper] = useState(false);
  const [dragTarget, setDragTarget] = useState<RespondentGroup | 'UNIFIED' | null>(null);
  const excelBuffersRef = useRef<Partial<Record<RespondentGroup, ArrayBuffer>>>({});

  const hasData = quantSummary.totalRespondents > 0;
  const burnoutDomains = quantSummary.teacherBurnoutDomains ?? [];

  const handleSurveyFile = async (group: RespondentGroup, file: File | undefined) => {
    if (!file) return;
    onError(null);
    try {
      const lower = file.name.toLowerCase();
      if (lower.endsWith('.xlsx') || lower.endsWith('.xls')) {
        excelBuffersRef.current[group] = await file.arrayBuffer();
      } else {
        delete excelBuffersRef.current[group];
      }
      const parsed = await parseSurveyFile(file, group, activeDomains);
      if (parsed.rowCount === 0) {
        throw new Error(`${file.name}에서 유효한 설문 응답 행을 찾지 못했습니다.`);
      }
      onUploadDataset(group, parsed);
      onResetPiiConfirm();
    } catch (err) {
      onError(err instanceof Error ? err.message : '설문 파일을 읽는 중 오류가 발생했습니다.');
    }
  };

  const handleChangeSheet = async (group: RespondentGroup, nextSheet: string) => {
    const ds = datasets[group];
    const buf = excelBuffersRef.current[group];
    if (!ds || !buf) return;
    onError(null);
    try {
      const parsed = await parseSurveyExcelBytes(buf, group, ds.fileName, activeDomains, nextSheet);
      onUploadDataset(group, parsed);
      onResetPiiConfirm();
    } catch (err) {
      onError(err instanceof Error ? err.message : '시트 전환 중 오류가 발생했습니다.');
    }
  };

  const handleUnifiedWorkbook = async (file: File | undefined) => {
    if (!file) return;
    onError(null);
    try {
      const buf = await file.arrayBuffer();
      const map = await parseMultiPartyExcelWorkbook(buf, file.name, activeDomains);
      const loadedGroups = (Object.keys(map) as RespondentGroup[]).filter((g) => Boolean(map[g]));
      if (loadedGroups.length === 0) {
        throw new Error(
          '통합 엑셀 시트 이름에 "학생", "학부모", "교직원(교원/교사)" 키워드가 포함되어야 자동 배정할 수 있습니다.',
        );
      }
      for (const g of loadedGroups) {
        excelBuffersRef.current[g] = buf;
        onUploadDataset(g, map[g]!);
      }
      onResetPiiConfirm();
    } catch (err) {
      onError(err instanceof Error ? err.message : '통합 엑셀을 읽지 못했습니다.');
    }
  };

  return (
    <section className="rounded-2xl bg-white border border-slate-200/90 p-5 shadow-xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Users className="w-4 h-4 text-[#1B365D]" />
          <h3 className="text-sm font-bold text-slate-900">
            2. 3주체 교육과정 평가 설문 업로드 (<code>.csv</code> · 다중 시트 <code>.xlsx</code> 지원)
          </h3>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <label
            onDragOver={(e) => {
              e.preventDefault();
              setDragTarget('UNIFIED');
            }}
            onDragLeave={() => setDragTarget((cur) => (cur === 'UNIFIED' ? null : cur))}
            onDrop={(e) => {
              e.preventDefault();
              setDragTarget(null);
              void handleUnifiedWorkbook(e.dataTransfer.files?.[0]);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
              dragTarget === 'UNIFIED'
                ? 'border-[#1B365D] bg-sky-50 text-[#1B365D]'
                : 'border-indigo-200 bg-indigo-50/70 text-indigo-800 hover:bg-indigo-100/70'
            }`}
            title="시트 이름에 학생·학부모·교직원이 포함된 통합 엑셀 파일을 한 번에 업로드합니다"
          >
            <Layers className="w-3.5 h-3.5" />
            <span>3주체 통합 엑셀(.xlsx) 일괄 배정</span>
            <input
              type="file"
              accept=".xlsx,.xls"
              className="sr-only"
              onChange={(e) => {
                void handleUnifiedWorkbook(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
          </label>
          {hasData && (
            <button
              type="button"
              onClick={() => setShowColumnMapper((v) => !v)}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#1B365D] hover:underline cursor-pointer"
            >
              <span>문항·영역·교차기준 매핑 ({showColumnMapper ? '접기' : '펼치기'})</span>
              {showColumnMapper ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {(['STUDENT', 'PARENT', 'TEACHER'] as RespondentGroup[]).map((group) => {
          const ds = datasets[group];
          const style = GROUP_STYLES[group];
          const likertCount = ds?.columns.filter((c) => c.kind === 'LIKERT').length ?? 0;
          const openCols = ds?.columns.filter((c) => c.kind === 'OPEN_ENDED').length ?? 0;
          const segCols = ds?.columns.filter((c) => c.kind === 'SEGMENT').length ?? 0;
          const isDragging = dragTarget === group;

          return (
            <div
              key={group}
              onDragOver={(e) => {
                e.preventDefault();
                setDragTarget(group);
              }}
              onDragLeave={() => setDragTarget((cur) => (cur === group ? null : cur))}
              onDrop={(e) => {
                e.preventDefault();
                setDragTarget(null);
                void handleSurveyFile(group, e.dataTransfer.files?.[0]);
              }}
              className={`rounded-xl border-2 border-dashed p-4 transition-all ${
                isDragging
                  ? 'border-[#1B365D] bg-sky-50/70 scale-[1.01]'
                  : ds
                    ? 'border-slate-300 bg-slate-50/60'
                    : `border-slate-200 bg-white ${style.border}`
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold border ${style.badge}`}>
                  {RESPONDENT_GROUP_LABELS[group]} 설문
                </span>
                {ds && (
                  <button
                    type="button"
                    onClick={() => onUploadDataset(group, null)}
                    aria-label={`${RESPONDENT_GROUP_LABELS[group]} 파일 삭제`}
                    className="text-slate-400 hover:text-red-600 p-1 rounded cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {ds ? (
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-800 truncate">
                    <FileSpreadsheet className={`w-4 h-4 shrink-0 ${style.accent}`} />
                    <span className="truncate" title={ds.fileName}>
                      {ds.fileName}
                    </span>
                  </div>
                  {ds.availableSheets && ds.availableSheets.length > 1 && excelBuffersRef.current[group] && (
                    <div className="flex items-center gap-1.5 text-[11px]">
                      <span className="text-slate-500 shrink-0">시트:</span>
                      <select
                        aria-label={`${RESPONDENT_GROUP_LABELS[group]} 엑셀 시트 선택`}
                        value={ds.sheetName ?? ds.availableSheets[0]}
                        onChange={(e) => void handleChangeSheet(group, e.target.value)}
                        className="flex-1 rounded-md border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-slate-700"
                      >
                        {ds.availableSheets.map((sh) => (
                          <option key={sh} value={sh}>
                            {sh}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}
                  <div className="flex flex-wrap gap-1.5 text-[11px] tabular-nums">
                    <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 font-semibold text-slate-700">
                      응답 {ds.rowCount}명
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-600">
                      객관식 {likertCount}
                    </span>
                    <span className="px-2 py-0.5 rounded-md bg-white border border-slate-200 text-slate-600">
                      주관식 {openCols}
                    </span>
                    {segCols > 0 && (
                      <span className="px-2 py-0.5 rounded-md bg-indigo-50 border border-indigo-200 text-indigo-700 font-medium">
                        교차기준 {segCols}
                      </span>
                    )}
                    <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-700 font-medium">
                      {ds.encoding}
                    </span>
                  </div>
                </div>
              ) : (
                <label className="flex flex-col items-center justify-center py-5 text-center cursor-pointer">
                  <Upload className="w-5 h-5 text-slate-400 mb-1.5" />
                  <span className="text-xs font-semibold text-slate-700">
                    CSV · 엑셀 파일 선택 또는 끌어다 놓기
                  </span>
                  <span className="text-[11px] text-slate-400 mt-0.5">{style.desc}</span>
                  <input
                    type="file"
                    accept=".csv,.xlsx,.xls,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                    className="sr-only"
                    onChange={(e) => {
                      void handleSurveyFile(group, e.target.files?.[0]);
                      e.target.value = '';
                    }}
                  />
                </label>
              )}
            </div>
          );
        })}
      </div>

      {/* Instant Local Quant Preview Strip */}
      {hasData && (
        <div className="rounded-xl bg-[#F6F5F0] border border-slate-200/80 p-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="font-bold text-slate-800">로컬 결정론적 통계 즉시 검산:</span>
            <span className="tabular-nums text-slate-700">
              총 <strong>{quantSummary.totalRespondents}명</strong> 참여
            </span>
            <span className="tabular-nums text-slate-700">
              영역 <strong>{quantSummary.domainScores.length}개</strong>
            </span>
            <span className="tabular-nums text-slate-700">
              공통문항 매칭 <strong>{quantSummary.alignedQuestions?.length ?? 0}쌍</strong>
            </span>
            <span className="tabular-nums text-slate-700">
              주관식 <strong>{openEndedCount}건</strong>
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {quantSummary.blindSpotDomains.length > 0 ? (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-red-50 border border-red-200 text-xs font-bold text-red-700">
                <AlertTriangle className="w-3.5 h-3.5" />
                인식 괴리(+0.5↑) {quantSummary.blindSpotDomains.length}개:{' '}
                {quantSummary.blindSpotDomains.map((d) => `${d.domain}(+${d.gapMax})`).join(', ')}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                <CheckCircle2 className="w-3.5 h-3.5" />
                수요자 인식 괴리 없음
              </span>
            )}
            {burnoutDomains.length > 0 && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-violet-50 border border-violet-200 text-xs font-bold text-violet-700">
                <Flame className="w-3.5 h-3.5" />
                교직원 소진(-0.5↓): {burnoutDomains.map((d) => `${d.domain}(${d.gapMin})`).join(', ')}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Expandable Column Mapper */}
      {showColumnMapper && hasData && (
        <div className="rounded-xl border border-slate-200 overflow-hidden">
          <div className="bg-slate-50 px-4 py-2.5 text-xs font-semibold text-slate-700 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <span>전체 설문 열 매핑 (객관식 · 주관식 · 교차분석 기준 · 4점 환산 · 역채점)</span>
            <span className="text-[11px] font-normal text-slate-500">
              학년/구분 열을 '교차분석 기준'으로 지정하면 집단별 편차를 자동 비교합니다.
            </span>
          </div>
          <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
            {(['STUDENT', 'PARENT', 'TEACHER'] as RespondentGroup[]).map((group) => {
              const ds = datasets[group];
              if (!ds) return null;
              return ds.columns.map((col) => (
                <div
                  key={`${group}-${col.columnName}`}
                  className="flex flex-col lg:flex-row lg:items-center justify-between gap-2 px-4 py-2 text-xs hover:bg-slate-50/70"
                >
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span
                      className={`shrink-0 px-2 py-0.5 rounded text-[10px] font-bold border ${GROUP_STYLES[group].badge}`}
                    >
                      {RESPONDENT_GROUP_LABELS[group]}
                    </span>
                    <span className="text-slate-800 truncate" title={col.columnName}>
                      {col.columnName}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <select
                      aria-label={`${col.columnName} 열 유형`}
                      value={col.kind}
                      onChange={(e) =>
                        onUpdateColumnMapping(group, col.columnName, {
                          kind: e.target.value as SurveyColumnMapping['kind'],
                        })
                      }
                      className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700"
                    >
                      <option value="LIKERT">객관식 척도</option>
                      <option value="OPEN_ENDED">주관식 서술</option>
                      <option value="SEGMENT">교차분석 기준</option>
                      <option value="METADATA">메타데이터</option>
                      <option value="EXCLUDED">분석 제외</option>
                    </select>

                    {col.kind === 'LIKERT' && (
                      <>
                        <select
                          aria-label={`${col.columnName} 평가 영역`}
                          value={col.domain}
                          onChange={(e) =>
                            onUpdateColumnMapping(group, col.columnName, {
                              domain: e.target.value,
                            })
                          }
                          className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700"
                        >
                          {activeDomains.map((d) => (
                            <option key={d} value={d}>
                              {d}
                            </option>
                          ))}
                        </select>

                        <select
                          aria-label={`${col.columnName} 척도`}
                          value={col.scaleMax ?? 5}
                          onChange={(e) =>
                            onUpdateColumnMapping(group, col.columnName, {
                              scaleMax: Number(e.target.value) as 4 | 5,
                            })
                          }
                          className="rounded-lg border border-slate-300 bg-white px-1.5 py-1 text-[11px] text-slate-600"
                        >
                          <option value={5}>5점</option>
                          <option value={4}>4점→5점</option>
                        </select>

                        <label className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-slate-200 bg-white text-[11px] text-slate-700 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(col.reverseScored)}
                            onChange={(e) =>
                              onUpdateColumnMapping(group, col.columnName, {
                                reverseScored: e.target.checked,
                              })
                            }
                            className="accent-[#1B365D]"
                          />
                          <span>역채점</span>
                        </label>
                      </>
                    )}
                  </div>
                </div>
              ));
            })}
          </div>
        </div>
      )}
    </section>
  );
}
