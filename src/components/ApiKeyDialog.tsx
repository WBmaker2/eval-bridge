import { useEffect, useId, useRef, useState } from 'react';
import { ExternalLink, KeyRound, ShieldCheck, Trash2, X } from 'lucide-react';

interface ApiKeyDialogProps {
  open: boolean;
  apiKey: string;
  deepAnalysis: boolean;
  onSave: (nextKey: string, deepAnalysis: boolean) => void;
  onClose: () => void;
}

export function ApiKeyDialog({
  open,
  apiKey,
  deepAnalysis,
  onSave,
  onClose,
}: ApiKeyDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [draftKey, setDraftKey] = useState(apiKey);
  const [draftDeep, setDraftDeep] = useState(deepAnalysis);

  useEffect(() => {
    setDraftKey(apiKey);
    setDraftDeep(deepAnalysis);
  }, [apiKey, deepAnalysis, open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  // Light-dismiss fallback for browsers without native closedby="any"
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

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(draftKey.trim(), draftDeep);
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
              Gemini API 키 설정 (BYOK)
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

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-3.5 text-xs text-slate-600 space-y-1.5">
            <div className="flex items-center gap-1.5 font-semibold text-slate-800">
              <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Zero-PII & 브라우저 로컬 저장 원칙</span>
            </div>
            <p className="leading-relaxed">
              API 키는 현재 브라우저의 <code className="px-1 py-0.5 bg-white rounded border border-slate-200">localStorage</code>에만 저장되며 외부 서버로 전송되지 않습니다.
              분석 시 <code className="px-1 py-0.5 bg-white rounded border border-slate-200 font-semibold">gemini-3.5-flash-lite</code> 모델에 비식별 처리된 데이터만 직접 호출합니다.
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
            <input
              id="gemini-api-key-input"
              type="password"
              value={draftKey}
              onChange={(e) => setDraftKey(e.target.value)}
              placeholder="AIzaSy..."
              autoFocus
              className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#1B365D]/30 focus:border-[#1B365D]"
            />
          </div>

          <label className="flex items-start gap-3 p-3.5 rounded-xl border border-slate-200 hover:bg-slate-50/70 cursor-pointer">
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
                기본값(<code className="font-mono">medium</code>)보다 더 정밀하게 Python 코드 검산 및 부서 반성 연계를 수행합니다. (소요 시간 소폭 증가)
              </p>
            </div>
          </label>

          <div className="flex items-center justify-between pt-2 border-t border-slate-100">
            {apiKey ? (
              <button
                type="button"
                onClick={() => {
                  setDraftKey('');
                  onSave('', draftDeep);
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
