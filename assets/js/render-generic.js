window.UDS = window.UDS || {};

/** DID/PID/RID 共通の詳細パネル描画(レイアウトは共通、フィールドのみカテゴリ別)。 */
UDS.renderGeneric = (function () {
  const C = UDS.common;

  function sidChipsHtml(codes) {
    const list = Array.isArray(codes) ? codes : (codes ? [codes] : []);
    if (list.length === 0) return "";
    const chips = list.map((code) => {
      const sid = UDS.store.getEntryByCode("sid", code);
      const label = sid ? `${code} ${sid.nameEn}` : code;
      return C.chipHtml(label, { link: true, navTo: `SID:${code}` });
    });
    return C.chipRowHtml(chips);
  }

  function kvTableHtml(rows) {
    const filtered = rows.filter((r) => r.value !== undefined && r.value !== null && r.value !== "");
    if (filtered.length === 0) return "";
    const body = filtered
      .map((r) => `<tr><td>${C.escapeHtml(r.label)}</td><td>${C.escapeHtml(r.value)}</td></tr>`)
      .join("");
    return `<table class="field-table"><tbody>${body}</tbody></table>`;
  }

  function examplesHtml(examples) {
    if (!examples || examples.length === 0) return "";
    return examples.map((ex) => C.exampleCardHtml(ex)).join("");
  }

  function renderDid(entry) {
    const d = entry.details || {};
    return `
      ${C.detailHeaderHtml(entry)}
      ${C.sectionHtml("説明", `<p>${C.escapeHtml(entry.description)}</p>`)}
      ${C.sectionHtml("データ詳細", kvTableHtml([
        { label: "データ長", value: d.dataLengthBytes },
        { label: "フォーマット", value: d.dataFormatNotes },
      ]))}
      ${C.sectionHtml("アクセスに使うSID", sidChipsHtml(d.accessedBySids))}
      ${C.sectionHtml("実行例", examplesHtml(d.examples))}
    `;
  }

  function renderPid(entry) {
    const d = entry.details || {};
    return `
      ${C.detailHeaderHtml(entry)}
      ${C.sectionHtml("説明", `<p>${C.escapeHtml(entry.description)}</p>`)}
      ${C.sectionHtml("データ詳細", kvTableHtml([
        { label: "Mode", value: d.mode },
        { label: "単位", value: d.unit },
        { label: "変換式", value: d.formula },
        { label: "データ長", value: d.dataLengthBytes },
      ]))}
      ${C.sectionHtml("実行例", examplesHtml(d.examples))}
    `;
  }

  function renderRid(entry) {
    const d = entry.details || {};
    const stdNote =
      d.standardization === "illustrative"
        ? "このRIDはISO 14229-1で標準化されたものではなく、よく見られる実装例として示しています。実際の値はOEM/ECUごとに異なります。"
        : "";
    return `
      ${C.detailHeaderHtml(entry)}
      ${stdNote ? C.sectionHtml("注意", C.calloutHtml(stdNote)) : ""}
      ${C.sectionHtml("説明", `<p>${C.escapeHtml(entry.description)}</p>`)}
      ${C.sectionHtml("制御オプション", d.controlOptionsNotes ? `<p>${C.escapeHtml(d.controlOptionsNotes)}</p>` : "")}
      ${C.sectionHtml("アクセスに使うSID", sidChipsHtml(d.accessedBySid))}
      ${C.sectionHtml("実行例", examplesHtml(d.examples))}
    `;
  }

  function render(entry) {
    if (entry.category === "DID") return renderDid(entry);
    if (entry.category === "PID") return renderPid(entry);
    if (entry.category === "RID") return renderRid(entry);
    return C.detailHeaderHtml(entry);
  }

  return { render };
})();
