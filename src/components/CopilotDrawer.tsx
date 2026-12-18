import { useState } from 'react';
import {
  Bot,
  Check,
  Copy,
  Loader2,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import { runEvalCopilotQuery } from '../services/gemini/evalSynthesisPipeline';
import type {
  AiProviderMode,
  CopilotMessage,
  CurriculumEvalReport,
  LocalAiConfig,
} from '../types/evalBridge';

interface CopilotDrawerProps {
  open: boolean;
  onClose: () => void;
  report: CurriculumEvalReport;
  apiKey: string;
  modelId: string;
  aiProvider: AiProviderMode;
  localAiConfig: LocalAiConfig;
}

const QUICK_PROMPTS = [
  '학교운영위원회(학운위) 3분 결과 보고 멘트 작성해 줘',
  '교장선생님 연말 교직원 대토론회 모두발언 초안 써줘',
  '학부모 주요 불만 TOP 3에 대한 Q&A 답변 초안 정리해 줘',
  '개선 과제를 추진하면서 교직원 업무를 덜어낼 수 있는 방안을 제안해 줘',
];

export function CopilotDrawer({
  open,
  onClose,
  report,
  apiKey,
  modelId,
  aiProvider,
  localAiConfig,
}: CopilotDrawerProps) {
  const [messages, setMessages] = useState<CopilotMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content: `안녕하세요! ${report.schoolProfile.schoolName}의 비식별 평가 보고서 데이터를 바탕으로 학운위 브리핑 멘트, 교직원 대토론회 안내문, 영역별 질의응답 등을 도와드리는 Eval Copilot입니다. 아래 추천 질문을 누르거나 궁금한 내용을 입력해 주세요.`,
      createdAt: new Date().toISOString(),
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  if (!open) return null;

  const handleSend = async (promptText?: string) => {
    const q = (promptText ?? input).trim();
    if (!q || loading) return;

    const userMsg: CopilotMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: q,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, userMsg]);
    if (!promptText) setInput('');
    setLoading(true);

    try {
      const answer = await runEvalCopilotQuery({
        report,
        question: q,
        history: messages.map((m) => ({ role: m.role, content: m.content })),
        apiKey: aiProvider === 'GEMINI' ? apiKey : undefined,
        model: modelId,
        localAiConfig: aiProvider === 'LOCAL_OLLAMA' ? localAiConfig : undefined,
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          content: answer,
          createdAt: new Date().toISOString(),
        },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          content: `오류가 발생했습니다: ${err instanceof Error ? err.message : '알 수 없는 오류'}`,
          createdAt: new Date().toISOString(),
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <aside
      aria-label="Eval Copilot 리포트 질의응답"
      className="fixed inset-y-0 right-0 z-40 w-full max-w-md bg-white border-l border-slate-200 shadow-2xl flex flex-col no-print"
    >
      <div className="px-5 py-4 bg-[#1B365D] text-white flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Bot className="w-5 h-5 text-sky-200" />
          <div>
            <h2 className="text-sm font-bold">Eval Copilot (리포트 Q&A)</h2>
            <p className="text-[11px] text-sky-200">
              비식별 보고서 전용 ·{' '}
              {aiProvider === 'LOCAL_OLLAMA'
                ? `로컬 Ollama (${localAiConfig.model})`
                : apiKey
                  ? `Gemini (${modelId})`
                  : '로컬 요약 폴백 모드'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Eval Copilot 닫기"
          className="p-1.5 rounded-lg text-sky-100 hover:bg-white/15 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Quick Prompt Chips */}
      <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap gap-1.5">
        {QUICK_PROMPTS.map((qp) => (
          <button
            key={qp}
            type="button"
            disabled={loading}
            onClick={() => void handleSend(qp)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white border border-slate-200 text-[11px] font-medium text-slate-700 hover:border-[#1B365D] hover:text-[#1B365D] transition-colors cursor-pointer"
          >
            <Sparkles className="w-3 h-3 text-amber-500 shrink-0" />
            <span className="truncate max-w-[260px]">{qp}</span>
          </button>
        ))}
      </div>

      {/* Message Feed */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        {messages.map((m) => (
          <div
            key={m.id}
            className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
          >
            <div
              className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                m.role === 'user'
                  ? 'bg-[#1B365D] text-white'
                  : 'bg-slate-100 text-slate-800 border border-slate-200/80'
              }`}
            >
              {m.content}
            </div>
            {m.role === 'assistant' && m.id !== 'welcome' && (
              <button
                type="button"
                onClick={() => void handleCopy(m.id, m.content)}
                className="mt-1 inline-flex items-center gap-1 text-[10px] text-slate-400 hover:text-[#1B365D] cursor-pointer"
              >
                {copiedId === m.id ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-600" />
                    복사됨
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" />
                    답변 복사
                  </>
                )}
              </button>
            )}
          </div>
        ))}
        {loading && (
          <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl bg-slate-100 text-xs text-slate-600">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[#1B365D]" />
            <span>우리 학교 보고서 근거를 조회해 답변 작성 중...</span>
          </div>
        )}
      </div>

      {/* Input Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void handleSend();
        }}
        className="p-3 border-t border-slate-200 bg-white flex items-center gap-2"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder="예: 3학년 학부모 불만 요약, 예산 설득 멘트..."
          className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-[#1B365D]/25"
        />
        <button
          type="submit"
          disabled={!input.trim() || loading}
          aria-label="질문 전송"
          className="p-2 rounded-xl bg-[#1B365D] text-white hover:bg-[#142947] disabled:opacity-50 cursor-pointer"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </aside>
  );
}
