import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { generateDemoEvalBundle } from '../services/demo/sampleEvalData';
import { runLocalDemoSynthesis } from '../services/gemini/evalSynthesisPipeline';
import {
  buildDepartmentExcerptsZipBlob,
  buildEvalReportHwpxBytes,
  buildWorkshopHandoutHwpxBytes,
} from '../services/hwpx/evalReportHwpxBuilder';
import { PRINTABLE_WIDTH } from '../services/hwpx/templates/owpmlHelpers';
import { extractHwpxToMarkdown } from '../services/parsers/hwpxTextExtractor';
import { auditAndRedactOpenEnded } from '../services/parsers/piiRedactor';
import { computeQuantSummary } from '../services/stats/likertStats';
import {
  parseReportProjectJson,
  serializeReportProjectJson,
} from '../services/storage/evalSessionDb';

function assertMimetypeFirstAndStored(bytes: Uint8Array) {
  expect(bytes[0]).toBe(0x50);
  expect(bytes[1]).toBe(0x4b);
  expect(bytes[2]).toBe(0x03);
  expect(bytes[3]).toBe(0x04);

  const compressionMethod = bytes[8] | (bytes[9] << 8);
  expect(compressionMethod).toBe(0);

  const fileNameLen = bytes[26] | (bytes[27] << 8);
  const fileName = new TextDecoder('ascii').decode(bytes.subarray(30, 30 + fileNameLen));
  expect(fileName).toBe('mimetype');
}

function assertTableWidthsEqualPrintableWidth(sectionXml: string) {
  const tableMatches = [...sectionXml.matchAll(/<hp:tbl\b[^>]*>([\s\S]*?)<\/hp:tbl>/g)];
  expect(tableMatches.length).toBeGreaterThan(0);

  for (const tbl of tableMatches) {
    const rows = [...tbl[1].matchAll(/<hp:tr>([\s\S]*?)<\/hp:tr>/g)];
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      const cellWidths = [...row[1].matchAll(/<hp:cellSz width="(\d+)"/g)].map((m) =>
        Number(m[1]),
      );
      const sum = cellWidths.reduce((a, b) => a + b, 0);
      expect(sum).toBe(PRINTABLE_WIDTH);
    }
  }
}

describe('evalReportHwpxBuilder & project serialization', () => {
  it('builds Modern & Official Report .hwpx with STORE mimetype, embedded PNG charts, approval box, exact widths, and department ZIP', async () => {
    const demo = await generateDemoEvalBundle();
    demo.schoolProfile = {
      ...demo.schoolProfile,
      schoolName: '한빛<혁신>&미래"중학교',
    };

    const quantSummary = computeQuantSummary(demo.datasets, demo.previousYearBaseline);
    const rawOpen = (['STUDENT', 'PARENT', 'TEACHER'] as const).flatMap((group) => {
      const ds = demo.datasets[group];
      return ds.rows.flatMap((r, idx) =>
        Object.entries(r.openEndedTexts).map(([col, txt]) => ({
          id: `${group[0]}-${idx + 1}`,
          group,
          columnName: col,
          rawText: txt,
        })),
      );
    });
    const { items: openEndedItems } = auditAndRedactOpenEnded(rawOpen, {
      staffNames: demo.staffNames,
    });

    const report = runLocalDemoSynthesis({
      schoolProfile: demo.schoolProfile,
      quantSummary,
      openEndedItems,
      departmentDocs: demo.departmentDocs,
    });

    // 1. Modern Report HWPX with embedded PNG chart image
    const dummyPng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const reportBytes = await buildEvalReportHwpxBytes(report, {
      format: 'MODERN',
      preRenderedCharts: [
        {
          id: 'chart_3party',
          fileName: 'chart_3party.png',
          pngBytes: dummyPng,
          widthPx: 760,
          heightPx: 300,
          caption: '[그림 1] 3주체 만족도 비교',
        },
      ],
    });
    assertMimetypeFirstAndStored(reportBytes);

    const reportZip = await JSZip.loadAsync(reportBytes);
    expect(await reportZip.file('mimetype')?.async('string')).toBe('application/hwp+zip');
    expect(reportZip.file('BinData/chart_3party.png')).toBeTruthy();

    const contentHpf = await reportZip.file('Contents/content.hpf')!.async('string');
    expect(contentHpf).toContain('href="BinData/chart_3party.png"');

    const reportSectionXml = await reportZip.file('Contents/section0.xml')!.async('string');
    expect(reportSectionXml).toContain('한빛&lt;혁신&gt;&amp;미래&quot;중학교');
    expect(reportSectionXml).toContain('binaryItemIDRef="chart_3party"');
    assertTableWidthsEqualPrintableWidth(reportSectionXml);

    const roundTripReport = await extractHwpxToMarkdown(reportBytes);
    expect(roundTripReport.tableCount).toBeGreaterThanOrEqual(4);
    expect(roundTripReport.markdown).toContain('한빛<혁신>&미래"중학교');

    // 2. Official Korean Document Format HWPX (함초롬바탕, 결재란, 쪽번호, 행정 항목부호)
    const officialBytes = await buildEvalReportHwpxBytes(report, {
      format: 'OFFICIAL',
      includeCharts: false,
      includeApprovalBox: true,
    });
    assertMimetypeFirstAndStored(officialBytes);
    const officialZip = await JSZip.loadAsync(officialBytes);
    const officialHeader = await officialZip.file('Contents/header.xml')!.async('string');
    const officialSection = await officialZip.file('Contents/section0.xml')!.async('string');
    expect(officialHeader).toContain('face="함초롬바탕"');
    expect(officialSection).toContain('연구부장');
    expect(officialSection).toContain('<hp:footer');
    expect(officialSection).toContain('1. 평가 개요');
    assertTableWidthsEqualPrintableWidth(officialSection);

    // 3. Workshop Handout HWPX
    const workshopBytes = await buildWorkshopHandoutHwpxBytes(report);
    assertMimetypeFirstAndStored(workshopBytes);
    const workshopZip = await JSZip.loadAsync(workshopBytes);
    const workshopSectionXml = await workshopZip.file('Contents/section0.xml')!.async('string');
    assertTableWidthsEqualPrintableWidth(workshopSectionXml);

    const roundTripWorkshop = await extractHwpxToMarkdown(workshopBytes);
    expect(roundTripWorkshop.tableCount).toBe(3);

    // 4. Per-department Excerpts ZIP
    const deptZipBlob = await buildDepartmentExcerptsZipBlob(report, 'OFFICIAL');
    const deptZip = await JSZip.loadAsync(await deptZipBlob.arrayBuffer());
    const hwpxEntries = Object.keys(deptZip.files).filter((n) => n.endsWith('.hwpx'));
    expect(hwpxEntries.length).toBeGreaterThanOrEqual(2);
    const firstDeptBytes = await deptZip.file(hwpxEntries[0])!.async('uint8array');
    assertMimetypeFirstAndStored(firstDeptBytes);

    // 5. Project JSON Round-trip Serialization
    const jsonStr = serializeReportProjectJson(report);
    const restored = parseReportProjectJson(jsonStr);
    expect(restored.id).toBe(report.id);
    expect(restored.schoolProfile.schoolName).toBe('한빛<혁신>&미래"중학교');
    expect(restored.nextYearActionPlan.length).toBe(report.nextYearActionPlan.length);
  });
});
