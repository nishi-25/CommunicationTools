window.UDS = window.UDS || {};

UDS.renderNrc = (function () {
  const C = UDS.common;

  function commonSidsChipsHtml(codes) {
    if (!codes || codes.length === 0) return "";
    const chips = codes.map((code) => {
      const sid = UDS.store.getEntryByCode("sid", code);
      const label = sid ? `${code} ${sid.nameEn}` : code;
      return C.chipHtml(label, { link: true, navTo: `SID:${code}` });
    });
    return C.chipRowHtml(chips);
  }

  /**
   * 否定応答(0x7F+SID+NRC)は常に3byteなので、CAN上ではISO-TPのSingle Frame(PCI=0x03)
   * 1個で必ず完結する。具体的なSIDはNRCごとに変わるので、commonSidsの先頭(無ければ例示値)を使う。
   */
  function canFramingNoteHtml(entry, d) {
    const sidExample = (d.commonSids && d.commonSids[0]) || "0xXX";
    const bytes = ["0x03", "0x7F", sidExample, entry.code];
    const annotations = [
      { index: 0, note: "ISO-TP N_PCI: Single Frame, 長さ3byte" },
      { index: 1, note: "否定応答であることを示す固定値" },
      { index: 2, note: "拒否された要求のSID(例)" },
      { index: 3, note: `このNRC(${entry.code})` },
    ];
    return `<div style="margin-top:var(--space-2);">
      <div class="byte-strip__label">CAN上の実際のフレーム(ISO-TP Single Frame、常にこの1個で完結)</div>
      ${C.byteStripHtml(bytes, annotations)}
    </div>`;
  }

  function render(entry) {
    const d = entry.details || {};
    return `
      ${C.detailHeaderHtml(entry)}
      ${C.sectionHtml("説明", `<p>${C.escapeHtml(entry.description)}</p>`)}
      ${C.sectionHtml("意味", d.meaning ? `<p>${C.escapeHtml(d.meaning)}</p>` : "")}
      ${C.sectionHtml("典型的な原因・条件", C.calloutHtml(d.typicalCause))}
      ${C.sectionHtml("よく返すSID", commonSidsChipsHtml(d.commonSids))}
      ${C.sectionHtml("否定応答フォーマット", C.fieldTableHtml(d.responseFormat) + canFramingNoteHtml(entry, d))}
    `;
  }

  return { render };
})();
