# 📊 EvalBridge (`eval-bridge`) — 연말 교육과정 평가(3주체 설문·부서 반성) → 차년도 교육계획 개선안 도출기 구현 계획서

> [!NOTE]
> **프로젝트 개요**: Google AI Studio 무료 API 키(BYOK)와 **`gemini-3.5-flash-lite`** 모델의 **1M 대용량 컨텍스트, 대량 주관식 고속 배치 군집화, `Code Execution`(3주체 교차 통계·인식 괴리 검산), 양방향 `.hwpx` 엔진**을 결합하여, 11~12월 학교 교육과정 평가의 **학생·학부모·교직원 3주체 설문(객관식+주관식 수백 건)과 부서별 연간 반성자료(PDF/`.hwpx`)**를 통합 분석하고 **차년도 학교교육과정 운영계획 개선 과제 보고서(`.hwpx`)와 교직원 대토론회 발제지**를 자동 도출하는 **Vite + React + TypeScript 기반 연구·기획 지원 웹앱**입니다.
>
> * **영어 프로젝트명**: `EvalBridge`
> * **권장 프로젝트 폴더명**: `eval-bridge`

> [!CAUTION]
> **설문 자유 서술(주관식) 개인정보 보호(Zero-PII) 설계 원칙**
> * 연말 학부모·학생 설문 자유 서술 응답에는 **특정 담임교사·학생 실명, 학년/반/번호, 연락처**가 빈번히 기재됩니다.
> * 본 앱은 API 전송 전 클라이언트 `piiRedactor`로 **전화번호·이메일·반/번호 조합·등록된 교직원 명단 및 실명 의심 패턴을 자동 탐지해 `[실명 비식별]`로 치환**하고, 교사가 마스킹 결과를 미리 확인한 뒤에만 AI 분석을 실행하도록 설계합니다.

---

## 1. 기획 목표 및 현장 업무 해결 가치

* **대상 사용자**: 연구부장, 교육과정 기획위원, 교무부장, 부서별 자체평가 보고서 작성 담당 교사
* **해결하는 현장 Pain Point**:
  1. **수백~수천 건 주관식 응답 분류 한계**: 구글폼·네이버폼·유레카로 수합한 학생·학부모·교직원 자유 의견 수백 건을 연말 바쁜 시기에 손으로 분류하다 보면 소수 강성 의견에만 치우치거나 통계적 비중을 놓치기 쉬움.
  2. **3주체 간 '인식 괴리(Blind Spot)' 포착 어려움**: 객관식 평균이 전반적으로 4.2점 이상 높게 나오는 학교 설문 특성상, 단순 평균만 보면 문제를 놓치기 쉬움 → **"교직원은 4.6점인데 학부모·학생은 3.4점인 항목"** 같은 **주체 간 격차(Gap)와 전년 대비 하락 항목**을 정밀하게 찾아내야 실질적 개선이 가능.
  3. **평가 결과와 차년도 교육계획의 단절**: 연말 설문 결과표와 각 부서별 반성자료(`.hwpx`/PDF)가 따로 놀아, 학교교육과정 워크숍(대토론회)에서 바로 논의할 수 있는 **근거 기반 차년도 중점 개선 과제 보고서(`.hwpx`)** 작성에 막대한 시간이 소요됨.

---

## 2. 시스템 아키텍처 및 기술 스택 (Vite + React + TypeScript)

