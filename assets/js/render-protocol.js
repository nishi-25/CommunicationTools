window.UDS = window.UDS || {};

UDS.renderProtocol = (function () {
  const C = UDS.common;

  function kvTableHtml(rows) {
    const filtered = rows.filter((r) => r.value !== undefined && r.value !== null && r.value !== "");
    if (filtered.length === 0) return "";
    const body = filtered
      .map((r) => `<tr><td>${C.escapeHtml(r.label)}</td><td>${C.escapeHtml(r.value)}</td></tr>`)
      .join("");
    return `<table class="field-table"><tbody>${body}</tbody></table>`;
  }

  function listToChips(list) {
    if (!list || list.length === 0) return "";
    return C.chipRowHtml(list.map((v) => C.chipHtml(v)));
  }

  function topicsHtml(entry, topics) {
    if (!topics || topics.length === 0) return "";
    return topics
      .map(
        (t, i) => `<div class="example-card">
        <div class="example-card__title">
          <a href="#/protocols/${C.escapeAttr(entry.id)}/topic-${i}" style="color:inherit;">${C.escapeHtml(t.title)}</a>
        </div>
        <p style="margin:0; color:var(--text-secondary);">${C.escapeHtml(t.body)}</p>
      </div>`
      )
      .join("");
  }

  function protocolDisplayName(entry) {
    return entry.nameEn.includes("(") ? entry.nameEn.split("(")[0].trim() : entry.nameEn;
  }

  function renderDetail(entry) {
    const d = entry.details || {};
    const bitrates = Array.isArray(d.typicalBitrates) ? d.typicalBitrates.join(" / ") : d.typicalBitrates;
    const topologySvg = d.topologyDiagram ? UDS.diagrams.render(d.topologyDiagram, protocolDisplayName(entry)) : "";
    const bitTimingSvg = d.showBitTimingDiagram ? UDS.diagrams.bitTiming() : "";
    return `
      ${C.detailHeaderHtml(entry, { readOnly: false })}
      ${C.sectionHtml("説明", `<p>${C.escapeHtml(entry.description)}</p>`)}
      ${C.sectionHtml("ネットワーク構成図", topologySvg)}
      ${C.sectionHtml("フレーム構造", C.fieldTableHtml({ summary: "", fields: d.frameStructure || [] }))}
      ${C.sectionHtml("基本情報", kvTableHtml([
        { label: "アドレッシング方式", value: d.addressing },
        { label: "バスアクセス方式", value: d.busAccessMethod },
        { label: "最大ペイロード", value: d.maxPayloadBytes ? `${d.maxPayloadBytes} byte` : "" },
        { label: "代表的ビットレート", value: bitrates },
      ]))}
      ${C.sectionHtml("物理層", d.physicalLayerNotes ? `<p>${C.escapeHtml(d.physicalLayerNotes)}</p>` : "")}
      ${C.sectionHtml("ビットタイミング", bitTimingSvg)}
      ${C.sectionHtml("エラー処理", d.errorHandling ? `<p>${C.escapeHtml(d.errorHandling)}</p>` : "")}
      ${C.sectionHtml("ネットワークマネジメント(スリープ/ウェイクアップ)", d.networkManagement ? `<p>${C.escapeHtml(d.networkManagement)}</p>` : "")}
      ${C.sectionHtml("主な用途", listToChips(d.typicalUseCases))}
      ${C.sectionHtml("詳細トピック(左のナビゲータの子項目からも個別に開けます)", topicsHtml(entry, d.topics))}
    `;
  }

  /** サイドバーの子要素(トピック)1件だけにフォーカスした詳細ビュー。 */
  function renderTopicDetail(entry, topicIndex) {
    const d = entry.details || {};
    const topic = (d.topics || [])[topicIndex];
    if (!topic) return renderDetail(entry);
    return `
      <div class="detail-header">
        <div>
          <div class="detail-header__code">${C.escapeHtml(entry.code)}</div>
          <div class="detail-header__names">
            <div class="detail-header__name-en">${C.escapeHtml(topic.title)}</div>
            <div class="detail-header__name-ja">${C.escapeHtml(protocolDisplayName(entry))} の詳細トピック</div>
          </div>
        </div>
      </div>
      <p style="margin-bottom: var(--space-4);">
        <a href="#/protocols/${C.escapeAttr(entry.id)}">← ${C.escapeHtml(protocolDisplayName(entry))}の全詳細に戻る</a>
      </p>
      ${C.sectionHtml(topic.title, `<p>${C.escapeHtml(topic.body)}</p>`)}
    `;
  }

  function renderComparisonTable(comparisonTable) {
    const columns = (comparisonTable && comparisonTable.columns) || [];
    const rows = (comparisonTable && comparisonTable.rows) || [];
    const head = columns.map((c) => `<th>${C.escapeHtml(c)}</th>`).join("");
    const body = rows
      .map((r) => {
        const cells = r.values.map((v) => `<td>${C.escapeHtml(v)}</td>`).join("");
        return `<tr><td>${C.escapeHtml(r.label)}</td>${cells}</tr>`;
      })
      .join("");
    return `
      <div class="detail-header">
        <div>
          <div class="detail-header__name-en" style="font-size: var(--font-size-lg); font-weight:700;">通信プロトコル比較表</div>
          <div class="detail-header__name-ja">CAN / CAN FD / LIN / CXPI / Ethernet</div>
        </div>
      </div>
      <div class="compare-table-wrap">
        <table class="compare-table">
          <thead><tr>${head}</tr></thead>
          <tbody>${body}</tbody>
        </table>
      </div>
    `;
  }

  return { renderDetail, renderComparisonTable, renderTopicDetail };
})();
