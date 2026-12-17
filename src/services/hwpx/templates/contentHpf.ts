import { escapeXml } from '../xmlEscape';

export interface ContentHpfBinItem {
  id: string;
  href: string;
  mediaType: string;
}

export function buildContentHpfXml(
  title: string,
  creator = 'EvalBridge',
  binItems: ContentHpfBinItem[] = [],
): string {
  const isoNow = new Date().toISOString();
  const binItemsXml = binItems
    .map(
      (item) =>
        `    <opf:item id="${escapeXml(item.id)}" href="${escapeXml(item.href)}" media-type="${escapeXml(item.mediaType)}" isEmbeded="1"/>`,
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<opf:package xmlns:ha="http://www.hancom.co.kr/hwpml/2011/app" xmlns:hp="http://www.hancom.co.kr/hwpml/2011/paragraph" xmlns:hp10="http://www.hancom.co.kr/hwpml/2016/paragraph" xmlns:hs="http://www.hancom.co.kr/hwpml/2011/section" xmlns:hc="http://www.hancom.co.kr/hwpml/2011/core" xmlns:hh="http://www.hancom.co.kr/hwpml/2011/head" xmlns:hhs="http://www.hancom.co.kr/hwpml/2011/history" xmlns:hm="http://www.hancom.co.kr/hwpml/2011/master-page" xmlns:hpf="http://www.hancom.co.kr/schema/2011/hpf" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:opf="http://www.idpf.org/2007/opf/" version="" unique-identifier="" id="">
  <opf:metadata>
    <opf:title>${escapeXml(title)}</opf:title>
    <opf:language>ko</opf:language>
    <opf:meta name="creator" content="text">${escapeXml(creator)}</opf:meta>
    <opf:meta name="subject" content="text">학교교육과정 평가 및 차년도 개선 과제</opf:meta>
    <opf:meta name="CreatedDate" content="text">${escapeXml(isoNow)}</opf:meta>
    <opf:meta name="ModifiedDate" content="text">${escapeXml(isoNow)}</opf:meta>
  </opf:metadata>
  <opf:manifest>
    <opf:item id="header" href="Contents/header.xml" media-type="application/xml"/>
    <opf:item id="section0" href="Contents/section0.xml" media-type="application/xml"/>
    <opf:item id="settings" href="settings.xml" media-type="application/xml"/>
${binItemsXml ? `${binItemsXml}\n` : ''}  </opf:manifest>
  <opf:spine>
    <opf:itemref idref="header" linear="yes"/>
    <opf:itemref idref="section0" linear="yes"/>
  </opf:spine>
</opf:package>
`;
}
