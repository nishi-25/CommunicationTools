window.UDS = window.UDS || {};

/**
 * 追加/編集/削除モーダル。
 *
 * 設計上のトレードオフ: SID/プロトコルのrequestFormat・examples等は深くネストした配列構造
 * (配列の中に配列)を持つため、行単位の追加/削除UIを全カテゴリ分汎用化すると複雑度が
 * 跳ね上がる。代わりに code/nameEn/nameJa/description/tags/source は通常の入力欄、
 * details(ネストした構造)はJSONテキストエリア1つにまとめて編集する方式にしている。
 * 「テンプレートを挿入」でカテゴリ別の雛形JSONを挿入できるので、構造を一から書く必要はない。
 */
UDS.adminForms = (function () {
  const C = UDS.common;

  const DETAILS_TEMPLATES = {
    sid: {
      usageNotes: "",
      requestFormat: { summary: "", fields: [{ byteRange: "0", fieldName: "SID", description: "サービスID", exampleValue: "" }] },
      positiveResponseFormat: { summary: "", fields: [{ byteRange: "0", fieldName: "Response SID", description: "", exampleValue: "" }] },
      relatedNrcCodes: [],
      examples: [{ title: "", requestBytes: [], requestExplanation: "", responseBytes: [], responseExplanation: "" }],
    },
    nrc: {
      meaning: "",
      typicalCause: "",
      commonSids: [],
      responseFormat: { summary: "0x7F + 要求SID + NRC", fields: [
        { byteRange: "0", fieldName: "Negative Response SID", description: "", exampleValue: "0x7F" },
        { byteRange: "1", fieldName: "Request SID", description: "", exampleValue: "" },
        { byteRange: "2", fieldName: "NRC", description: "", exampleValue: "" },
      ] },
    },
    did: { dataLengthBytes: "", dataFormatNotes: "", accessedBySids: ["0x22"], examples: [] },
    pid: { mode: "01", unit: "", formula: "", dataLengthBytes: "", examples: [] },
    rid: { standardization: "illustrative", controlOptionsNotes: "", accessedBySid: "0x31", examples: [] },
    protocols: {
      frameStructure: [],
      addressing: "",
      busAccessMethod: "",
      maxPayloadBytes: "",
      typicalBitrates: [],
      physicalLayerNotes: "",
      errorHandling: "",
      networkManagement: "",
      typicalUseCases: [],
      topics: [{ title: "", body: "" }],
    },
  };

  function closeModal() {
    const backdrop = document.querySelector(".modal-backdrop");
    if (backdrop) backdrop.remove();
  }

  function openModalShell(title, bodyHtml, footerHtml) {
    closeModal();
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";
    backdrop.innerHTML = `
      <div class="modal" role="dialog" aria-modal="true">
        <div class="modal__header">
          <div class="modal__title">${C.escapeHtml(title)}</div>
          <button class="btn btn--icon btn--ghost" data-action="close-modal">×</button>
        </div>
        <div class="modal__body">${bodyHtml}</div>
        <div class="modal__footer">${footerHtml}</div>
      </div>
    `;
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop) closeModal();
    });
    backdrop.querySelector('[data-action="close-modal"]').addEventListener("click", closeModal);
    document.body.appendChild(backdrop);
    return backdrop;
  }

  function entryFormBody(category, entry) {
    const e = entry || { code: "", nameEn: "", nameJa: "", description: "", tags: [], source: "", details: {} };
    const tagsValue = (e.tags || []).join(", ");
    const detailsJson = JSON.stringify(e.details || {}, null, 2);
    return `
      <div class="form-grid">
        <div class="form-row">
          <label>code (例: 0x22) <span style="color:var(--danger)">*</span></label>
          <input type="text" name="code" value="${C.escapeAttr(e.code)}" placeholder="0x22" required>
        </div>
        <div class="form-row">
          <label>source</label>
          <input type="text" name="source" value="${C.escapeAttr(e.source)}" placeholder="ISO 14229-1 / OEM例(自作) 等">
        </div>
        <div class="form-row">
          <label>nameEn</label>
          <input type="text" name="nameEn" value="${C.escapeAttr(e.nameEn)}">
        </div>
        <div class="form-row">
          <label>nameJa</label>
          <input type="text" name="nameJa" value="${C.escapeAttr(e.nameJa)}">
        </div>
      </div>
      <div class="form-row">
        <label>description</label>
        <textarea name="description" rows="2">${C.escapeHtml(e.description)}</textarea>
      </div>
      <div class="form-row">
        <label>tags (カンマ区切り)</label>
        <input type="text" name="tags" value="${C.escapeAttr(tagsValue)}" placeholder="頻出, 診断・通信管理">
      </div>
      <div class="form-row">
        <label>
          details (JSON) — リクエスト/レスポンス構造、関連NRC、実行例などのネストしたデータをここで編集します。
          <button type="button" class="btn" data-action="insert-template" style="margin-left:8px;">テンプレートを挿入</button>
        </label>
        <textarea name="details" rows="14" style="font-family: var(--font-mono); font-size: 0.8125rem;">${C.escapeHtml(detailsJson)}</textarea>
      </div>
    `;
  }

  function readFormPayload(form, category) {
    const code = form.code.value.trim();
    if (!/^0x[0-9A-Fa-f]+$/.test(code)) {
      throw new Error("code は '0x' + 16進数の形式で入力してください(例: 0x22)。");
    }
    let details;
    try {
      details = form.details.value.trim() ? JSON.parse(form.details.value) : {};
    } catch (err) {
      throw new Error("details のJSONが正しくありません: " + err.message);
    }
    const tags = form.tags.value.split(",").map((t) => t.trim()).filter(Boolean);
    return {
      code,
      nameEn: form.nameEn.value.trim(),
      nameJa: form.nameJa.value.trim(),
      description: form.description.value.trim(),
      tags,
      source: form.source.value.trim(),
      details,
    };
  }

  function attachTemplateButton(backdrop, category) {
    const btn = backdrop.querySelector('[data-action="insert-template"]');
    const textarea = backdrop.querySelector('textarea[name="details"]');
    btn.addEventListener("click", () => {
      const current = textarea.value.trim();
      if (current && current !== "{}" && !confirm("現在のdetails内容を雛形で上書きしますか?")) return;
      textarea.value = JSON.stringify(DETAILS_TEMPLATES[category] || {}, null, 2);
    });
  }

  function openAddModal(category) {
    const label = C.categoryLabel(category.toUpperCase());
    const backdrop = openModalShell(
      `${label} を新規追加`,
      `<form id="entry-form">${entryFormBody(category, null)}</form>`,
      `<button class="btn" data-action="close-modal">キャンセル</button>
       <button class="btn btn--primary" data-action="submit-form">追加</button>`
    );
    backdrop.querySelector('[data-action="close-modal"]').addEventListener("click", closeModal);
    attachTemplateButton(backdrop, category);
    backdrop.querySelector('[data-action="submit-form"]').addEventListener("click", async () => {
      const form = backdrop.querySelector("#entry-form");
      try {
        const payload = readFormPayload(form, category);
        const entry = await UDS.store.addEntry(category, payload);
        closeModal();
        C.showToast(
          UDS.store.getCanWrite() ? "保存しました(サーバーに保存)" : "保存しました(ブラウザに保存。Export JSONで他端末へ転送できます)",
          "success"
        );
        UDS.app.onDataChanged();
        UDS.router.navigate(`#/${category}/${entry.id}`);
      } catch (err) {
        C.showToast(err.message, "error");
      }
    });
  }

  function openEditModal(category, id) {
    const entry = UDS.store.getEntryById(category, id);
    if (!entry) return;
    const label = C.categoryLabel(entry.category);
    const backdrop = openModalShell(
      `${label} ${entry.code} を編集`,
      `<form id="entry-form">${entryFormBody(category, entry)}</form>`,
      `<button class="btn" data-action="close-modal">キャンセル</button>
       <button class="btn btn--primary" data-action="submit-form">保存</button>`
    );
    backdrop.querySelector('[data-action="close-modal"]').addEventListener("click", closeModal);
    attachTemplateButton(backdrop, category);
    backdrop.querySelector('[data-action="submit-form"]').addEventListener("click", async () => {
      const form = backdrop.querySelector("#entry-form");
      try {
        const payload = readFormPayload(form, category);
        await UDS.store.updateEntry(category, id, payload);
        closeModal();
        C.showToast(
          UDS.store.getCanWrite() ? "更新しました(サーバーに保存)" : "更新しました(ブラウザに保存)",
          "success"
        );
        UDS.app.onDataChanged();
        UDS.router.navigate(`#/${category}/${id}`);
      } catch (err) {
        C.showToast(err.message, "error");
      }
    });
  }

  function openDeleteConfirm(category, id) {
    const entry = UDS.store.getEntryById(category, id);
    if (!entry) return;
    const backdrop = openModalShell(
      "削除の確認",
      `<p>${C.escapeHtml(entry.code)} ${C.escapeHtml(entry.nameEn)} を削除しますか?この操作は元に戻せません。</p>`,
      `<button class="btn" data-action="close-modal">キャンセル</button>
       <button class="btn btn--danger" data-action="confirm-delete">削除</button>`
    );
    backdrop.querySelector('[data-action="close-modal"]').addEventListener("click", closeModal);
    backdrop.querySelector('[data-action="confirm-delete"]').addEventListener("click", async () => {
      try {
        await UDS.store.deleteEntry(category, id);
        closeModal();
        C.showToast("削除しました", "success");
        UDS.app.onDataChanged();
        UDS.router.navigate(`#/${category}`);
      } catch (err) {
        C.showToast(err.message, "error");
      }
    });
  }

  return { openAddModal, openEditModal, openDeleteConfirm, DETAILS_TEMPLATES };
})();