```mermaid
flowchart TD
    subgraph Client["🖥️ eval-bridge (Vite + React + TypeScript Zero-PII BYOK SPA)"]
        Import["📥 3주체 설문 & 부서 반성자료 업로드<br/>학생·학부모·교직원 CSV(유레카/구글폼) · 부서 반성 PDF/HWPX · 전년도 요약"]
        HwpxIn["🧩 로컬 HWPX 텍스트 추출기<br/>(JSZip + 부서 반성자료 문단·표 마크다운 변환)"]
        PII["🛡️ 주관식 개인정보 자동 마스킹 (piiRedactor.ts)<br/>특정 교사/학생 실명 · 반/번호 · 연락처 전송 전 치환"]
        LocalStat["🧮 로컬 객관식 결정론적 통계 엔진 (likertStats.ts)<br/>5점 척도 평균 · 긍정률(4~5점) · 부정률 · 3주체 Gap 점수 100% 정확 계산"]
        Dash["📊 4-Tab 교육과정 평가 & 개선안 대시보드<br/>3주체 비교 차트 · 인식 괴리 TOP · 주관식 군집 · 차년도 개선 과제"]
        Export["📦 보고서 & 워크숍 출력 엔진<br/>교육과정 평가·개선 보고서 .hwpx · 대토론회 발제지 A4 인쇄 · 주관식 분류 CSV"]
        DB[("💾 IndexedDB & localStorage<br/>API 키 · 주관식 배치 체크포인트 · 학교별 평가 영역 프리셋")]
    end

    subgraph Gemini["⚡ Gemini 3.5 Flash-Lite 3단계 통합 분석 파이프라인"]
        S1["Stage 1: 대량 주관식 고속 감성·토픽 군집화<br/>50~80건 배치 · thinking: minimal · JSON Schema<br/>감성(긍정/건의/불만) · 토픽 분류 · 대표 인용구 추출"]
        S2["Stage 2: 3주체 교차 분석 & 부서 반성자료 통합<br/>1M 컨텍스트 + tools: code_execution · thinking: medium/high<br/>인식 괴리(Blind Spot) 원인 진단 · 객관식↔주관식↔부서반성 삼각검증"]
        S3["Stage 3: 차년도 학교교육과정 개선 과제 도출<br/>response_format: JSON Schema · thinking: medium<br/>영역별 SMART 개선 과제 · SWOT · 대토론회 발제 질문"]
    end

    Import -->|"HWPX 반성자료"| HwpxIn --> PII
    Import -->|"3주체 CSV"| PII
    PII --> LocalStat
    PII -->|"비식별 주관식 배치"| S1
    S1 -->|"체크포인트 저장"| DB
    LocalStat --> S2
    S1 -->|"주관식 클러스터 JSON"| S2
    HwpxIn -->|"부서 반성자료 텍스트"| S2
    S2 --> S3 --> Dash --> Export
```

### 핵심 기술 스택

| 영역 | 기술 / 라이브러리 | 선정 이유 |
| :--- | :--- | :--- |
| **프레임워크 / 빌드** | **Vite 6 + React 19 + TypeScript** | 대용량 설문 CSV 처리, 3주체 비교 차트 렌더링, GitHub Pages 정적 배포 |
| **스타일링 / 차트** | **Tailwind CSS v4** + `lucide-react` + SVG/Canvas 차트 | 3주체(학생·학부모·교사) 레이더·그룹 막대·인식 괴리(Dumbbell) 차트 및 A4 인쇄 |
| **Gemini API 연동** | **`@google/genai` (최신 Interactions API)** | `gemini-3.5-flash-lite` 1M 컨텍스트, 고속 배치 JSON, `code_execution` 교차 검산 |
| **CSV / 스키마 / 저장** | **`papaparse`** + **Zod** + **`idb` (IndexedDB)** | 유레카·구글폼·네이버폼 CSV(UTF-8/EUC-KR) 자동 매핑, 배치 체크포인트 영속화 |
| **양방향 `.hwpx` 엔진** | **`jszip`** + 커스텀 **OWPML(KS X 6101) 파서 & 빌더** | 부서 반성자료 `.hwpx` 텍스트 추출(입력) + 차년도 평가·개선 보고서 `.hwpx` 생성(출력) |
| **테스트** | **Vitest** + **Playwright** | 5점 리커트 통계·Gap 계산, 주관식 PII 마스킹, HWPX 양방향 파서/빌더 검증 |

---

## 3. Layer 1: 로컬 설문 매핑 · PII 마스킹 & 결정론적 3주체 통계 엔진

### 3.1. 설문 포맷 자동 정규화 (`surveyCsvMapper.ts`)
* 구글폼, 네이버폼, 시도교육청 유레카 설문은 응답 텍스트가 제각각입니다(`"매우 그렇다"` vs `"5"` vs `"매우 만족(5점)"`).
* 업로드 시 텍스트 척도를 `1~5` 정수로 자동 매핑하고, 학생·학부모·교직원 설문 간 **공통 평가 영역(예: `수업·평가`, `생활·인성`, `체험·행사`, `시설·급식`, `소통·행정`)**을 연결할 수 있는 간단한 매핑 UI를 제공합니다.

