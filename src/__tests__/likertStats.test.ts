import { describe, expect, it } from 'vitest';
import {
  normalizeLikertValue,
  parseSurveyCsvText,
} from '../services/parsers/surveyCsvMapper';
import { computeQuantSummary } from '../services/stats/likertStats';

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

  it('computes exact 2-decimal 3-party means, positive rates, Gap >= 0.5 blind spot alert, and YoY delta', () => {
    const studentCsv = [
      '타임스탬프,[수업·평가] 수행평가 일정 적절,[급식·시설·안전] 화장실 청결,자유 의견',
      '2026-11-20,그렇지 않다(2),전혀 그렇지 않다(1),수행평가가 너무 몰립니다.',
      '2026-11-20,보통이다(3),그렇지 않다(2),화장실 냄새가 납니다.',
      '2026-11-20,그렇다(4),보통이다(3),개선 부탁드립니다.',
      '2026-11-20,보통이다(3),그렇지 않다(2),수행평가 분산 희망',
    ].join('\n');

    const parentCsv = [
      '타임스탬프,[수업·평가] 수행평가 일정 적절,[급식·시설·안전] 화장실 청결,자유 의견',
      '2026-11-20,보통(3점),그렇지 않다,아이가 힘들어합니다.',
      '2026-11-20,만족(4점),보통이다,청결 관리 요청',
    ].join('\n');

    const teacherCsv = [
      '타임스탬프,[수업·평가] 수행평가 일정 적절,[급식·시설·안전] 화장실 청결,자유 의견',
      '2026-11-20,매우 그렇다(5),매우 만족(5점),계획대로 운영됨',
      '2026-11-20,그렇다(4),만족(4점),일정 조율 검토',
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
    expect(classDomain).toBeDefined();
    // Student: [2,3,4,3] -> mean = 3.00, positive(>=4) = 25%
    expect(classDomain.student?.mean).toBe(3.0);
    expect(classDomain.student?.positiveRate).toBe(25);
    // Parent: [3,4] -> mean = 3.50
    expect(classDomain.parent?.mean).toBe(3.5);
    // Teacher: [5,4] -> mean = 4.50
    expect(classDomain.teacher?.mean).toBe(4.5);
    // Gap(Teacher - Student) = 4.50 - 3.00 = 1.50 >= 0.5 -> Blind Spot!
    expect(classDomain.gapTeacherStudent).toBe(1.5);
    expect(classDomain.gapTeacherParent).toBe(1.0);
    expect(classDomain.gapMax).toBe(1.5);
    expect(classDomain.isBlindSpot).toBe(true);
    // Equal-weight 3-party mean = (3.0 + 3.5 + 4.5) / 3 = 3.67; YoY = 3.67 - 4.10 = -0.43
    expect(classDomain.overallMean).toBe(3.67);
    expect(classDomain.yoyDelta).toBe(-0.43);

    const facilityDomain = summary.domainScores.find((d) => d.domain === '급식·시설·안전')!;
    // Student [1,2,3,2] -> mean 2.00; Parent [2,3] -> mean 2.50; Teacher [5,4] -> mean 4.50
    expect(facilityDomain.student?.mean).toBe(2.0);
    expect(facilityDomain.teacher?.mean).toBe(4.5);
    expect(facilityDomain.gapTeacherStudent).toBe(2.5);
    expect(facilityDomain.isBlindSpot).toBe(true);

    expect(summary.blindSpotDomains[0].domain).toBe('급식·시설·안전');
    expect(summary.decliningTop3.length).toBe(2);
    expect(summary.decliningTop3[0].domain).toBe('급식·시설·안전');
  });
});
