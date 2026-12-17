import JSZip from 'jszip';
import type { CurriculumEvalReport } from '../../types/evalBridge';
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
import { buildReportSectionXml } from './templates/reportSectionXml';
import { buildWorkshopSectionXml } from './templates/workshopSectionXml';

async function packageHwpxZip(params: {
  title: string;
  section0Xml: string;
  previewText: string;
}): Promise<Uint8Array> {
  const zip = new JSZip();

  // KS X 6101 / OWPML mandatory rule: mimetype MUST be the first entry and stored uncompressed (STORE)
  zip.file('mimetype', MIMETYPE_CONTENT, { compression: 'STORE' });
  zip.file('version.xml', VERSION_XML, { compression: 'DEFLATE' });
  zip.file('settings.xml', SETTINGS_XML, { compression: 'DEFLATE' });
  zip.file('META-INF/container.xml', CONTAINER_XML, { compression: 'DEFLATE' });
  zip.file('META-INF/manifest.xml', MANIFEST_XML, { compression: 'DEFLATE' });
  zip.file('Contents/content.hpf', buildContentHpfXml(params.title), { compression: 'DEFLATE' });
  zip.file('Contents/header.xml', buildHeaderXml(), { compression: 'DEFLATE' });
  zip.file('Contents/section0.xml', params.section0Xml, { compression: 'DEFLATE' });
  zip.file('Preview/PrvText.txt', params.previewText, { compression: 'DEFLATE' });

  return zip.generateAsync({
    type: 'uint8array',
    mimeType: MIMETYPE_CONTENT,
    compression: 'DEFLATE',
  });
}

export async function buildEvalReportHwpxBytes(report: CurriculumEvalReport): Promise<Uint8Array> {
  const title = `${report.schoolProfile.academicYear}학년도_${report.schoolProfile.schoolName}_교육과정평가_개선보고서`;
  const section0Xml = buildReportSectionXml(report);
  const previewText = `${title}\n${report.executiveSummary}`;
  return packageHwpxZip({ title, section0Xml, previewText });
}

export async function buildEvalReportHwpxBlob(report: CurriculumEvalReport): Promise<Blob> {
  const bytes = await buildEvalReportHwpxBytes(report);
  return new Blob([bytes.buffer as ArrayBuffer], { type: MIMETYPE_CONTENT });
}

export async function buildWorkshopHandoutHwpxBytes(
  report: CurriculumEvalReport,
): Promise<Uint8Array> {
  const title = `${report.schoolProfile.nextAcademicYear}학년도_${report.schoolProfile.schoolName}_교직원대토론회_발제지`;
  const section0Xml = buildWorkshopSectionXml(report);
  const previewText = `${title}\n인식 괴리 TOP 3 및 분임 토의 질문`;
  return packageHwpxZip({ title, section0Xml, previewText });
}

export async function buildWorkshopHandoutHwpxBlob(report: CurriculumEvalReport): Promise<Blob> {
  const bytes = await buildWorkshopHandoutHwpxBytes(report);
  return new Blob([bytes.buffer as ArrayBuffer], { type: MIMETYPE_CONTENT });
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
