import { useEffect, useId, useRef, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  ExternalLink,
  HardDrive,
  KeyRound,
  Loader2,
  ShieldCheck,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  GEMINI_MODEL,
  GEMINI_MODEL_OPTIONS,
  testGeminiApiKey,
  testLocalOllamaConnection,
} from '../services/gemini/geminiClient';
import type {
  AiProviderMode,
  ApiKeyStorageMode,
  LocalAiConfig,
} from '../types/evalBridge';

interface ApiKeyDialogProps {
  open: boolean;
  apiKey: string;
  storageMode: ApiKeyStorageMode;
  modelId: string;
  deepAnalysis: boolean;
  aiProvider: AiProviderMode;
  localAiConfig: LocalAiConfig;
  onSave: (params: {
    apiKey: string;
    storageMode: ApiKeyStorageMode;
    modelId: string;
    deepAnalysis: boolean;
    aiProvider: AiProviderMode;
    localAiConfig: LocalAiConfig;
  }) => void;
  onClose: () => void;
}

export function ApiKeyDialog({
  open,
  apiKey,
  storageMode,
  modelId,
  deepAnalysis,
  aiProvider,
  localAiConfig,
  onSave,
  onClose,
}: ApiKeyDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [draftProvider, setDraftProvider] = useState<AiProviderMode>(aiProvider);
  const [draftKey, setDraftKey] = useState(apiKey);
  const [draftStorageMode, setDraftStorageMode] = useState<ApiKeyStorageMode>(storageMode);
  const [draftModel, setDraftModel] = useState(modelId || GEMINI_MODEL);
  const [draftDeep, setDraftDeep] = useState(deepAnalysis);
  const [draftLocalEndpoint, setDraftLocalEndpoint] = useState(localAiConfig.endpoint);
  const [draftLocalModel, setDraftLocalModel] = useState(localAiConfig.model);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    setDraftProvider(aiProvider);
    setDraftKey(apiKey);
    setDraftStorageMode(storageMode);
    setDraftModel(modelId || GEMINI_MODEL);
    setDraftDeep(deepAnalysis);
    setDraftLocalEndpoint(localAiConfig.endpoint);
    setDraftLocalModel(localAiConfig.model);
    setTestResult(null);
  }, [aiProvider, apiKey, storageMode, modelId, deepAnalysis, localAiConfig, open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if ('closedBy' in HTMLDialogElement.prototype) return;

    const outside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    const onDown = (e: PointerEvent) => {
      pressedOutside = outside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && outside(e)) {
        dialog.close();
      }
    };
    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, []);

  const handleTestConnection = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      if (draftProvider === 'LOCAL_OLLAMA') {
        const res = await testLocalOllamaConnection({
          endpoint: draftLocalEndpoint,
          model: draftLocalModel,
        });
        setTestResult({ ok: res.ok, message: res.message });
      } else {
        if (!draftKey.trim()) return;
        const res = await testGeminiApiKey(draftKey, draftModel);
        setTestResult({ ok: res.ok, message: res.message });
      }
    } finally {
      setTesting(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      apiKey: draftKey.trim(),
      storageMode: draftStorageMode,
      modelId: draftModel,
      deepAnalysis: draftDeep,
      aiProvider: draftProvider,
      localAiConfig: {
        endpoint: draftLocalEndpoint.trim() || 'http://localhost:11434',
        model: draftLocalModel.trim() || 'gemma3:4b',
      },
    });
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={() => {
        if (dialogRef.current) dialogRef.current.returnValue = '';
        onClose();
      }}
      {...({ closedby: 'any' } as Record<string, string>)}
    >
      <div className="rounded-2xl bg-white shadow-2xl border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 bg-[#1B365D] text-white">
          <div className="flex items-center gap-2.5">
            <KeyRound className="w-5 h-5 text-sky-200" />
            <h1 id={titleId} className="text-base font-bold tracking-tight">
              AI 분석 엔진 및 API 키 설정 (BYOK / 로컬 AI)
            </h1>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="설정 창 닫기"
            className="p-1.5 rounded-lg text-sky-100 hover:bg-white/15 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {/* Provider Switcher */}
          <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-slate-100 text-xs font-bold">
            <button
              type="button"
              onClick={() => {
                setDraftProvider('GEMINI');
                setTestResult(null);
              }}
              className={`flex items-center justify-center gap-1.5 py-2 rounded-lg transition-colors cursor-pointer ${
                draftProvider === 'GEMINI'
                  ? 'bg-white text-[#1B365D] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <KeyRound className="w-3.5 h-3.5" />
              <span>Gemini API (권장·무료키)</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setDraftProvider('LOCAL_OLLAMA');
                setTestResult(null);
              }}
              className={`flex items-center justify-center gap-1.5 py-2 rounded-lg transition-colors cursor-pointer ${
                draftProvider === 'LOCAL_OLLAMA'
                  ? 'bg-white text-[#1B365D] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Cpu className="w-3.5 h-3.5" />
              <span>로컬 AI (Ollama 오프라인)</span>
            </button>
          </div>

          {draftProvider === 'GEMINI' ? (
            <>
              <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 text-xs text-slate-600 space-y-1">
                <div className="flex items-center gap-1.5 font-semibold text-slate-800">
                  <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span>Zero-PII & 클라이언트 직접 호출 원칙</span>
                </div>
                <p className="leading-relaxed">
                  API 키는 외부 중계 서버 없이 브라우저에서 Google API로만 직접 호출됩니다. 개인 PC는 영구 저장, 교무실 공용 PC는 세션 자동 삭제를 선택하세요.
                </p>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="gemini-api-key-input" className="text-sm font-semibold text-slate-800">
                    Google AI Studio API Key
                  </label>
                  <a
                    href="https://aistudio.google.com/apikey"
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#1B365D] hover:underline"
                  >
                    무료 키 발급받기
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
                <div className="flex gap-2">
                  <input
                    id="gemini-api-key-input"
                    type="password"
                    value={draftKey}
                    onChange={(e) => {
                      setDraftKey(e.target.value);
                      setTestResult(null);
                    }}
                    placeholder="AIzaSy..."
                    autoFocus
                    className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#1B365D]/30 focus:border-[#1B365D]"
                  />
                  <button
                    type="button"
                    disabled={!draftKey.trim() || testing}
                    onClick={() => void handleTestConnection()}
                    className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-700 disabled:opacity-50 cursor-pointer"
                  >
                    {testing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                    <span>연결 테스트</span>
                  </button>
                </div>
              </div>

              {/* Storage Policy Selector: Default localStorage + Public PC sessionStorage option */}
              <div className="space-y-1.5">
                <span className="block text-xs font-semibold text-slate-700">API 키 브라우저 저장 방식</span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <label
                    className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                      draftStorageMode === 'LOCAL'
                        ? 'border-[#1B365D] bg-[#1B365D]/[0.04]'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="radio"
                      name="api-storage-mode"
                      checked={draftStorageMode === 'LOCAL'}
                      onChange={() => setDraftStorageMode('LOCAL')}
                      className="mt-0.5 accent-[#1B365D]"
                    />
                    <div>
                      <div className="font-bold text-slate-800 flex items-center gap-1">
                        <HardDrive className="w-3 h-3 text-[#1B365D]" />
                        로컬 영구 저장 (기본값)
                      </div>
                      <p className="text-[11px] text-slate-500">개인 PC용 · localStorage 보관</p>
                    </div>
                  </label>
                  <label
                    className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                      draftStorageMode === 'SESSION'
                        ? 'border-amber-600 bg-amber-50/70'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="radio"
                      name="api-storage-mode"
                      checked={draftStorageMode === 'SESSION'}
                      onChange={() => setDraftStorageMode('SESSION')}
                      className="mt-0.5 accent-amber-600"
                    />
                    <div>
                      <div className="font-bold text-amber-900">공용 PC 자동 삭제</div>
                      <p className="text-[11px] text-amber-800/80">탭·브라우저 닫으면 즉시 삭제</p>
                    </div>
                  </label>
                </div>
              </div>

              <div>
                <label htmlFor="gemini-model-select" className="block text-sm font-semibold text-slate-800 mb-1.5">
                  분석 모델 선택
                </label>
                <select
                  id="gemini-model-select"
                  value={draftModel}
                  onChange={(e) => {
                    setDraftModel(e.target.value);
                    setTestResult(null);
                  }}
                  className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#1B365D]/30"
                >
                  {GEMINI_MODEL_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-[11px] text-slate-500">
                  {GEMINI_MODEL_OPTIONS.find((o) => o.id === draftModel)?.description}
                </p>
              </div>

              <label className="flex items-start gap-3 p-3 rounded-xl border border-slate-200 hover:bg-slate-50/70 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draftDeep}
                  onChange={(e) => setDraftDeep(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-slate-300 accent-[#1B365D]"
                />
                <div className="text-xs space-y-0.5">
                  <div className="font-semibold text-slate-800">
                    Stage 2 심층 삼각검증 추론 활성화 (<code className="font-mono">thinking_level: high</code>)
                  </div>
                  <p className="text-slate-500">
                    기본값(<code className="font-mono">medium</code>)보다 더 정밀하게 Python 코드 검산 및 부서 반성 연계를 수행합니다.
                  </p>
                </div>
              </label>
            </>
          ) : (
            <div className="space-y-3.5">
              <div className="rounded-xl bg-emerald-50 border border-emerald-200 p-3.5 text-xs text-emerald-900 space-y-1">
                <div className="flex items-center gap-1.5 font-bold">
                  <Cpu className="w-4 h-4 shrink-0" />
                  <span>100% 폐쇄망·로컬 Ollama 모드</span>
                </div>
                <p className="leading-relaxed">
                  외부 인터넷으로 데이터를 전혀 전송하지 않고 학교 PC에 설치된 Ollama 모델로 Stage 1~3와 Eval Copilot을 실행합니다. 실행 시{' '}
                  <code className="px-1 py-0.5 bg-white rounded border border-emerald-200">
                    OLLAMA_ORIGINS="*" ollama serve
                  </code>{' '}
                  옵션이 필요합니다.
                </p>
              </div>

              <div>
                <label htmlFor="ollama-endpoint" className="block text-xs font-semibold text-slate-700 mb-1">
                  Ollama 서버 주소
                </label>
                <input
                  id="ollama-endpoint"
                  type="text"
                  value={draftLocalEndpoint}
                  onChange={(e) => {
                    setDraftLocalEndpoint(e.target.value);
                    setTestResult(null);
                  }}
                  placeholder="http://localhost:11434"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono"
                />
              </div>

              <div>
                <label htmlFor="ollama-model" className="block text-xs font-semibold text-slate-700 mb-1">
                  로컬 모델명 (한국어 추천: gemma3:4b, qwen2.5:7b, llama3.1:8b)
                </label>
                <div className="flex gap-2">
                  <input
                    id="ollama-model"
                    type="text"
                    value={draftLocalModel}
                    onChange={(e) => {
                      setDraftLocalModel(e.target.value);
                      setTestResult(null);
                    }}
                    placeholder="gemma3:4b"
                    className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs font-mono"
                  />
                  <button
                    type="button"
                    disabled={testing}
                    onClick={() => void handleTestConnection()}
                    className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
                  >
                    {testing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : null}
                    <span>연결 테스트</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {testResult && (
            <div
              className={`flex items-center gap-1.5 rounded-lg px-3 py-2 text-xs font-medium border ${
                testResult.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              {testResult.ok ? (
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              ) : (
                <XCircle className="w-3.5 h-3.5 shrink-0" />
              )}
              <span>{testResult.message}</span>
            </div>
          )}

          <div className="flex items-center justify-between pt-2 border-t border-slate-100">
            {draftProvider === 'GEMINI' && apiKey ? (
              <button
                type="button"
                onClick={() => {
                  setDraftKey('');
                  onSave({
                    apiKey: '',
                    storageMode: draftStorageMode,
                    modelId: draftModel,
                    deepAnalysis: draftDeep,
                    aiProvider: draftProvider,
                    localAiConfig: {
                      endpoint: draftLocalEndpoint,
                      model: draftLocalModel,
                    },
                  });
                  onClose();
                }}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-red-600 hover:text-red-700 px-2.5 py-1.5 rounded-lg hover:bg-red-50 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                저장된 키 삭제
              </button>
            ) : (
              <span className="text-xs text-slate-400">키 없이도 로컬 데모 분석 가능</span>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                취소
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl text-sm font-semibold bg-[#1B365D] text-white hover:bg-[#142947] transition-colors cursor-pointer"
              >
                저장하기
              </button>
            </div>
          </div>
        </form>
      </div>
    </dialog>
  );
}