### 3.2. 객관식 결정론적 통계 & 인식 괴리(Gap) 산출 (`likertStats.ts`)
AI 추측 없이 TypeScript 순수 함수로 다음 핵심 지표를 100% 정확 계산합니다.
* **영역·문항별 기본 통계**: 응답자 수($N$), 평균($\mu$), 표준편차($\sigma$), **긍정 응답률**(4~5점 비율), **부정 응답률**(1~2점 비율)
* **3주체 인식 괴리 지수 (Blind Spot Gap)**:
  $$\text{Gap}_{\text{교사-학부모}} = \mu_{\text{교직원}} - \mu_{\text{학부모}}, \quad \text{Gap}_{\text{교사-학생}} = \mu_{\text{교직원}} - \mu_{\text{학생}}$$
  * 격차가 `+0.5점` 이상(교사는 높게 평가했으나 학생·학부모 체감은 낮음)인 항목을 자동 경고 배지로 끌어올립니다.
* **전년 대비 증감($\Delta$)**: 전년도 영역별 평균 입력 시 상승/하락 화살표 및 하락 TOP 3 자동 추출.

---

## 4. Layer 2: `gemini-3.5-flash-lite` 3단계 통합 분석 파이프라인

> [!IMPORTANT]
> **대량 주관식 처리 및 무료 티어 최적화 원칙**
> * **50~80건 배치 군집화 (`minimal` 추론)**: 600건의 자유 서술 의견도 60건씩 10회 배치(최대 2병렬, `429` 시 순차 폴백 + `IndexedDB` 체크포인트)로 초고속 처리합니다.
> * **삼각검증(Triangulation) 분석**: Stage 2에서 `gemini-3.5-flash-lite`의 **1M 컨텍스트 + `code_execution`**을 활용해 ① 객관식 통계(수치), ② 주관식 토픽·빈도(목소리), ③ 부서별 반성자료(실무 원인)를 한 번에 교차 대조하여 근거 없는 일반론 대신 **우리 학교 실제 데이터에 기반한 구체적 개선안**을 도출합니다.
> * **구형 파라미터 제거**: `temperature`, `top_p`, `top_k`를 제거하고 `generation_config.thinking_level`만 단계별로 제어합니다.

### 4.1. 단계별 API 호출 시퀀스

```mermaid
sequenceDiagram
    autonumber
    actor Planner as 연구부장·기획위원
    participant App as eval-bridge 앱 (Zero-PII)
    participant S1 as Stage 1: 주관식 배치 군집화<br/>(minimal + JSON)
    participant S2 as Stage 2: 3주체·부서반성 삼각검증<br/>(1M + code_execution + medium/high)
    participant S3 as Stage 3: 차년도 개선안 도출<br/>(medium + JSON)

    Planner->>App: 학생·학부모·교직원 CSV + 부서 반성자료(PDF/HWPX) 업로드
    App->>App: HWPX 텍스트 추출 + 주관식 PII 마스킹 + 객관식 3주체 통계·Gap 즉시 계산
    loop 50~80건 주관식 배치 (최대 2병렬, 429 시 순차 폴백)
        App->>S1: 비식별 주관식 응답 + 응답 주체 태그(학생/학부모/교사)
        S1-->>App: 응답별 토픽 · 감성 · 핵심 요구사항 JSON (IndexedDB 체크포인트)
    end
    App->>App: 로컬 토픽별 빈도·비율 재집계 (주체별 언급 건수 100% 정확 집계)
    App->>S2: 3주체 객관식 통계 + 주관식 빈도/인용구 + 부서 반성자료 전문 + code_execution
    S2-->>App: 인식 괴리(Blind Spot) 진단 · 핵심 강점/약점 · 삼각검증 인사이트 JSON
    App->>S3: 삼각검증 결과 + 학교 중점 교육목표 입력
    S3-->>App: 차년도 영역별 개선 과제(SMART) · SWOT · 대토론회 발제 질문 JSON
    App-->>Planner: 4-Tab 대시보드 & 교육과정 평가 보고서(.hwpx) · 발제지 인쇄 활성화
```

