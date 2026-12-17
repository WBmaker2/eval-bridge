import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import {
  normalizeLikertValue,
  parseSurveyCsvText,
  parseSurveyExcelBytes,
  rebuildRowsWithMappings,
} from '../services/parsers/surveyCsvMapper';
import { computeQuantSummary } from '../services/stats/likertStats';
import { SCHOOL_LEVEL_DOMAIN_PRESETS } from '../types/evalBridge';

describe('likertStats & surveyCsvMapper', () => {
  it('normalizes mixed Korean 5-point Likert strings from Google/Naver/Eureka', () => {
    expect(normalizeLikertValue('매우 그렇다(5)')).toBe(5);
    expect(normalizeLikertValue('매우 만족(5점)')).toBe(5);
    expect(normalizeLikertValue('5')).toBe(5);
    expect(normalizeLikertValue('그렇다')).toBe(4);
    expect(normalizeLikertValue('만족(4점)')).toBe(4);
    expect(normalizeLikertValue('보통이다')).toBe(3);
    expect(normalizeLikertValue('그렇지 않다')).toBe(2);
    expect(normalizeLikertValue('불만족(2점)')).toBe(2);
    expect(normalizeLikertValue('전혀 그렇지 않다(1)')).toBe(1);
    expect(normalizeLikertValue('매우 불만족')).toBe(1);
    expect(normalizeLikertValue('의견 없음')).toBeNull();
  });

  it('computes exact 2-decimal 3-party means, equal-weight positive rates, bidirectional gaps, and YoY delta', () => {
    const studentCsv = [
      '타임스탬프,[수업·평가] 수행평가 일정 적절,[급식·시설·안전] 화장실 청결,[체험학습·행사] 체험행사 만족,자유 의견',
      '2026-11-20,그렇지 않다(2),전혀 그렇지 않다(1),매우 그렇다(5),수행평가가 너무 몰립니다.',
      '2026-11-20,보통이다(3),그렇지 않다(2),그렇다(4),화장실 냄새가 납니다.',
      '2026-11-20,그렇다(4),보통이다(3),매우 그렇다(5),개선 부탁드립니다.',
      '2026-11-20,보통이다(3),그렇지 않다(2),그렇다(4),수행평가 분산 희망',
    ].join('\n');

    const parentCsv = [
      '타임스탬프,[수업·평가] 수행평가 일정 적절,[급식·시설·안전] 화장실 청결,[체험학습·행사] 체험행사 만족,자유 의견',
      '2026-11-20,보통(3점),그렇지 않다,매우 만족(5점),아이가 힘들어합니다.',
      '2026-11-20,만족(4점),보통이다,만족(4점),청결 관리 요청',
    ].join('\n');

    const teacherCsv = [
      '타임스탬프,[수업·평가] 수행평가 일정 적절,[급식·시설·안전] 화장실 청결,[체험학습·행사] 체험행사 만족,자유 의견',
      '2026-11-20,매우 그렇다(5),매우 만족(5점),보통이다(3),계획대로 운영됨',
      '2026-11-20,그렇다(4),만족(4점),그렇지 않다(2),행사 행정 부담 과중',
    ].join('\n');

    const studentDs = parseSurveyCsvText(studentCsv, 'STUDENT', 'student.csv');
    const parentDs = parseSurveyCsvText(parentCsv, 'PARENT', 'parent.csv');
    const teacherDs = parseSurveyCsvText(teacherCsv, 'TEACHER', 'teacher.csv');

    const summary = computeQuantSummary(
      { STUDENT: studentDs, PARENT: parentDs, TEACHER: teacherDs },
      { '수업·평가': 4.1, '급식·시설·안전': 3.8 },
    );

    expect(summary.totalRespondents).toBe(8);
    expect(summary.respondentCounts).toEqual({ STUDENT: 4, PARENT: 2, TEACHER: 2 });

    const classDomain = summary.domainScores.find((d) => d.domain === '수업·평가')!;
    expect(classDomain.student?.mean).toBe(3.0);
    expect(classDomain.student?.positiveRate).toBe(25);
    expect(classDomain.parent?.mean).toBe(3.5);
    expect(classDomain.parent?.positiveRate).toBe(50);
    expect(classDomain.teacher?.mean).toBe(4.5);
    expect(classDomain.teacher?.positiveRate).toBe(100);
    // Equal-weight positive rate = (25 + 50 + 100) / 3 = 58.33%
    expect(classDomain.overallPositiveRate).toBe(58.33);
    expect(classDomain.gapTeacherStudent).toBe(1.5);
    expect(classDomain.gapTeacherParent).toBe(1.0);
    expect(classDomain.gapMax).toBe(1.5);
    expect(classDomain.isBlindSpot).toBe(true);
    expect(classDomain.overallMean).toBe(3.67);
    expect(classDomain.yoyDelta).toBe(-0.43);

    // Reverse Blind Spot (Teacher Burnout): Student 4.5, Parent 4.5, Teacher 2.5 -> gap = -2.0
    const eventDomain = summary.domainScores.find((d) => d.domain === '체험학습·행사')!;
    expect(eventDomain.isTeacherBurnoutGap).toBe(true);
    expect(eventDomain.gapMin).toBe(-2.0);
    expect(summary.teacherBurnoutDomains.some((d) => d.domain === '체험학습·행사')).toBe(true);

    expect(summary.blindSpotDomains[0].domain).toBe('급식·시설·안전');
    expect(summary.decliningTop3.length).toBe(2);
  });

  it('parses .xlsx spreadsheets with custom school-level domains and supports reverse scoring & 4-point scale rebuilds', async () => {
    const highSchoolDomains = [...SCHOOL_LEVEL_DOMAIN_PRESETS['고등학교'], '독서·인문교육'];
    const wb = XLSX.utils.book_new();
    const sheetData = [
      ['타임스탬프', '[교과·고교학점제] 선택과목 만족', '[독서·인문교육] 독서 부담 과다', '자유 의견'],
      ['2026-11-25', '4', '4', '고교학점제 과목 선택 폭이 넓어서 좋습니다.'],
      ['2026-11-25', '3', '1', '독서 프로그램이 유익합니다.'],
    ];
    const ws = XLSX.utils.aoa_to_sheet(sheetData);
    XLSX.utils.book_append_sheet(wb, ws, '학생응답');
    const xlsxBuf = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;

    const ds = await parseSurveyExcelBytes(xlsxBuf, 'STUDENT', '고등학생설문.xlsx', highSchoolDomains);
    expect(ds.encoding).toBe('XLSX');
    expect(ds.rowCount).toBe(2);
    expect(ds.columns.find((c) => c.columnName.includes('선택과목'))?.domain).toBe('교과·고교학점제');
    expect(ds.columns.find((c) => c.columnName.includes('독서 부담'))?.domain).toBe('독서·인문교육');

    // Rebuild with 4-point scale conversion + reverse scoring on the burden question
    const updatedCols = ds.columns.map((c) => {
      if (c.columnName.includes('선택과목')) {
        return { ...c, scaleMax: 4 as const };
      }
      if (c.columnName.includes('독서 부담')) {
        return { ...c, scaleMax: 4 as const, reverseScored: true };
      }
      return c;
    });

    const rebuilt = rebuildRowsWithMappings(ds, updatedCols);
    // 4-point: 4 -> 5.00, 3 -> 3.67
    expect(rebuilt.rows[0].likertScores['[교과·고교학점제] 선택과목 만족']).toBe(5);
    expect(rebuilt.rows[1].likertScores['[교과·고교학점제] 선택과목 만족']).toBe(3.67);
    // Reverse-scored 4-point: 4 -> 5 -> reversed 1; 1 -> 1 -> reversed 5
    expect(rebuilt.rows[0].likertScores['[독서·인문교육] 독서 부담 과다']).toBe(1);
    expect(rebuilt.rows[1].likertScores['[독서·인문교육] 독서 부담 과다']).toBe(5);
  });
});
