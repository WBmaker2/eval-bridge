import { useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Cpu,
  KeyRound,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import {
  RESPONDENT_GROUP_LABELS,
  type AiProviderMode,
  type ApiKeyStorageMode,
  type LocalAiConfig,
  type PiiAuditSummary,
  type PipelineProgress,
} from '../../types/evalBridge';

interface PiiAuditGateSectionProps {
  staffRosterText: string;
  onChangeStaffRosterText: (text: string) => void;
  customBlocklistText: string;
  onChangeCustomBlocklistText: (text: string) => void;
  allowlistText: string;
  onChangeAllowlistText: (text: string) => void;
  piiAuditSummary: PiiAuditSummary;
  piiConfirmed: boolean;
  onChangePiiConfirmed: (v: boolean) => void;
  hasData: boolean;
  apiKey: string;
  storageMode: ApiKeyStorageMode;
  modelId: string;
  aiProvider: AiProviderMode;
  localAiConfig: LocalAiConfig;
  onOpenApiKeyDialog: () => void;
  progress: PipelineProgress;
  isRunning: boolean;
  onRunLiveAnalysis: (resetCheckpoint: boolean) => Promise<void>;
  onRunDemoPreview: () => Promise<void>;
  onCancelAnalysis: () => void;
}

const PII_PAGE_SIZE = 5;

export function PiiAuditGateSection({
  staffRosterText,
  onChangeStaffRosterText,
  customBlocklistText,
  onChangeCustomBlocklistText,
  allowlistText,
  onChangeAllowlistText,
  piiAuditSummary,
  piiConfirmed,
  onChangePiiConfirmed,
  hasData,
  apiKey,
  storageMode,
  modelId,
  aiProvider,
  localAiConfig,
  onOpenApiKeyDialog,
  progress,
  isRunning,
  onRunLiveAnalysis,
  onRunDemoPreview,
  onCancelAnalysis,
}: PiiAuditGateSectionProps) {
  const [piiPage, setPiiPage] = useState(0);
  const [piiFilterQuery, setPiiFilterQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState<'ALL' | 'SURVEY' | 'DEPARTMENT_DOC'>('ALL');

  const filteredPiiSamples = piiAuditSummary.samples.filter((s) => {
    if (sourceFilter !== 'ALL' && (s.sourceType ?? 'SURVEY') !== sourceFilter) return false;
    const q = piiFilterQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      s.before.toLowerCase().includes(q) ||
      s.after.toLowerCase().includes(q) ||
      s.id.toLowerCase().includes(q) ||
      (s.sourceLabel ?? '').toLowerCase().includes(q)
    );
  });

  const totalPiiPages = Math.max(1, Math.ceil(filteredPiiSamples.length / PII_PAGE_SIZE));
  const safePiiPage = Math.min(piiPage, totalPiiPages - 1);
  const pagedPiiSamples = filteredPiiSamples.slice(
    safePiiPage * PII_PAGE_SIZE,
    (safePiiPage + 1) * PII_PAGE_SIZE,
  );

  const isLocalOllama = aiProvider === 'LOCAL_OLLAMA';
  const canRunAi = isLocalOllama || Boolean(apiKey);

  return (
    <section className="rounded-2xl bg-white border border-slate-200/90 p-5 shadow-xs space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-emerald-600" />
          <h3 className="text-sm font-bold text-slate-900">
            4. 주관식·부서자료 통합 개인정보 자동 마스킹(Zero-PII) 전수 점검
          </h3>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
          전송 전 클라이언트 마스킹: 총 {piiAuditSummary.totalMaskedTokens}건 치환 (부서자료{' '}
          {piiAuditSummary.departmentMaskedTokens ?? 0}건 포함)
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="space-y-3">
          <div>
            <label htmlFor="staff-roster" className="block text-xs font-semibold text-slate-700 mb-1">
              교직원·실명 비식별 명단 (주관식·부서자료 동시 반영)
            </label>
            <textarea
              id="staff-roster"
              rows={2}
              value={staffRosterText}
              onChange={(e) => {
                onChangeStaffRosterText(e.target.value);
                onChangePiiConfirmed(false);
              }}
              placeholder="예: 김철수, 이영희, 박민수"
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#1B365D]/25"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2.5">
            <div>
              <label htmlFor="pii-blocklist" className="block text-[11px] font-semibold text-slate-600 mb-1">
                추가 금칙어 (학원명·별명·특정 장소 등)
              </label>
              <input
                id="pii-blocklist"
                type="text"
                value={customBlocklistText}
                onChange={(e) => {
                  onChangeCustomBlocklistText(e.target.value);
                  onChangePiiConfirmed(false);
                }}
                placeholder="쉼표 구분 예: 한빛학원, 별칭"
                className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#1B365D]/25"
              />
            </div>

            <div>
              <label htmlFor="pii-allowlist" className="block text-[11px] font-semibold text-slate-600 mb-1">
                오탐 예외어 (마스킹하지 않을 학교 사업명 등 · 자동 저장)
              </label>
              <input
                id="pii-allowlist"
                type="text"
                value={allowlistText}
                onChange={(e) => {
                  onChangeAllowlistText(e.target.value);
                  onChangePiiConfirmed(false);
                }}
                placeholder="쉼표 구분 예: 김구선생님기념관"
                className="w-full rounded-xl border border-slate-300 px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#1B365D]/25"
              />
            </div>
          </div>
        </div>

        <div className="lg:col-span-2 space-y-2.5">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
            <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-2.5">
              <div className="text-[11px] text-slate-500">검사 주관식·부서</div>
              <div className="text-base font-bold text-slate-900 tabular-nums">
                {piiAuditSummary.totalResponsesChecked}건 / {piiAuditSummary.departmentDocsChecked ?? 0}부서
              </div>
            </div>
            <div className="rounded-xl bg-amber-50/70 border border-amber-200/80 p-2.5">
              <div className="text-[11px] text-amber-800">실명·초성·금칙어</div>
              <div className="text-base font-bold text-amber-900 tabular-nums">
                {piiAuditSummary.byCategory.STAFF_NAME +
                  piiAuditSummary.byCategory.NAME_PATTERN +
                  piiAuditSummary.byCategory.CUSTOM_BLOCK}
                건
              </div>
            </div>
            <div className="rounded-xl bg-amber-50/70 border border-amber-200/80 p-2.5">
              <div className="text-[11px] text-amber-800">학급·약식반 치환</div>
              <div className="text-base font-bold text-amber-900 tabular-nums">
                {piiAuditSummary.byCategory.CLASS_INFO}건
              </div>
            </div>
            <div className="rounded-xl bg-amber-50/70 border border-amber-200/80 p-2.5">
              <div className="text-[11px] text-amber-800">연락처·이메일·SNS</div>
              <div className="text-base font-bold text-amber-900 tabular-nums">
                {piiAuditSummary.byCategory.PHONE +
                  piiAuditSummary.byCategory.EMAIL +
                  piiAuditSummary.byCategory.ID_NUMBER +
                  (piiAuditSummary.byCategory.SNS_HANDLE ?? 0)}
                건
              </div>
            </div>
          </div>

          {piiAuditSummary.samples.length > 0 ? (
            <div className="rounded-xl border border-slate-200 overflow-hidden">
              <div className="bg-slate-50 px-3 py-2 text-[11px] font-semibold text-slate-600 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span>
                    마스킹 전/후 전수 검토 ({filteredPiiSamples.length}건 중{' '}
                    {filteredPiiSamples.length > 0 ? safePiiPage * PII_PAGE_SIZE + 1 : 0}~
                    {Math.min((safePiiPage + 1) * PII_PAGE_SIZE, filteredPiiSamples.length)}건)
                  </span>
                  <select
                    aria-label="마스킹 출처 필터"
                    value={sourceFilter}
                    onChange={(e) => {
                      setSourceFilter(e.target.value as 'ALL' | 'SURVEY' | 'DEPARTMENT_DOC');
                      setPiiPage(0);
                    }}
                    className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-[10px]"
                  >
                    <option value="ALL">전체 출처</option>
                    <option value="SURVEY">설문 주관식</option>
                    <option value="DEPARTMENT_DOC">부서 반성자료</option>
                  </select>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="search"
                    value={piiFilterQuery}
                    onChange={(e) => {
                      setPiiFilterQuery(e.target.value);
                      setPiiPage(0);
                    }}
                    placeholder="마스킹 내역 검색..."
                    className="rounded-lg border border-slate-300 bg-white px-2 py-0.5 text-[11px] font-normal w-32"
                  />
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      aria-label="이전 마스킹 페이지"
                      disabled={safePiiPage <= 0}
                      onClick={() => setPiiPage((p) => Math.max(0, p - 1))}
                      className="p-1 rounded border border-slate-200 bg-white disabled:opacity-40 cursor-pointer"
                    >
                      <ChevronLeft className="w-3 h-3" />
                    </button>
                    <span className="tabular-nums text-[10px]">
                      {safePiiPage + 1}/{totalPiiPages}
                    </span>
                    <button
                      type="button"
                      aria-label="다음 마스킹 페이지"
                      disabled={safePiiPage >= totalPiiPages - 1}
                      onClick={() => setPiiPage((p) => Math.min(totalPiiPages - 1, p + 1))}
                      className="p-1 rounded border border-slate-200 bg-white disabled:opacity-40 cursor-pointer"
                    >
                      <ChevronRight className="w-3 h-3" />
                    </button>
                  </div>
                </div>
              </div>
              <div className="divide-y divide-slate-100 max-h-56 overflow-y-auto">
                {pagedPiiSamples.map((sample) => (
                  <div key={sample.id} className="p-2.5 text-xs space-y-1">
                    <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                          sample.sourceType === 'DEPARTMENT_DOC'
                            ? 'bg-indigo-50 text-indigo-700'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {sample.sourceType === 'DEPARTMENT_DOC' ? '부서자료' : '주관식'}
                      </span>
                      <span className="font-mono font-semibold">{sample.id}</span>
                      <span>
                        ({sample.sourceLabel ?? RESPONDENT_GROUP_LABELS[sample.group]})
                      </span>
                    </div>
                    <p className="text-slate-400 line-through">{sample.before}</p>
                    <p className="text-emerald-800 font-medium bg-emerald-50/60 px-2 py-1 rounded">
                      {sample.after}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3 text-xs text-slate-500">
              탐지된 개인정보 패턴이 없거나 아직 설문 파일이 업로드되지 않았습니다.
            </div>
          )}
        </div>
      </div>

      {/* Confirmation Checkbox & Run Buttons */}
      <div className="pt-4 border-t border-slate-200 space-y-4">
        <label className="flex items-start gap-2.5 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={piiConfirmed}
            onChange={(e) => onChangePiiConfirmed(e.target.checked)}
            disabled={!hasData}
            className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-[#1B365D]"
          />
          <span className="text-xs font-medium text-slate-700 leading-relaxed">
            <strong className="text-slate-900">[필수 확인]</strong> 위 설문 주관식 및 부서 반성자료의 개인정보 마스킹 전수 검토 내역을 확인했으며, 비식별 처리된 데이터만 AI 분석에 사용함에 동의합니다.
          </span>
        </label>

        {progress.stage !== 'IDLE' && (
          <div
            className={`rounded-xl p-4 border text-xs space-y-2 ${
              progress.stage === 'ERROR'
                ? 'bg-red-50 border-red-200 text-red-800'
                : progress.stage === 'COMPLETED'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-sky-50 border-sky-200 text-[#1B365D]'
            }`}
          >
            <div className="flex items-center justify-between gap-2 font-semibold">
              <span>{progress.message}</span>
              {isRunning && (
                <button
                  type="button"
                  onClick={onCancelAnalysis}
                  className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  즉시 중단
                </button>
              )}
            </div>
            {progress.stage === 'STAGE_1_CLUSTERING' && progress.totalResponses > 0 && (
              <div className="w-full h-2 rounded-full bg-white/80 overflow-hidden">
                <div
                  className="h-full bg-[#1B365D] transition-all duration-300"
                  style={{
                    width: `${Math.min(
                      100,
                      Math.round((progress.processedResponses / progress.totalResponses) * 100),
                    )}%`,
                  }}
                />
              </div>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            {isLocalOllama ? (
              <button
                type="button"
                onClick={onOpenApiKeyDialog}
                className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold hover:underline cursor-pointer"
              >
                <Cpu className="w-4 h-4" />
                로컬 Ollama 모드 활성 ({localAiConfig.model})
              </button>
            ) : apiKey ? (
              <button
                type="button"
                onClick={onOpenApiKeyDialog}
                className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold hover:underline cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4" />
                Gemini API 연결됨 ({modelId} · {storageMode === 'SESSION' ? '창 닫으면 삭제' : '로컬 저장'})
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenApiKeyDialog}
                className="inline-flex items-center gap-1.5 text-amber-700 font-semibold hover:underline cursor-pointer"
              >
                <ShieldAlert className="w-4 h-4" />
                AI 엔진 미설정 — API 키 / 로컬 Ollama 설정 또는 우측 로컬 데모 실행
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={!hasData || isRunning}
              onClick={() => void onRunDemoPreview()}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-slate-300 bg-white text-slate-800 text-sm font-semibold hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Sparkles className="w-4 h-4 text-amber-500" />
              <span>로컬 데모 분석으로 대시보드 열기</span>
            </button>

            {!canRunAi ? (
              <button
                type="button"
                onClick={onOpenApiKeyDialog}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1B365D] text-white text-sm font-bold hover:bg-[#142947] transition-colors cursor-pointer"
              >
                <KeyRound className="w-4 h-4" />
                <span>AI 엔진 설정 후 3단계 분석</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  disabled={!hasData || !piiConfirmed || isRunning}
                  onClick={() => void onRunLiveAnalysis(false)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#1B365D] text-white text-sm font-bold hover:bg-[#142947] disabled:opacity-50 shadow-sm transition-colors cursor-pointer"
                >
                  <Play className="w-4 h-4" />
                  <span>
                    {isRunning
                      ? '3단계 통합 분석 실행 중...'
                      : isLocalOllama
                        ? '로컬 Ollama 3단계 분석 실행'
                        : 'Gemini 3단계 통합 분석 실행'}
                  </span>
                </button>
                {progress.stage === 'ERROR' && (
                  <button
                    type="button"
                    disabled={!hasData || !piiConfirmed || isRunning}
                    onClick={() => void onRunLiveAnalysis(true)}
                    title="저장된 배치·Stage2 체크포인트를 초기화하고 처음부터 다시 실행"
                    className="inline-flex items-center gap-1.5 px-3 py-2.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>초기화 재실행</span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