### 4.2. 핵심 Interactions API 요청 코드 스니펫

```typescript
// Stage 1: 주관식 응답 60건 고속 감성·토픽 분류 (thinking_level: minimal)
const stage1Response = await ai.interactions.create({
  model: "gemini-3.5-flash-lite",
  input: `응답 주체: ${respondentGroup} ("STUDENT" | "PARENT" | "TEACHER")
아래 ${batch.length}건의 학교 교육과정 평가 자유 서술 응답(개인정보 마스킹 완료)을 분석해 JSON으로 분류해줘.
- topic: "수업·평가" | "생활지도·인성" | "체험학습·행사" | "방과후·돌봄" | "급식·시설·안전" | "가정소통·행정" | "기타"
- sentiment: "POSITIVE" | "SUGGESTION" | "CONCERN" | "NEUTRAL"
- subKeyword: 2~4단어 핵심 쟁점 (예: "화장실 청결", "수행평가 일정 집중", "알림장 소통")
- isRepresentativeQuote: 보고서에 익명 인용할 가치가 있는 구체적 의견 여부 (boolean)

응답 목록:
${batch.map((r) => `[${r.id}] ${r.redactedText}`).join("\n")}`,
  response_format: {
    type: "text",
    mime_type: "application/json",
    schema: openEndedBatchJsonSchema,
  },
  generation_config: { thinking_level: "minimal" },
});
```

```typescript
// Stage 2: 3주체 객관식 + 주관식 + 부서 반성자료 삼각검증 (code_execution + medium/high)
const stage2Response = await ai.interactions.create({
  model: "gemini-3.5-flash-lite",
  input: buildTriangulationPrompt({
    schoolProfile,
    likertSummaryAndGaps,       // 로컬 계산 객관식 3주체 평균·긍정률·Gap 표
    openEndedTopicStats,        // Stage 1 집계 토픽별·주체별 빈도 및 대표 인용구
    departmentReflectionTexts,  // 부서별 반성자료(.hwpx/PDF 추출 텍스트)
    previousYearBaseline,       // (선택) 전년도 평가 결과
  }),
  tools: [{ type: "code_execution" }],
  response_format: {
    type: "text",
    mime_type: "application/json",
    schema: triangulationInsightJsonSchema,
  },
  generation_config: {
    thinking_level: schoolProfile.deepAnalysis ? "high" : "medium",
  },
});
```

---

## 5. 핵심 데이터 모델 및 `.hwpx` 보고서·워크숍 발제지 출력 엔진

### 5.1. 통합 평가·개선안 스키마 (`CurriculumEvalReport`)

| 최상위 필드 | 세부 필드 | UI / `.hwpx` 활용 |
| :--- | :--- | :--- |
| `quantSummary` | `respondentCounts`, `domainScores[]`(`student`, `parent`, `teacher`, `gapMax`, `yoyDelta?`) | **탭 1 3주체 비교 차트** & 보고서 통계 표 |
| `blindSpots[]` | `domain`, `gapDescription`, `studentParentVoice[]`, `departmentContext`, `rootCause` | **탭 2 인식 괴리(Blind Spot) 진단 카드** |
| `topicClusters[]` | `topic`, `totalMentions`, `byGroupCounts`, `sentimentRatio`, `topKeywords[]`, `sampleQuotes[]` | **탭 3 주관식 감성·토픽 대시보드** & CSV |
| `swotAnalysis` | `strengths[]`, `weaknesses[]`, `opportunities[]`, `threats[]` | 보고서 SWOT 4분면 표 |
| `nextYearActionPlan[]` | `priority`, `domain`, `currentIssue`, `nextYearGoal`, `actionItems[]`, `ownerDepartment`, `budgetHint`, `successMetric` | **탭 4 차년도 개선 과제 매트릭스** & `.hwpx` 반영안 표 |
| `workshopDiscussionPrompts[]` | `agendaTitle`, `backgroundStat`, `guidingQuestions[]` | **교직원 대토론회/교육과정 워크숍 발제지** |

