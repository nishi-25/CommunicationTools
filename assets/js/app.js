window.UDS = window.UDS || {};

UDS.app = (function () {
  const C = UDS.common;

  /*
   * ナビゲータの構成:
   * - 「UDS通信」はグループ見出し(クリックでSID/NRC/DID/PID/RIDを横断した一覧)+ その子としてSID/NRC/DID/PID/RID。
   *   NRCはSID要求への応答コードというUDSアプリケーション層の概念であり、通信プロトコル(物理層/データリンク層)
   *   とは無関係なので「UDS通信」側に置く。
   * - CAN通信/CAN FD通信/LIN通信/CXPI通信/Ethernet通信は「UDS通信」の子(ネスト)にはせず、
   *   同じ階層レベルのトップレベル項目としてそれぞれ個別に並べる。プロトコルが増えれば自動的に項目が増える。
   */
  const UDS_GROUP_CHILDREN = [
    { key: "sid", label: "SID" },
    { key: "nrc", label: "NRC" },
    { key: "did", label: "DID" },
    { key: "pid", label: "PID" },
    { key: "rid", label: "RID" },
  ];
  const UDS_GROUP_KEYS = UDS_GROUP_CHILDREN.map((c) => c.key);

  const PROTOCOL_SHORT_LABEL = { CAN: "CAN", CANFD: "CAN FD", LIN: "LIN", CXPI: "CXPI", ETHERNET: "Ethernet" };

  const ENTRY_CATEGORY_BY_KEY = {
    sid: "SID", nrc: "NRC", did: "DID", pid: "PID", rid: "RID", protocols: "PROTOCOL",
  };

  const VALID_CATEGORY_KEYS = new Set(["all", "uds", "protocols", "log"].concat(UDS_GROUP_KEYS));

  let state = { category: "all", id: null };
  let els = {};
  let logInputText = "";
  let logAnalysisResultHtml = "";
  const LOG_PLACEHOLDER_HTML = `<div class="app-detail__empty">
    <div style="font-size:2rem;">📊</div>
    <div>左の入力欄に計測データ(CANログ等)を貼り付けて「解析する」を押してください</div>
    <div style="font-size: var(--font-size-sm);">SID/NRC/DID等を自動認識し、ISO-TPのマルチフレームも結合して解読します</div>
  </div>`;
  let collapsedGroups = new Set();
  let hasStoredCollapseState = false;
  try {
    const raw = localStorage.getItem("uds_nav_collapsed");
    if (raw !== null) {
      collapsedGroups = new Set(JSON.parse(raw));
      hasStoredCollapseState = true;
    }
  } catch (e) { /* 壊れていれば無視して既定値から始める */ }

  function el(id) { return document.getElementById(id); }

  function saveCollapsedGroups() {
    localStorage.setItem("uds_nav_collapsed", JSON.stringify(Array.from(collapsedGroups)));
  }

  /** 初回(保存済みの開閉設定がない)は、通信プロトコル系を閉じた状態・UDS通信を開いた状態で始める。 */
  function applyDefaultCollapseStateIfNeeded() {
    if (hasStoredCollapseState) return;
    collapsedGroups.add("other");
    UDS.store.getCategoryEntries("protocols").forEach((p) => collapsedGroups.add(p.id));
  }

  function categoryCount(key) {
    if (key === "all") return UDS.store.getAllEntriesFlat().length;
    if (key === "uds") return UDS_GROUP_KEYS.reduce((sum, k) => sum + UDS.store.getCategoryEntries(k).length, 0);
    return UDS.store.getCategoryEntries(key).length;
  }

  function entryCategoriesForKey(key) {
    if (key === "all") return null;
    if (key === "uds") return UDS_GROUP_KEYS.map((k) => ENTRY_CATEGORY_BY_KEY[k]);
    return [ENTRY_CATEGORY_BY_KEY[key]];
  }

  function protocolShortLabel(entry) {
    return PROTOCOL_SHORT_LABEL[entry.code] || entry.nameEn;
  }

  function sidebarRowHtml({ category, id, label, count, active, addable, child, group, groupKey, noNav }) {
    const addBtn = addable
      ? `<button class="btn btn--icon btn--ghost" data-action="add-entry" data-category="${category}" title="${C.escapeAttr(label)}を追加" style="margin-left:4px;">+</button>`
      : "";
    const countHtml = count !== undefined ? `<span class="sidebar-item__count">${count}</span>` : "";
    const idAttr = id ? ` data-id="${C.escapeAttr(id)}"` : "";
    const classes = ["sidebar-item"];
    if (child) classes.push("sidebar-item--child");
    if (group) classes.push("sidebar-item--group");
    if (active) classes.push("is-active");
    // グループ行はクリック一つで開閉+ナビゲーションする(矢印だけの専用クリックは廃止)。
    // シェブロンは現在の開閉状態を示す視覚的な目印で、それ自体はクリックターゲットを持たない。
    const chevron = group ? `<span class="sidebar-item__chevron">${collapsedGroups.has(groupKey) ? "▸" : "▾"}</span>` : "";
    const groupAttr = group ? ` data-group="${C.escapeAttr(groupKey)}"` : "";
    const noNavAttr = noNav ? ` data-no-nav="true"` : "";
    const categoryAttr = category ? ` data-category="${category}"` : "";
    return `<div class="${classes.join(" ")}"${categoryAttr}${idAttr}${groupAttr}${noNavAttr}>
      <span class="sidebar-item__label">${chevron}${C.escapeHtml(label)}</span>
      <span style="display:flex;align-items:center;gap:4px;">
        ${countHtml}
        ${addBtn}
      </span>
    </div>`;
  }

  function protocolTopicId(entry, topicIndex) {
    return `${entry.id}/topic-${topicIndex}`;
  }

  function renderSidebar() {
    const allRow = sidebarRowHtml({
      category: "all", label: "すべて", count: categoryCount("all"), active: state.category === "all",
    });

    const logRow = sidebarRowHtml({
      category: "log", label: "📊 ログ解析", active: state.category === "log",
    });

    const udsHeaderRow = sidebarRowHtml({
      category: "uds", label: "UDS通信", count: categoryCount("uds"), active: state.category === "uds",
      group: true, groupKey: "uds",
    });
    const udsChildRows = collapsedGroups.has("uds")
      ? ""
      : UDS_GROUP_CHILDREN.map((c) =>
          sidebarRowHtml({
            category: c.key, label: c.label, count: categoryCount(c.key),
            active: state.category === c.key, addable: true, child: true,
          })
        ).join("");

    // 通信プロトコルは「UDS通信」の子としてネストせず、同じ階層レベル(トップレベル)の
    // 個別グループとして並べる(CAN通信/CAN FD通信/LIN通信/CXPI通信/Ethernet通信)。
    // 各プロトコルはさらに自分のtopics[](終端抵抗・通信レート・エンディアン等)を子に持つ。
    const protocolEntries = UDS.store.getCategoryEntries("protocols");
    const protocolGroupsHtml = protocolEntries
      .map((entry) => {
        const groupKey = entry.id;
        const topics = (entry.details && entry.details.topics) || [];
        // トピックの個別ページを見ている間も、親(CAN通信など)をアクティブ扱いにする
        // (再クリックで開閉トグルできるようにするため)。
        const isThisProtocolActive =
          state.category === "protocols" && state.id && (state.id === entry.id || state.id.startsWith(entry.id + "/"));
        const headerRow = sidebarRowHtml({
          category: "protocols", id: entry.id, label: `${protocolShortLabel(entry)}通信`, count: topics.length,
          active: isThisProtocolActive, group: true, groupKey,
        });
        const childRows = collapsedGroups.has(groupKey)
          ? ""
          : topics
              .map((t, i) =>
                sidebarRowHtml({
                  category: "protocols", id: protocolTopicId(entry, i), label: t.title,
                  active: state.category === "protocols" && state.id === protocolTopicId(entry, i), child: true,
                })
              )
              .join("");
        return headerRow + childRows;
      })
      .join("");

    // 「その他」階層: 通信プロトコル比較表など、個別のUDS通信/通信プロトコルどちらにも
    // 属さない補助コンテンツをまとめる。
    const otherHeaderRow = sidebarRowHtml({
      category: "", label: "その他", count: 1, active: false, group: true, groupKey: "other", noNav: true,
    });
    const otherChildRows = collapsedGroups.has("other")
      ? ""
      : sidebarRowHtml({
          category: "protocols", id: "compare", label: "⇄ 通信プロトコル比較表",
          active: state.category === "protocols" && state.id === "compare", child: true,
        });

    const addProtocolRow = `<button type="button" class="btn btn--ghost" data-action="add-entry" data-category="protocols"
      style="width:100%; justify-content:flex-start; color:var(--text-muted); margin-top:2px;">+ 通信方式を追加</button>`;

    els.sidebar.innerHTML =
      allRow + logRow + udsHeaderRow + udsChildRows + protocolGroupsHtml + otherHeaderRow + otherChildRows + addProtocolRow;
  }

  function resultCardHtml(entry) {
    const key = entry.category.toLowerCase() === "protocol" ? "protocols" : entry.category.toLowerCase();
    const isSelected = state.id === entry.id;
    return `<button type="button" class="result-card${isSelected ? " is-selected" : ""}" data-category="${key}" data-id="${entry.id}">
      <div class="result-card__top">
        <span class="result-card__code">${C.escapeHtml(entry.code)}</span>
        <span class="result-card__cat">${C.escapeHtml(C.categoryLabel(entry.category))}</span>
        ${entry.isUserDefined ? C.badgeHtml("カスタム", "custom") : ""}
      </div>
      <div class="result-card__name">${C.escapeHtml(entry.nameEn)}</div>
      <div class="result-card__name-ja">${C.escapeHtml(entry.nameJa)}</div>
      <div class="result-card__desc">${C.escapeHtml(entry.description)}</div>
    </button>`;
  }

  function compareCardHtml() {
    const isSelected = state.id === "compare";
    return `<button type="button" class="result-card${isSelected ? " is-selected" : ""}" data-category="protocols" data-special="compare">
      <div class="result-card__top"><span class="result-card__code">⇄</span></div>
      <div class="result-card__name">5プロトコル比較表を見る</div>
      <div class="result-card__desc">CAN / CAN FD / LIN / CXPI / Ethernet をまとめて比較</div>
    </button>`;
  }

  function currentSearchQuery() {
    return els.searchInput ? els.searchInput.value : "";
  }

  function storeKeysForCurrentCategory() {
    if (state.category === "all") return UDS_GROUP_KEYS.concat(["protocols"]);
    if (state.category === "uds") return UDS_GROUP_KEYS;
    return [state.category];
  }

  function dispatchEntryRenderHtml(entry) {
    if (entry.category === "SID") return UDS.renderSid.render(entry);
    if (entry.category === "NRC") return UDS.renderNrc.render(entry);
    if (entry.category === "PROTOCOL") return UDS.renderProtocol.renderDetail(entry);
    return UDS.renderGeneric.render(entry);
  }

  /**
   * 検索クエリが単一のコード(例: "22", "0xF190")に完全一致する場合、クリック不要で
   * 詳細パネルにそのコードの内容をライブプレビュー表示する。複数カテゴリで一致する場合は
   * (例: SID 0x22とNRC 0x22)両方を並べて表示し、どちらを指しているか一目で分かるようにする。
   */
  function tryExactCodePreview(query) {
    const trimmed = (query || "").trim();
    const m = /^(0x)?([0-9a-fA-F]{1,4})$/.exec(trimmed);
    if (!m) return false;
    const codeNorm = "0x" + m[2].toUpperCase();
    const keys = storeKeysForCurrentCategory();
    const matches = [];
    keys.forEach((key) => {
      const entry = UDS.store.getEntryByCode(key, codeNorm);
      if (entry) matches.push({ key, entry });
    });
    if (matches.length === 0) return false;

    els.detail.innerHTML = matches
      .map(({ entry }) => dispatchEntryRenderHtml(entry))
      .join('<hr style="border-color:var(--border); margin: var(--space-5) 0;">');
    if (matches.length === 1) {
      els.detail.setAttribute("data-current-category", matches[0].key);
      els.detail.setAttribute("data-current-id", matches[0].entry.id);
    } else {
      els.detail.removeAttribute("data-current-category");
      els.detail.removeAttribute("data-current-id");
    }
    return true;
  }

  function renderLogAnalyzerPanel() {
    // すでに入力パネルが表示されている場合は再生成しない(テキストエリアの入力内容を消さないため)。
    if (!els.resultList.querySelector(".log-analyzer-input")) {
      els.resultList.innerHTML = UDS.logAnalyzer.inputPanelHtml(logInputText);
      attachLogAnalyzerEvents();
    }
    els.detail.removeAttribute("data-current-category");
    els.detail.removeAttribute("data-current-id");
    els.detail.innerHTML = logAnalysisResultHtml || LOG_PLACEHOLDER_HTML;
  }

  function attachLogAnalyzerEvents() {
    const textarea = el("log-textarea");
    const fileInput = el("log-file-input");
    textarea.addEventListener("input", () => { logInputText = textarea.value; });
    el("log-file-btn").addEventListener("click", () => fileInput.click());
    fileInput.addEventListener("change", () => {
      const file = fileInput.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        textarea.value = reader.result;
        logInputText = reader.result;
      };
      reader.readAsText(file);
      fileInput.value = "";
    });
    el("log-analyze-btn").addEventListener("click", () => {
      const parsed = UDS.logAnalyzer.parseLogText(textarea.value);
      const rows = UDS.logAnalyzer.analyze(parsed);
      logAnalysisResultHtml = UDS.logAnalyzer.renderResults(rows);
      els.detail.innerHTML = logAnalysisResultHtml;
    });
    el("log-clear-btn").addEventListener("click", () => {
      textarea.value = "";
      logInputText = "";
      logAnalysisResultHtml = "";
      els.detail.innerHTML = LOG_PLACEHOLDER_HTML;
    });
  }

  function renderResultList() {
    if (state.category === "log") {
      renderLogAnalyzerPanel();
      return;
    }
    const query = currentSearchQuery();
    const categories = entryCategoriesForKey(state.category);
    const results = UDS.searchIndex.search(query, categories);

    let decodePanelHtml = "";
    const byteTokens = UDS.frameDecoder.parseByteTokens(query);
    if (byteTokens) {
      const decoded = UDS.frameDecoder.decode(byteTokens);
      if (decoded) decodePanelHtml = UDS.frameDecoder.renderPanel(decoded);
    }

    let html = decodePanelHtml;
    if (state.category === "protocols") html += compareCardHtml();
    if (results.length === 0 && state.category !== "protocols") {
      html += `<div class="result-list__empty">該当する結果がありません</div>`;
    } else {
      html += results.map(resultCardHtml).join("");
    }
    els.resultList.innerHTML = html;

    // 詳細パネルの優先順位:
    // ①明示的な選択(チップクリック等でstate.idがセットされている) > ②完全一致コードのライブプレビュー > ③カテゴリ概要
    // 検索ボックスの内容(デコードパネル等)が残っていても、実際にナビゲーションした先(state.id)を必ず優先する。
    if (state.id) {
      renderDetailFor(state.category, state.id);
    } else if (!tryExactCodePreview(query)) {
      renderEmptyDetail();
    }
  }

  function renderEmptyDetail() {
    els.detail.removeAttribute("data-current-category");
    els.detail.removeAttribute("data-current-id");
    els.detail.innerHTML = UDS.categoryOverview.render(state.category);
  }

  function renderDetailFor(categoryKey, id) {
    if (categoryKey === "protocols" && id === "compare") {
      const kb = UDS.store.getEffectiveKB();
      els.detail.removeAttribute("data-current-category");
      els.detail.removeAttribute("data-current-id");
      els.detail.innerHTML = UDS.renderProtocol.renderComparisonTable(kb.protocols.comparisonTable);
      return;
    }
    if (categoryKey === "protocols") {
      const topicMatch = /^(.+)\/topic-(\d+)$/.exec(id);
      if (topicMatch) {
        const parentEntry = UDS.store.getEntryById("protocols", topicMatch[1]);
        if (parentEntry) {
          // 編集/削除は親プロトコルエントリに対して行う(トピック単体はdetails.topics[]の一部のため)。
          els.detail.setAttribute("data-current-category", categoryKey);
          els.detail.setAttribute("data-current-id", topicMatch[1]);
          els.detail.innerHTML = UDS.renderProtocol.renderTopicDetail(parentEntry, parseInt(topicMatch[2], 10));
          return;
        }
      }
    }
    const entry = UDS.store.getEntryById(categoryKey, id);
    if (!entry) {
      renderEmptyDetail();
      return;
    }
    els.detail.setAttribute("data-current-category", categoryKey);
    els.detail.setAttribute("data-current-id", id);
    els.detail.innerHTML = dispatchEntryRenderHtml(entry);
  }

  function initTheme() {
    const saved = localStorage.getItem("uds_theme") || "dark";
    document.documentElement.setAttribute("data-theme", saved);
    els.themeToggle.textContent = saved === "dark" ? "🌙" : "☀️";
    els.themeToggle.addEventListener("click", () => {
      const current = document.documentElement.getAttribute("data-theme");
      const next = current === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      localStorage.setItem("uds_theme", next);
      els.themeToggle.textContent = next === "dark" ? "🌙" : "☀️";
    });
  }

  function updateModeBadge() {
    const mode = UDS.store.getMode();
    els.modeBadge.textContent = mode === "server" ? "🖥 サーバーモード(書き込みはファイルに保存)" : "📄 ファイルモード(file://, ローカル保存)";
  }

  function handleRoute(categoryKey, id) {
    if (!VALID_CATEGORY_KEYS.has(categoryKey)) categoryKey = "all";
    state = { category: categoryKey, id: id || null };
    renderSidebar();
    renderResultList(); // 検索ボックスの内容に応じて detail パネルの更新も内部で行う
  }

  function onDataChanged() {
    renderSidebar();
    renderResultList();
  }

  function resolveNavTarget(navTo) {
    const [category, code] = navTo.split(":");
    const key = category.toLowerCase();
    const entry = UDS.store.getEntryByCode(key, code);
    return entry ? `#/${key}/${entry.id}` : null;
  }

  function doExport() {
    const data = UDS.store.exportJSON();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const stamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `uds-kb-export-${stamp}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    C.showToast("Export JSON をダウンロードしました", "success");
  }

  function doImportFile(file) {
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const data = JSON.parse(reader.result);
        const replace = confirm(
          "OKで「置き換え(現在のカスタムデータを破棄してこのファイルの内容にする)」、\nキャンセルで「マージ(現在のデータに追加)」します。"
        );
        await UDS.store.importJSON(data, replace ? "replace" : "merge");
        onDataChanged();
        C.showToast("Import が完了しました", "success");
      } catch (err) {
        C.showToast("Import に失敗しました: " + err.message, "error");
      }
    };
    reader.readAsText(file);
  }

  function attachEvents() {
    let searchDebounce = null;
    els.searchInput.addEventListener("input", () => {
      clearTimeout(searchDebounce);
      searchDebounce = setTimeout(renderResultList, 80);
    });

    els.sidebar.addEventListener("click", (e) => {
      const addBtn = e.target.closest('[data-action="add-entry"]');
      if (addBtn) {
        e.stopPropagation();
        UDS.adminForms.openAddModal(addBtn.dataset.category);
        return;
      }
      const item = e.target.closest(".sidebar-item");
      if (!item) return;

      // グループ行はワンクリックで開閉する(矢印専用のクリックは廃止)。
      if (item.dataset.group) {
        const groupKey = item.dataset.group;
        // ナビゲーション先を持たないグループ(例:その他)は単純にトグルするだけでよい。
        // ナビゲーション先を持つグループは、すでに表示中なら再クリックでトグル、
        // まだ表示していなければ「クリックした瞬間に子要素が隠れる」という直感に反する
        // 挙動を避けるため必ず展開してから移動する。
        const alreadyActive = item.classList.contains("is-active");
        if (item.dataset.noNav || alreadyActive) {
          if (collapsedGroups.has(groupKey)) collapsedGroups.delete(groupKey);
          else collapsedGroups.add(groupKey);
        } else {
          collapsedGroups.delete(groupKey);
        }
        saveCollapsedGroups();
      }

      if (item.dataset.noNav) {
        renderSidebar(); // ナビゲーション先を持たないグループ(例:その他)は開閉のみ反映する
        return;
      }
      if (item.dataset.id) UDS.router.navigate(`#/${item.dataset.category}/${item.dataset.id}`);
      else UDS.router.navigate(`#/${item.dataset.category}`);
    });

    els.resultList.addEventListener("click", (e) => {
      const navChip = e.target.closest("[data-nav-to]");
      if (navChip) {
        const target = resolveNavTarget(navChip.dataset.navTo);
        if (target) UDS.router.navigate(target);
        return;
      }
      const card = e.target.closest(".result-card");
      if (!card) return;
      if (card.dataset.special === "compare") {
        UDS.router.navigate("#/protocols/compare");
      } else {
        UDS.router.navigate(`#/${card.dataset.category}/${card.dataset.id}`);
      }
    });

    els.detail.addEventListener("click", (e) => {
      const navChip = e.target.closest("[data-nav-to]");
      if (navChip) {
        const target = resolveNavTarget(navChip.dataset.navTo);
        if (target) UDS.router.navigate(target);
        return;
      }
      const category = els.detail.getAttribute("data-current-category");
      const id = els.detail.getAttribute("data-current-id");
      if (!category || !id) return;
      if (e.target.closest('[data-action="edit-entry"]')) UDS.adminForms.openEditModal(category, id);
      if (e.target.closest('[data-action="delete-entry"]')) UDS.adminForms.openDeleteConfirm(category, id);
    });

    els.exportBtn.addEventListener("click", doExport);
    els.importBtn.addEventListener("click", () => els.importInput.click());
    els.importInput.addEventListener("change", () => {
      if (els.importInput.files[0]) doImportFile(els.importInput.files[0]);
      els.importInput.value = "";
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "/" && document.activeElement.tagName !== "INPUT" && document.activeElement.tagName !== "TEXTAREA") {
        e.preventDefault();
        els.searchInput.focus();
      }
      if (e.key === "Escape") {
        const backdrop = document.querySelector(".modal-backdrop");
        if (backdrop) backdrop.remove();
      }
    });

    UDS.store.onChange(onDataChanged);
  }

  async function init() {
    els = {
      sidebar: el("sidebar"),
      resultList: el("result-list"),
      detail: el("detail-panel"),
      searchInput: el("search-input"),
      modeBadge: el("mode-badge"),
      exportBtn: el("export-btn"),
      importBtn: el("import-btn"),
      importInput: el("import-input"),
      themeToggle: el("theme-toggle"),
    };
    initTheme();

    try {
      const { kb, mode, canWrite } = await UDS.dataLoader.loadKB();
      UDS.store.init(kb, mode, canWrite);
      applyDefaultCollapseStateIfNeeded();
    } catch (err) {
      els.detail.innerHTML = `<div class="app-detail__empty"><div>読み込みエラー: ${C.escapeHtml(err.message)}</div></div>`;
      return;
    }

    updateModeBadge();
    attachEvents();
    UDS.router.start();
  }

  return { init, handleRoute, onDataChanged };
})();

document.addEventListener("DOMContentLoaded", UDS.app.init);
