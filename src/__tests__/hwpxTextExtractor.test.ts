import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { buildSimpleHwpxBytes } from '../services/hwpx/evalReportHwpxBuilder';
import { buildSectionOpenXml, buildTableXml } from '../services/hwpx/templates/owpmlHelpers';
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

  it('accurately reconstructs tables with merged colSpan and rowSpan cells without shifting columns', async () => {
    const sectionXml = `${buildSectionOpenXml('병합표 테스트')}
${buildTableXml({
  tableId: 77,
  pId: 10,
  colWeights: [25, 35, 40],
  rows: [
    [{ text: '부서' }, { text: '평가 요약', colSpan: 2 }],
    [{ text: '교무기획부', rowSpan: 2 }, { text: '수행평가' }, { text: '일정 분산 필요' }],
    [{ text: '가정통신문' }, { text: '7일 전 사전 예고' }],
  ],
})}
</hs:sec>`;

    // Fix row 2 cellAddr colAddr=1,2 as HWPX emits for rowSpan=2 on col 0
    const normalizedXml = sectionXml
      .replace(
        '<hp:t>가정통신문</hp:t>\n              </hp:run>\n            </hp:p>\n          </hp:subList>\n          <hp:cellAddr colAddr="0" rowAddr="2"/>',
        '<hp:t>가정통신문</hp:t>\n              </hp:run>\n            </hp:p>\n          </hp:subList>\n          <hp:cellAddr colAddr="1" rowAddr="2"/>',
      )
      .replace(
        '<hp:t>7일 전 사전 예고</hp:t>\n              </hp:run>\n            </hp:p>\n          </hp:subList>\n          <hp:cellAddr colAddr="1" rowAddr="2"/>',
        '<hp:t>7일 전 사전 예고</hp:t>\n              </hp:run>\n            </hp:p>\n          </hp:subList>\n          <hp:cellAddr colAddr="2" rowAddr="2"/>',
      );

    const zip = new JSZip();
    zip.file('mimetype', 'application/hwp+zip', { compression: 'STORE' });
    zip.file('Contents/section0.xml', normalizedXml);
    const bytes = await zip.generateAsync({ type: 'uint8array' });

    const extracted = await extractHwpxToMarkdown(bytes);
    expect(extracted.tableCount).toBe(1);
    expect(extracted.markdown).toContain('| 교무기획부 | 수행평가 | 일정 분산 필요 |');
    expect(extracted.markdown).toContain('| (교무기획부) | 가정통신문 | 7일 전 사전 예고 |');
  });
});
