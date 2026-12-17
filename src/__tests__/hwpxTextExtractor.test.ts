import { describe, expect, it } from 'vitest';
import { buildSimpleHwpxBytes } from '../services/hwpx/evalReportHwpxBuilder';
import { extractHwpxToMarkdown } from '../services/parsers/hwpxTextExtractor';

describe('hwpxTextExtractor', () => {
  it('extracts paragraphs and tables cleanly as Markdown from an OWPML .hwpx archive', async () => {
    const hwpxBytes = await buildSimpleHwpxBytes({
      title: '2026학년도 교무기획부 연간 자체평가 반성자료',
      paragraphs: [
        '1. 성과: 학사일정 안정적 운영 및 평가 공정성 확보.',
        '2. 반성: 10월 말 수행평가 집중 & 가정통신문 촉박 안내(<3일 전) 개선 필요.',
      ],
      table: {
        headers: ['세부 사업', '추진 실적', '개선 과제'],
        rows: [
          ['수행평가 관리', '전 교과 계획 공개', '주당 2과목 상한 캘린더 도입'],
          ['가정소통', '연간 84건 발송', '7일 전 사전 예고제'],
        ],
      },
    });

    const result = await extractHwpxToMarkdown(hwpxBytes);

    expect(result.sectionCount).toBe(1);
    expect(result.paragraphCount).toBeGreaterThanOrEqual(3);
    expect(result.tableCount).toBe(1);
    expect(result.markdown).toContain('교무기획부 연간 자체평가 반성자료');
    expect(result.markdown).toContain('10월 말 수행평가 집중 & 가정통신문 촉박 안내(<3일 전)');
    expect(result.markdown).toContain('| 세부 사업 | 추진 실적 | 개선 과제 |');
    expect(result.markdown).toContain('| 수행평가 관리 | 전 교과 계획 공개 | 주당 2과목 상한 캘린더 도입 |');
  });
});