### 5.2. 클라이언트 `.hwpx` 보고서 빌더 (`evalReportHwpxBuilder.ts`)
* `JSZip` + `mimetype` 무압축(`STORE`) 최우선 기록, A4 공문 여백, XML 특수문자 이스케이프 준수.
* **출력 옵션 2종**:
  1. **`[📘 차년도 학교교육과정 평가 및 개선 과제 보고서 .hwpx]`**: ① 평가 개요 및 3주체 응답 현황 표, ② **영역별 3주체 만족도 및 인식 격차 비교표(`<hp:tbl>`)**, ③ 주관식 핵심 의견 요약 및 SWOT 4분면 표, ④ **차년도 교육계획 반영 과제 매트릭스(`영역 | 현행 문제점 | 차년도 개선 방안 | 담당 부서 | 예산·추진 시기`)**.
  2. **`[🗣️ 교직원 교육과정 대토론회 발제지 .hwpx / A4 인쇄]`**: 1~2쪽 분량으로 3주체 인식 괴리 TOP 3 수치와 분임 토의 질문 4~5개를 담아 연말 워크숍 테이블 배부 자료로 즉시 활용.

---

## 6. UI/UX 화면 구성 명세 및 프로젝트 디렉토리 구조 (`eval-bridge/`)

### 화면 레이아웃
* **Step 1 — 데이터 업로드 & 마스킹 확인**: 3주체 CSV 드롭존(학생/학부모/교직원) + 부서 반성자료(`.hwpx`/PDF) 드롭존 + 척도 자동 매핑 확인 + **개인정보 마스킹 건수 리포트**
* **Step 2 — 4-Tab 교육과정 평가 워크스페이스**:
  * **탭 1 — 3주체 객관식 비교 대시보드**: 영역별 학생·학부모·교사 그룹 막대/레이더 차트 + 인식 괴리(Dumbbell) 차트 + 전년 대비 증감표
  * **탭 2 — 인식 괴리 & 삼각검증 인사이트**: "수치 + 주관식 + 부서 반성"이 교차 지목한 최우선 개선 포인트 TOP 5
  * **탭 3 — 주관식 여론 탐색기**: 주체별·감성별·토픽별 필터링, 익명 대표 의견 열람, `[📊 주관식 분류 CSV 다운로드]`
  * **탭 4 — 차년도 교육계획 개선 과제 & 대토론회 발제지**: 개선 과제 인라인 편집(담당 부서·예산 메모 수정), `[📘 평가·개선 보고서 .hwpx]` · `[🗣️ 대토론회 발제지 .hwpx]` · `[🖨️ A4 인쇄/PDF]`

### 프로젝트 디렉토리 구조

