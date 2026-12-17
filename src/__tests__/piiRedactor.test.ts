import { describe, expect, it } from 'vitest';
import { auditAndRedactOpenEnded, redactPiiText } from '../services/parsers/piiRedactor';

describe('piiRedactor (Zero-PII client redaction)', () => {
  it('completely masks Korean names, class/grade info, and phone numbers in parent feedback', () => {
    const raw =
      '3학년 2반 김철수 담임선생님(010-1234-5678)이 아이 지도를 정말 잘 해주셨습니다. 연락은 parent@example.com 으로 주세요.';
    const res = redactPiiText(raw, { staffNames: ['김철수'] });

    expect(res.redactedText).not.toContain('김철수');
    expect(res.redactedText).not.toContain('3학년 2반');
    expect(res.redactedText).not.toContain('010-1234-5678');
    expect(res.redactedText).not.toContain('parent@example.com');
    expect(res.redactedText).toContain('[실명 비식별]');
    expect(res.redactedText).toContain('[학급정보 비식별]');
    expect(res.redactedText).toContain('[연락처 비식별]');
    expect(res.redactedText).toContain('[이메일 비식별]');
    expect(res.maskedCount).toBeGreaterThanOrEqual(4);
  });

  it('masks unregistered Korean person names next to school titles without harming generic role nouns', () => {
    const raw =
      '담임 선생님과 영어 선생님 수업은 좋았고, 2반 14번 박지민 학생과 이서연 교사님께 감사합니다.';
    const res = redactPiiText(raw);

    expect(res.redactedText).toContain('담임 선생님');
    expect(res.redactedText).toContain('영어 선생님');
    expect(res.redactedText).not.toContain('박지민');
    expect(res.redactedText).not.toContain('이서연');
    expect(res.redactedText).not.toContain('2반 14번');
  });

  it('supports custom blocklist terms and allowlist false-positive protection', () => {
    const raw = '김구선생님기념관 체험학습은 좋았으나 학교 앞 한빛학원 차량 통제가 필요합니다.';
    const res = redactPiiText(raw, {
      customBlocklist: ['한빛학원'],
      allowlist: ['김구선생님기념관'],
    });

    expect(res.redactedText).toContain('김구선생님기념관');
    expect(res.redactedText).not.toContain('한빛학원');
    expect(res.redactedText).toContain('[민감어 비식별]');
    expect(res.maskedCount).toBe(1);
  });

  it('produces full audit summaries across >15 masked responses without truncation', () => {
    const rawItems = Array.from({ length: 20 }, (_, i) => ({
      id: `P-${i + 1}`,
      group: 'PARENT' as const,
      columnName: '의견',
      rawText: `3학년 2반 김철수 담임선생님(010-1234-5678) 감사합니다 (${i + 1}).`,
    }));

    const { items, summary } = auditAndRedactOpenEnded(rawItems, { staffNames: ['김철수'] });

    expect(summary.totalResponsesChecked).toBe(20);
    expect(summary.responsesWithPii).toBe(20);
    expect(summary.samples.length).toBe(20);
    expect(summary.totalMaskedTokens).toBeGreaterThanOrEqual(60);
    expect(items[0].maskedCount).toBeGreaterThanOrEqual(3);
  });
});
