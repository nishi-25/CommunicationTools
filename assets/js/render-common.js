/* 共通レンダリングヘルパー。
 * 注意: このアプリは file:// で直接開いても動く必要があるため、
 * <script type="module"> は使わない(ChromeはfileスキームでのESモジュール読み込みをCORSでブロックするため)。
 * 代わりに window.UDS という単一のグローバル名前空間にぶら下げる古典的な<script>方式で統一する。
 */
window.UDS = window.UDS || {};

UDS.common = (function () {
  function escapeHtml(value) {
    if (value === null || value === undefined) return "";
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function escapeAttr(value) {
    return escapeHtml(value).replace(/\n/g, "&#10;");
  }

  const CATEGORY_LABELS = {
    SID: "SID", NRC: "NRC", DID: "DID", PID: "PID", RID: "RID", PROTOCOL: "プロトコル",
  };

  function categoryLabel(category) {
    return CATEGORY_LABELS[category] || category;
  }

  function badgeHtml(text, variant) {
    const cls = variant ? `badge badge--${variant}` : "badge";
    return `<span class="${cls}">${escapeHtml(text)}</span>`;
  }

  function chipHtml(text, opts) {
    opts = opts || {};
    const cls = opts.link ? "chip chip--link" : "chip";
    const dataAttr = opts.navTo ? ` data-nav-to="${escapeAttr(opts.navTo)}"` : "";
    return `<span class="${cls}"${dataAttr}>${escapeHtml(text)}</span>`;
  }

  function chipRowHtml(chipsHtml) {
    return `<div class="chip-row">${chipsHtml.join("")}</div>`;
  }

  /** MessageFormat ({summary, fields[]}) を表として描画する */
  function fieldTableHtml(format) {
    if (!format || !Array.isArray(format.fields) || format.fields.length === 0) {
      return "";
    }
    const rows = format.fields
      .map(
        (f) => `<tr>
          <td class="is-mono">${escapeHtml(f.byteRange)}</td>
          <td>${escapeHtml(f.fieldName)}</td>
          <td>${escapeHtml(f.description)}</td>
          <td class="is-mono">${escapeHtml(f.exampleValue || "")}</td>
        </tr>`
      )
      .join("");
    const summary = format.summary ? `<div class="field-table__summary">${escapeHtml(format.summary)}</div>` : "";
    return `${summary}<table class="field-table">
      <thead><tr><th>位置</th><th>フィールド</th><th>説明</th><th>例</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>`;
  }

  /**
   * classic CAN(8byteフレーム)でのISO-TP Single FrameのN_PCIバイトを返す。
   * 1byteをN_PCIに使うため、UDSデータ長は0〜7byteまでしかSFで送れない。
   */
  function pciSingleFrameByte(length) {
    if (length < 0 || length > 7) return null;
    return "0x0" + length.toString(16).toUpperCase();
  }

  function canFrameRowHtml(label, bytes, annotations) {
    return `<div style="margin-top:var(--space-2);">
      <div class="byte-strip__label">${escapeHtml(label)}</div>
      ${byteStripHtml(bytes, annotations || [])}
    </div>`;
  }

  /**
   * 実行例のUDSメッセージ(requestBytes/responseBytes)が、実際のCAN上では
   * ISO-TP(ISO 15765-2)によりどう分割されるかを示す補助ブロックを描画する。
   * example.canFrames が明示されていればそれを使い(マルチフレームの手動記述)、
   * 無ければ両方向が7byte以下の場合に限りSingle Frameを自動算出する。
   */
  function canFramingHtml(example) {
    if (Array.isArray(example.canFrames) && example.canFrames.length > 0) {
      const rows = example.canFrames
        .map((f) => canFrameRowHtml(f.label, f.bytes, f.annotations))
        .join("");
      return `<div class="example-card__can-framing">
        <div class="byte-strip__label" style="margin-top:var(--space-3); text-transform:uppercase; letter-spacing:0.04em;">CAN上の実際のフレーム(ISO-TP)</div>
        ${rows}
      </div>`;
    }
    const req = example.requestBytes || [];
    const res = example.responseBytes || [];
    const reqPci = pciSingleFrameByte(req.length);
    const resPci = pciSingleFrameByte(res.length);
    if (reqPci && resPci) {
      const reqFrame = canFrameRowHtml(
        `テスタ→ECU(リクエスト, Single Frame, 長さ=${req.length}byte)`,
        [reqPci].concat(req),
        [{ index: 0, note: `ISO-TP N_PCI: 0x0${req.length}(Single Frame, 長さ${req.length}byte)` }]
      );
      const resFrame = canFrameRowHtml(
        `ECU→テスタ(レスポンス, Single Frame, 長さ=${res.length}byte)`,
        [resPci].concat(res),
        [{ index: 0, note: `ISO-TP N_PCI: 0x0${res.length}(Single Frame, 長さ${res.length}byte)` }]
      );
      return `<div class="example-card__can-framing">
        <div class="byte-strip__label" style="margin-top:var(--space-3); text-transform:uppercase; letter-spacing:0.04em;">CAN上の実際のフレーム(ISO-TP)</div>
        ${reqFrame}${resFrame}
      </div>`;
    }
    return `<div class="callout" style="margin-top:var(--space-3);">
      この例は7byteを超えるため、実際のCAN上ではISO-TP(ISO 15765-2)の First Frame + Flow Control + Consecutive Frame に分割されます。詳細は「UDS通信」概要ページの「CAN上でのフレーム分割」を参照してください。
    </div>`;
  }

  /** WorkedExample 1件をバイトストリップ付きで描画する */
  function exampleCardHtml(example) {
    const reqAnnotations = (example.byteAnnotations || []).filter((a) => a.of === "request");
    const resAnnotations = (example.byteAnnotations || []).filter((a) => a.of === "response");
    return `<div class="example-card">
      <div class="example-card__title">${escapeHtml(example.title || "実行例")}</div>
      <div class="byte-strip__label">リクエスト(UDSメッセージ)</div>
      ${byteStripHtml(example.requestBytes, reqAnnotations)}
      <div class="example-card__explanation">${escapeHtml(example.requestExplanation || "")}</div>
      <div class="byte-strip__label">レスポンス(UDSメッセージ)</div>
      ${byteStripHtml(example.responseBytes, resAnnotations)}
      <div class="example-card__explanation">${escapeHtml(example.responseExplanation || "")}</div>
      ${canFramingHtml(example)}
    </div>`;
  }

  function byteStripHtml(bytes, annotations) {
    bytes = bytes || [];
    if (bytes.length === 0) return `<div class="byte-strip"><span class="byte-strip__label">(なし)</span></div>`;
    const byIndex = {};
    (annotations || []).forEach((a) => { byIndex[a.index] = a.note; });
    const boxes = bytes
      .map((b, i) => {
        const note = byIndex[i];
        const hasNote = note !== undefined;
        const noteAttr = hasNote ? ` data-has-note="true" data-note="${escapeAttr(note)}"` : "";
        return `<span class="byte-box"${noteAttr}>${escapeHtml(b)}</span>`;
      })
      .join("");
    return `<div class="byte-strip">${boxes}</div>`;
  }

  function detailHeaderHtml(entry, opts) {
    opts = opts || {};
    const badges = [];
    if (entry.source) badges.push(badgeHtml(entry.source));
    if (entry.isUserDefined) badges.push(badgeHtml("カスタム", "custom"));
    if (entry.details && entry.details.standardization === "illustrative") {
      badges.push(badgeHtml("OEM例(ISO非標準)", "illustrative"));
    }
    const actions = opts.readOnly
      ? ""
      : `<div class="detail-header__actions">
          <button class="btn btn--icon" data-action="edit-entry" title="編集">✎</button>
          <button class="btn btn--icon btn--danger" data-action="delete-entry" title="削除">🗑</button>
        </div>`;
    return `<div class="detail-header">
      <div>
        <div class="detail-header__code">${escapeHtml(entry.code)}</div>
        <div class="detail-header__names">
          <div class="detail-header__name-en">${escapeHtml(entry.nameEn)}</div>
          <div class="detail-header__name-ja">${escapeHtml(entry.nameJa)}</div>
        </div>
        <div class="detail-header__badges">${badges.join("")}</div>
      </div>
      ${actions}
    </div>`;
  }

  function sectionHtml(title, bodyHtml) {
    if (!bodyHtml) return "";
    return `<div class="detail-section">
      <div class="detail-section__title">${escapeHtml(title)}</div>
      <div class="detail-section__body">${bodyHtml}</div>
    </div>`;
  }

  function calloutHtml(text) {
    if (!text) return "";
    return `<div class="callout">${escapeHtml(text)}</div>`;
  }

  function showToast(message, variant) {
    let container = document.getElementById("toast-container");
    if (!container) {
      container = document.createElement("div");
      container.id = "toast-container";
      container.className = "toast-container";
      document.body.appendChild(container);
    }
    const toast = document.createElement("div");
    toast.className = `toast${variant ? ` toast--${variant}` : ""}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => toast.remove(), 4000);
  }

  return {
    escapeHtml,
    escapeAttr,
    categoryLabel,
    badgeHtml,
    chipHtml,
    chipRowHtml,
    fieldTableHtml,
    exampleCardHtml,
    byteStripHtml,
    detailHeaderHtml,
    sectionHtml,
    calloutHtml,
    showToast,
  };
})();