```text
eval-bridge/
├── index.html
├── package.json                        # react, vite, tailwindcss, @google/genai, zod, jszip, papaparse, idb, lucide-react, vitest
├── vite.config.ts
├── tsconfig.json
└── src/
    ├── main.tsx
    ├── App.tsx
    ├── types/
    │   └── evalBridge.ts               # SurveyRow, DomainLikertStats, OpenEndedClassification, CurriculumEvalReport
    ├── schemas/
    │   └── evalSchemas.ts              # Stage 1~3 JSON Schema & Zod 검증기
    ├── services/
    │   ├── parsers/
    │   │   ├── surveyCsvMapper.ts      # 구글폼·네이버폼·유레카 CSV(UTF-8/EUC-KR) 척도 정규화 파서
    │   │   ├── hwpxTextExtractor.ts    # 부서 반성자료 .hwpx 문단·표 마크다운 추출기
    │   │   └── piiRedactor.ts          # 주관식 내 교사·학생 실명·반/번호·연락처 자동 마스킹
    │   ├── stats/
    │   │   ├── likertStats.ts          # 5점 척도 평균·긍정률·표준편차·3주체 Gap·전년 증감 결정론적 산출
    │   │   └── topicAggregator.ts      # Stage 1 결과 주체별·감성별 빈도 재집계 & CSV 내보내기
    │   ├── gemini/
    │   │   ├── geminiClient.ts         # @google/genai 래퍼, 429 순차 폴백
    │   │   ├── openEndedBatchQueue.ts  # 50~80건 주관식 배치 큐 + IndexedDB 체크포인트 이어하기
    │   │   └── evalSynthesisPipeline.ts # Stage 2 삼각검증(1M + code_execution) → Stage 3 차년도 개선안
    │   ├── hwpx/
    │   │   ├── evalReportHwpxBuilder.ts # 평가·개선 보고서 & 대토론회 발제지 .hwpx 빌더 (mimetype STORE)
    │   │   ├── xmlEscape.ts
    │   │   └── templates/              # containerXml.ts, contentHpf.ts, headerXml.ts, reportSectionXml.ts, workshopSectionXml.ts
    │   └── storage/
    │       └── evalSessionDb.ts        # IndexedDB 배치 체크포인트 · 전년도 기준치 보관
    ├── hooks/
    │   ├── useSurveyStats.ts
    │   └── useEvalPipeline.ts
    ├── components/
    │   ├── DataImportStep.tsx          # 3주체 CSV + 부서 반성자료 업로드 + PII 마스킹 미리보기
    │   ├── ExportToolbar.tsx           # 보고서 .hwpx / 발제지 .hwpx / A4 인쇄 / CSV
    │   └── tabs/
    │       ├── ThreePartyChartTab.tsx  # 3주체 비교 & 인식 괴리(Gap) 차트
    │       ├── BlindSpotInsightTab.tsx # 삼각검증 핵심 인사이트 & SWOT
    │       ├── OpenEndedExplorerTab.tsx # 주관식 토픽·감성 필터 탐색기
    │       └── NextYearPlanTab.tsx     # 차년도 개선 과제 편집기 & 대토론회 발제지
    └── __tests__/
        ├── likertStats.test.ts         # 3주체 평균·긍정률·Gap·전년 증감 100% 정확도 단위 테스트
        ├── piiRedactor.test.ts         # 주관식 실명·반/번호·연락처 마스킹 단위 테스트
        ├── hwpxTextExtractor.test.ts   # 부서 반성자료 .hwpx 표/문단 추출 테스트
        └── evalReportHwpxBuilder.test.ts # 보고서/발제지 .hwpx ZIP 구조(mimetype STORE) 및 XML 유효성 테스트
```

---

## 7. 단계별 개발 로드맵 및 검증 체크리스트

```mermaid
flowchart LR
    P1["Phase 1<br/>3주체 CSV 매퍼 · HWPX 추출 &<br/>PII 마스킹 · 리커트 통계"] --> P2["Phase 2<br/>Stage 1 대량 주관식<br/>배치 군집화 큐"]
    P2 --> P3["Phase 3<br/>Stage 2·3 삼각검증 &<br/>차년도 개선안 도출"]
    P3 --> P4["Phase 4<br/>3주체 차트 대시보드 &<br/>보고서/발제지 .hwpx"]
    P4 --> P5["Phase 5<br/>Vitest/Playwright 검증 &<br/>배포"]
```

* **자동화 검증 (`npx vitest run` / Playwright)**:
  * `likertStats`: `"매우 그렇다(5)"`~`"전혀 그렇지 않다(1)"` 혼합 CSV 파싱 후 3주체 평균·긍정률·`Gap ≥ 0.5` 자동 경고가 소수 둘째 자리까지 정확한지 검증.
  * `piiRedactor`: 학부모 주관식 `"3학년 2반 김철수 담임선생님(010-1234-5678)이..."` 입력 시 실명·반·연락처가 전송 전 완전 마스킹되는지 검증.
  * `evalReportHwpxBuilder`: 보고서 및 대토론회 발제지 `.hwpx`의 `mimetype` 무압축 최우선 배치, 표 열 너비 합계 및 XML 특수문자 이스케이프 검증.
* **수동 실사용 검증**: 학생 200명·학부모 150명·교직원 40명 모의 설문 CSV(객관식 15문항 + 주관식 300건)와 부서 반성자료 `.hwpx` 5건을 투입해 ① 의도적으로 심은 인식 괴리(예: `수행평가 집중` 교사 4.5 vs 학생 3.2)가 최상위 개선 과제로 정확히 포착되는지, ② 한컴 한글에서 `평가·개선 보고서.hwpx`와 `대토론회 발제지.hwpx`가 깔끔하게 열리는지 확인.
