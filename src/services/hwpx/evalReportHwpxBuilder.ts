import JSZip from 'jszip';
import type { CurriculumEvalReport, HwpxReportFormat } from '../../types/evalBridge';
import {
  renderReportChartsAsPng,
  type HwpxEmbeddedImage,
} from './svgChartRenderer';
import {
  CONTAINER_XML,
  MANIFEST_XML,
  MIMETYPE_CONTENT,
  SETTINGS_XML,
  VERSION_XML,
} from './templates/containerXml';
import { buildContentHpfXml } from './templates/contentHpf';
import { buildHeaderXml } from './templates/headerXml';
import {
  buildParagraphXml,
  buildSectionOpenXml,
  buildTableXml,
  type TableCellSpec,
} from './templates/owpmlHelpers';
import { buildParentNoticeSectionXml } from './templates/parentNoticeSectionXml';
import { buildReportSectionXml } from './templates/reportSectionXml';
import { buildWorkshopSectionXml } from './templates/workshopSectionXml';

export interface EvalReportHwpxOptions {
  format?: HwpxReportFormat;
  includeCharts?: boolean;
  includeApprovalBox?: boolean;
  preRenderedCharts?: HwpxEmbeddedImage[];
}

async function packageHwpxZip(params: {
  title: string;
  section0Xml: string;
  previewText: string;
  format?: HwpxReportFormat;
  images?: HwpxEmbeddedImage[];
}): Promise<Uint8Array> {
  const zip = new JSZip();
  const images = params.images ?? [];

  const binItems = images.map((img) => ({
    id: img.id,
    href: `BinData/${img.fileName}`,
    mediaType: 'image/png',
  }));

  // KS X 6101 / OWPML mandatory rule: mimetype MUST be the first entry and stored uncompressed (STORE)
  zip.file('mimetype', MIMETYPE_CONTENT, { compression: 'STORE' });
  zip.file('version.xml', VERSION_XML, { compression: 'DEFLATE' });
  zip.file('settings.xml', SETTINGS_XML, { compression: 'DEFLATE' });
  zip.file('META-INF/container.xml', CONTAINER_XML, { compression: 'DEFLATE' });
  zip.file('META-INF/manifest.xml', MANIFEST_XML, { compression: 'DEFLATE' });
  zip.file('Contents/content.hpf', buildContentHpfXml(params.title, 'EvalBridge', binItems), {
    compression: 'DEFLATE',
  });
  zip.file('Contents/header.xml', buildHeaderXml(params.format ?? 'MODERN'), {
    compression: 'DEFLATE',
  });
  zip.file('Contents/section0.xml', params.section0Xml, { compression: 'DEFLATE' });
  zip.file('Preview/PrvText.txt', params.previewText, { compression: 'DEFLATE' });

  for (const img of images) {
    zip.file(`BinData/${img.fileName}`, img.pngBytes, { compression: 'STORE' });
  }

  return zip.generateAsync({
    type: 'uint8array',
    mimeType: MIMETYPE_CONTENT,
    compression: 'DEFLATE',
  });
}

export async function buildEvalReportHwpxBytes(
  report: CurriculumEvalReport,
  options: EvalReportHwpxOptions = {},
): Promise<Uint8Array> {
  const {
    format = 'MODERN',
    includeCharts = true,
    includeApprovalBox = format === 'OFFICIAL',
    preRenderedCharts,
  } = options;

  const title = `${report.schoolProfile.academicYear}학년도_${report.schoolProfile.schoolName}_교육과정평가_개선보고서`;
  const chartImages =
    preRenderedCharts ?? (includeCharts ? await renderReportChartsAsPng(report) : []);

  const section0Xml = buildReportSectionXml(report, {
    format,
    chartImages,
    includeApprovalBox,
  });
  const previewText = `${title}\n${report.executiveSummary}`;
  return packageHwpxZip({ title, section0Xml, previewText, format, images: chartImages });
}

export async function buildEvalReportHwpxBlob(
  report: CurriculumEvalReport,
  options: EvalReportHwpxOptions = {},
): Promise<Blob> {
  const bytes = await buildEvalReportHwpxBytes(report, options);
  return new Blob([bytes.buffer as ArrayBuffer], { type: MIMETYPE_CONTENT });
}

export async function buildWorkshopHandoutHwpxBytes(
  report: CurriculumEvalReport,
  format: HwpxReportFormat = 'MODERN',
): Promise<Uint8Array> {
  const title = `${report.schoolProfile.nextAcademicYear}학년도_${report.schoolProfile.schoolName}_교직원대토론회_발제지`;
  const section0Xml = buildWorkshopSectionXml(report, format);
  const previewText = `${title}\n인식 괴리 TOP 3 및 분임 토의 질문`;
  return packageHwpxZip({ title, section0Xml, previewText, format });
}

export async function buildWorkshopHandoutHwpxBlob(
  report: CurriculumEvalReport,
  format: HwpxReportFormat = 'MODERN',
): Promise<Blob> {
  const bytes = await buildWorkshopHandoutHwpxBytes(report, format);
  return new Blob([bytes.buffer as ArrayBuffer], { type: MIMETYPE_CONTENT });
}

