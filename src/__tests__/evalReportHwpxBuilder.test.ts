import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { generateDemoEvalBundle } from '../services/demo/sampleEvalData';
import { runLocalDemoSynthesis } from '../services/gemini/evalSynthesisPipeline';
import {
  buildEvalReportHwpxBytes,
  buildWorkshopHandoutHwpxBytes,
} from '../services/hwpx/evalReportHwpxBuilder';
import { PRINTABLE_WIDTH } from '../services/hwpx/templates/owpmlHelpers';
import { extractHwpxToMarkdown } from '../services/parsers/hwpxTextExtractor';
import { auditAndRedactOpenEnded } from '../services/parsers/piiRedactor';
import { computeQuantSummary } from '../services/stats/likertStats';

/**
 * Inspects the raw ZIP local file header (first 30+ bytes) to guarantee
 * `mimetype` is the very first ZIP entry AND uses compression method 0 (STORE).
 */
function assertMimetypeFirstAndStored(bytes: Uint8Array) {
  // PK\x03\x04 local file header signature
  expect(bytes[0]).toBe(0x50);
  expect(bytes[1]).toBe(0x4b);
  expect(bytes[2]).toBe(0x03);
  expect(bytes[3]).toBe(0x04);

  // Compression method at offset 8..9 (little endian): 0 = STORE
  const compressionMethod = bytes[8] | (bytes[9] << 8);
  expect(compressionMethod).toBe(0);

  // File name length at offset 26..27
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

describe('evalReportHwpxBuilder', () => {
  it('builds valid Report .hwpx and Workshop Handout .hwpx with STORE mimetype, exact table widths, and escaped XML', async () => {
    const demo = await generateDemoEvalBundle();
    // Inject XML special characters to ensure proper escaping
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

    // 1. Report HWPX
    const reportBytes = await buildEvalReportHwpxBytes(report);
    assertMimetypeFirstAndStored(reportBytes);

    const reportZip = await JSZip.loadAsync(reportBytes);
    expect(await reportZip.file('mimetype')?.async('string')).toBe('application/hwp+zip');
    expect(reportZip.file('Contents/header.xml')).toBeTruthy();
    expect(reportZip.file('Contents/content.hpf')).toBeTruthy();
    const reportSectionXml = await reportZip.file('Contents/section0.xml')!.async('string');

    // Verify XML escaping worked and no unescaped '&' or '<혁신>' broke XML
    expect(reportSectionXml).toContain('한빛&lt;혁신&gt;&amp;미래&quot;중학교');
    assertTableWidthsEqualPrintableWidth(reportSectionXml);

    // Round-trip extraction check
    const roundTripReport = await extractHwpxToMarkdown(reportBytes);
    expect(roundTripReport.tableCount).toBeGreaterThanOrEqual(4);
    expect(roundTripReport.markdown).toContain('한빛<혁신>&미래"중학교');

    // 2. Workshop Handout HWPX
    const workshopBytes = await buildWorkshopHandoutHwpxBytes(report);
    assertMimetypeFirstAndStored(workshopBytes);

    const workshopZip = await JSZip.loadAsync(workshopBytes);
    const workshopSectionXml = await workshopZip.file('Contents/section0.xml')!.async('string');
    assertTableWidthsEqualPrintableWidth(workshopSectionXml);

    const roundTripWorkshop = await extractHwpxToMarkdown(workshopBytes);
    expect(roundTripWorkshop.tableCount).toBe(3);
    expect(roundTripWorkshop.markdown).toContain('교직원 대토론회 발제지');
  });
});
