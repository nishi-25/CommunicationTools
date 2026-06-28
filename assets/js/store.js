window.UDS = window.UDS || {};

UDS.store = (function () {
  const ARRAY_CATEGORIES = ["sid", "nrc", "did", "pid", "rid"];
  const ALL_CATEGORIES = ARRAY_CATEGORIES.concat(["protocols"]);
  const OVERLAY_KEY = "uds_kb_overlay_v1";

  let baseKB = null;
  let mode = "file";
  let canWrite = false;
  let overlay = { added: {}, edited: {}, deleted: {} };
  let listeners = [];

  function emptyOverlay() {
    return { added: {}, edited: {}, deleted: {} };
  }

  function loadOverlay() {
    try {
      const raw = localStorage.getItem(OVERLAY_KEY);
      return raw ? JSON.parse(raw) : emptyOverlay();
    } catch (e) {
      return emptyOverlay();
    }
  }

  function saveOverlay() {
    localStorage.setItem(OVERLAY_KEY, JSON.stringify(overlay));
  }

  function init(kb, loadedMode, writable) {
    baseKB = kb;
    mode = loadedMode;
    canWrite = writable;
    overlay = canWrite ? emptyOverlay() : loadOverlay();
  }

  function onChange(fn) {
    listeners.push(fn);
  }

  function notify() {
    listeners.forEach((fn) => fn());
  }

  function nowIso() {
    return new Date().toISOString();
  }

  function baseArray(category) {
    if (category === "protocols") return (baseKB.protocols && baseKB.protocols.protocols) || [];
    return baseKB[category] || [];
  }

  /** ベースデータ + ローカルオーバーレイをマージした「実際に表示すべき」配列を返す */
  function effectiveArray(category) {
    const deletedIds = new Set((overlay.deleted[category] || []));
    const editedMap = overlay.edited[category] || {};
    const fromBase = baseArray(category)
      .filter((e) => !deletedIds.has(e.id))
      .map((e) => (editedMap[e.id] ? editedMap[e.id] : e));
    const added = (overlay.added[category] || []).filter((e) => !deletedIds.has(e.id));
    return fromBase.concat(added);
  }

  function getEffectiveKB() {
    const result = {};
    ARRAY_CATEGORIES.forEach((c) => { result[c] = effectiveArray(c); });
    result.protocols = {
      protocols: effectiveArray("protocols"),
      comparisonTable: (baseKB.protocols && baseKB.protocols.comparisonTable) || { columns: [], rows: [] },
    };
    return result;
  }

  function getAllEntriesFlat() {
    const kb = getEffectiveKB();
    let all = [];
    ARRAY_CATEGORIES.forEach((c) => { all = all.concat(kb[c]); });
    all = all.concat(kb.protocols.protocols);
    return all;
  }

  function getCategoryEntries(category) {
    const kb = getEffectiveKB();
    return category === "protocols" ? kb.protocols.protocols : (kb[category] || []);
  }

  function getEntryById(category, id) {
    return getCategoryEntries(category).find((e) => e.id === id);
  }

  function getEntryByCode(category, code) {
    const norm = (code || "").toLowerCase();
    return getCategoryEntries(category).find((e) => e.code.toLowerCase() === norm);
  }

  function slugify(code) {
    return code.replace(/^0x/i, "").toLowerCase();
  }

  function buildNewEntry(category, payload) {
    const ts = nowIso();
    return Object.assign(
      {
        id: `${category}-${slugify(payload.code)}`,
        category: category.toUpperCase(),
        codeInt: parseInt(payload.code, 16),
        nameEn: "",
        nameJa: "",
        description: "",
        tags: [],
        source: "",
        isUserDefined: true,
        createdAt: ts,
        updatedAt: ts,
        details: {},
      },
      payload
    );
  }

  function codeExists(category, code) {
    const norm = code.toLowerCase();
    return getCategoryEntries(category).some((e) => e.code.toLowerCase() === norm);
  }

  async function addEntry(category, payload) {
    if (canWrite) {
      const res = await UDS.apiClient.createEntry(category, payload);
      baseArrayPush(category, res.entry);
      notify();
      return res.entry;
    }
    if (codeExists(category, payload.code)) {
      throw new Error(`${payload.code} は既に存在します。`);
    }
    const entry = buildNewEntry(category, payload);
    overlay.added[category] = overlay.added[category] || [];
    overlay.added[category].push(entry);
    saveOverlay();
    notify();
    return entry;
  }

  async function updateEntryFn(category, id, payload) {
    if (canWrite) {
      const res = await UDS.apiClient.updateEntry(category, id, payload);
      baseArrayReplace(category, res.entry);
      notify();
      return res.entry;
    }
    const current = getEntryById(category, id);
    const updated = Object.assign({}, current, payload, { id, updatedAt: nowIso() });
    overlay.edited[category] = overlay.edited[category] || {};
    overlay.edited[category][id] = updated;
    // 追加分を編集した場合はadded側も更新しておく(エクスポート時の重複を避ける)
    if (overlay.added[category]) {
      overlay.added[category] = overlay.added[category].map((e) => (e.id === id ? updated : e));
    }
    saveOverlay();
    notify();
    return updated;
  }

  async function deleteEntryFn(category, id) {
    if (canWrite) {
      await UDS.apiClient.deleteEntry(category, id);
      baseArrayRemove(category, id);
      notify();
      return;
    }
    overlay.deleted[category] = overlay.deleted[category] || [];
    overlay.deleted[category].push(id);
    saveOverlay();
    notify();
  }

  // --- server-mode (canWrite) のときに baseKB を直接更新するための補助関数 ---
  function baseArrayPush(category, entry) {
    if (category === "protocols") { baseKB.protocols.protocols.push(entry); return; }
    baseKB[category].push(entry);
  }
  function baseArrayReplace(category, entry) {
    const arr = category === "protocols" ? baseKB.protocols.protocols : baseKB[category];
    const i = arr.findIndex((e) => e.id === entry.id);
    if (i >= 0) arr[i] = entry;
  }
  function baseArrayRemove(category, id) {
    const arr = category === "protocols" ? baseKB.protocols.protocols : baseKB[category];
    const i = arr.findIndex((e) => e.id === id);
    if (i >= 0) arr.splice(i, 1);
  }

  function exportJSON() {
    return getEffectiveKB();
  }

  async function importJSON(data, importMode) {
    if (canWrite) {
      const res = await UDS.apiClient.importData(importMode, data);
      // サーバーが書き込み終えたので、最新状態を取り直す
      const reload = await UDS.dataLoader.loadKB();
      init(reload.kb, reload.mode, reload.canWrite);
      notify();
      return res;
    }
    if (importMode === "replace") {
      overlay = emptyOverlay();
      ARRAY_CATEGORIES.forEach((c) => {
        if (data[c]) overlay.added[c] = data[c];
      });
      if (data.protocols && data.protocols.protocols) {
        overlay.added.protocols = data.protocols.protocols;
      }
    } else {
      ARRAY_CATEGORIES.forEach((c) => {
        if (!data[c]) return;
        const existingIds = new Set(effectiveArray(c).map((e) => e.id));
        overlay.added[c] = (overlay.added[c] || []).concat(data[c].filter((e) => !existingIds.has(e.id)));
      });
      if (data.protocols && data.protocols.protocols) {
        const existingIds = new Set(effectiveArray("protocols").map((e) => e.id));
        overlay.added.protocols = (overlay.added.protocols || []).concat(
          data.protocols.protocols.filter((e) => !existingIds.has(e.id))
        );
      }
    }
    saveOverlay();
    notify();
  }

  function getMode() { return mode; }
  function getCanWrite() { return canWrite; }

  return {
    ARRAY_CATEGORIES,
    ALL_CATEGORIES,
    init,
    onChange,
    getEffectiveKB,
    getAllEntriesFlat,
    getCategoryEntries,
    getEntryById,
    getEntryByCode,
    addEntry,
    updateEntry: updateEntryFn,
    deleteEntry: deleteEntryFn,
    exportJSON,
    importJSON,
    getMode,
    getCanWrite,
  };
})();