export async function buildParentNoticeHwpxBytes(
  report: CurriculumEvalReport,
  format: HwpxReportFormat = 'OFFICIAL',
): Promise<Uint8Array> {
  const title = `${report.schoolProfile.academicYear}학년도_${report.schoolProfile.schoolName}_평가결과안내_가정통신문`;
  const section0Xml = buildParentNoticeSectionXml(report, format);
  const previewText = `${title}\nYou Said, We Did 학부모 환류 안내`;
  return packageHwpxZip({ title, section0Xml, previewText, format });
}

export async function buildParentNoticeHwpxBlob(
  report: CurriculumEvalReport,
  format: HwpxReportFormat = 'OFFICIAL',
): Promise<Blob> {
  const bytes = await buildParentNoticeHwpxBytes(report, format);
  return new Blob([bytes.buffer as ArrayBuffer], { type: MIMETYPE_CONTENT });
}

/**
 * Exports per-department action plan excerpt `.hwpx` files bundled inside a single `.zip`
 * so each department head receives only their assigned next-year tasks cleanly.
 */
export async function buildDepartmentExcerptsZipBlob(
  report: CurriculumEvalReport,
  format: HwpxReportFormat = 'OFFICIAL',
): Promise<Blob> {
  const bundleZip = new JSZip();
  const byDept = new Map<string, typeof report.nextYearActionPlan>();

  for (const item of report.nextYearActionPlan) {
    const dept = item.ownerDepartment.trim() || '교육과정기획위원회';
    const list = byDept.get(dept) ?? [];
    list.push(item);
    byDept.set(dept, list);
  }

  for (const [dept, items] of byDept.entries()) {
    const safeDept = dept.replace(/[/\\?%*:|"<>]/g, '_');
    const title = `${report.schoolProfile.nextAcademicYear}학년도 ${dept} 차년도 교육계획 반영 과제`;
    const parts: string[] = [];
    let pId = 2;

    parts.push(buildSectionOpenXml(title, { includePageNumberFooter: format === 'OFFICIAL' }));
    parts.push(
      buildParagraphXml(
        `${report.schoolProfile.schoolName} | 담당 부서: ${dept} | 배정 과제 ${items.length}건`,
        { id: pId++, paraPrId: 2, charPrId: 6 },
      ),
    );
    parts.push(
      buildParagraphXml(
        '본 자료는 연말 3주체 교육과정 평가 결과에서 귀 부서에 배정된 차년도 개선 과제를 발췌한 실행 시트입니다.',
        { id: pId++, paraPrId: 0, charPrId: 0 },
      ),
    );

    const rows: TableCellSpec[][] = [
      [
        { text: '순위/영역' },
        { text: '현행 문제점' },
        { text: '목표 및 세부 추진 방안' },
        { text: '시기·예산' },
        { text: '성과 지표' },
      ],
      ...items.map((act) => [
        {
          text: `[${act.priority}]\n${act.domain}`,
          paraPrId: 1,
          charPrId: act.priority === 'P1' ? 5 : 3,
          borderFillId: act.priority === 'P1' ? 4 : 5,
        },
        { text: act.currentIssue },
        { text: `목표: ${act.nextYearGoal}\n${act.actionItems.map((a) => `· ${a}`).join('\n')}` },
        { text: `${act.timeline}\n(${act.budgetHint})` },
        { text: act.successMetric },
      ]),
    ];

    parts.push(
      buildTableXml({
        tableId: 400,
        pId: pId++,
        colWeights: [14, 22, 34, 15, 15],
        rows,
      }),
    );
    parts.push(buildParagraphXml('끝.', { id: pId++, paraPrId: 2, charPrId: 3 }));
    parts.push('</hs:sec>');

    const bytes = await packageHwpxZip({
      title,
      section0Xml: parts.join('\n'),
      previewText: `${title}\n${items.map((i) => i.nextYearGoal).join('\n')}`,
      format,
    });
    bundleZip.file(`${report.schoolProfile.nextAcademicYear}_${safeDept}_개선과제.hwpx`, bytes);
  }

  return bundleZip.generateAsync({ type: 'blob' });
}

/**
 * Helper to create a lightweight valid .hwpx file (used for unit tests & realistic demo department reflections).
 */
export async function buildSimpleHwpxBytes(params: {
  title: string;
  paragraphs: string[];
  table?: { headers: string[]; rows: string[][] };
}): Promise<Uint8Array> {
  const parts: string[] = [];
  let pId = 2;
  parts.push(buildSectionOpenXml(params.title));

  for (const para of params.paragraphs) {
    parts.push(buildParagraphXml(para, { id: pId++, paraPrId: 0, charPrId: 0 }));
  }

  if (params.table) {
    const colCount = params.table.headers.length;
    const weights = Array.from({ length: colCount }, () => Math.floor(100 / colCount));
    const tableRows: TableCellSpec[][] = [
      params.table.headers.map((h) => ({ text: h })),
      ...params.table.rows.map((r) => r.map((cell) => ({ text: cell }))),
    ];
    parts.push(
      buildTableXml({
        tableId: 300,
        pId: pId++,
        colWeights: weights,
        rows: tableRows,
      }),
    );
  }

  parts.push('</hs:sec>');
  return packageHwpxZip({
    title: params.title,
    section0Xml: parts.join('\n'),
    previewText: [params.title, ...params.paragraphs].join('\n'),
  });
}
