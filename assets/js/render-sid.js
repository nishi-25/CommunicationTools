window.UDS = window.UDS || {};

UDS.renderSid = (function () {
  const C = UDS.common;

  function subFunctionsHtml(subFunctions) {
    if (!subFunctions || subFunctions.length === 0) return "";
    const rows = subFunctions
      .map(
        (sf) => `<tr>
          <td class="is-mono">${C.escapeHtml(sf.value)}</td>
          <td>${C.escapeHtml(sf.nameEn)}</td>
          <td>${C.escapeHtml(sf.nameJa)}</td>
          <td>${C.escapeHtml(sf.description)}</td>
        </tr>`
      )
      .join("");
    return `<table class="field-table">
      <thead><tr><th>値</th><th>名前(EN)</th><th>名前(JA)</th><th>説明</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>`;
  }

  function relatedNrcChipsHtml(codes) {
    if (!codes || codes.length === 0) return "";
    const chips = codes.map((code) => {
      const nrc = UDS.store.getEntryByCode("nrc", code);
      const label = nrc ? `${code} ${nrc.nameEn}` : code;
      return C.chipHtml(label, { link: true, navTo: `NRC:${code}` });
    });
    return C.chipRowHtml(chips);
  }

  function examplesHtml(examples) {
    if (!examples || examples.length === 0) return "";
    return examples.map((ex) => C.exampleCardHtml(ex)).join("");
  }

  function render(entry) {
    const d = entry.details || {};
    return `
      ${C.detailHeaderHtml(entry)}
      ${C.sectionHtml("説明", `<p>${C.escapeHtml(entry.description)}</p>`)}
      ${C.sectionHtml("使い方", C.calloutHtml(d.usageNotes))}
      ${C.sectionHtml("サブファンクション", subFunctionsHtml(d.subFunctions))}
      ${C.sectionHtml("リクエストフォーマット", C.fieldTableHtml(d.requestFormat))}
      ${C.sectionHtml("ポジティブレスポンスフォーマット", C.fieldTableHtml(d.positiveResponseFormat))}
      ${C.sectionHtml("関連NRC", relatedNrcChipsHtml(d.relatedNrcCodes))}
      ${C.sectionHtml("実行例", examplesHtml(d.examples))}
    `;
  }

  return { render };
})();
