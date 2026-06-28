window.UDS = window.UDS || {};

/**
 * 自前の軽量あいまい検索。外部ライブラリ(Fuse.js等)を同梱せず、
 * code/nameEn/nameJa/description/tags に重み付けした部分一致 + 簡易タイポ許容(編集距離)で実装する。
 * データ件数が小規模(数百件規模)なので、毎回全件スキャンしても十分高速。
 */
UDS.searchIndex = (function () {
  const FIELD_WEIGHTS = { code: 5, nameEn: 4, nameJa: 4, tags: 2, description: 1 };

  function levenshtein(a, b) {
    if (a === b) return 0;
    const al = a.length, bl = b.length;
    if (al === 0) return bl;
    if (bl === 0) return al;
    const dp = new Array(bl + 1);
    for (let j = 0; j <= bl; j++) dp[j] = j;
    for (let i = 1; i <= al; i++) {
      let prev = dp[0];
      dp[0] = i;
      for (let j = 1; j <= bl; j++) {
        const tmp = dp[j];
        dp[j] = Math.min(
          dp[j] + 1,
          dp[j - 1] + 1,
          prev + (a[i - 1] === b[j - 1] ? 0 : 1)
        );
        prev = tmp;
      }
    }
    return dp[bl];
  }

  function fieldMatchScore(text, token) {
    if (!text) return 0;
    const lower = String(text).toLowerCase();
    if (lower === token) return 3;
    if (lower.startsWith(token)) return 2.5;
    if (lower.includes(token)) return 2;
    if (token.length >= 3) {
      const words = lower.split(/[\s,/()・]+/).filter(Boolean);
      const allowed = token.length <= 4 ? 1 : 2;
      for (const w of words) {
        if (Math.abs(w.length - token.length) <= allowed && levenshtein(w, token) <= allowed) {
          return 1;
        }
      }
    }
    return 0;
  }

  function codeVariants(entry) {
    const raw = (entry.code || "").toLowerCase();
    return [raw, raw.replace(/^0x/, "")];
  }

  function scoreEntry(entry, tokens) {
    let total = 0;
    for (const token of tokens) {
      let best = 0;
      for (const cv of codeVariants(entry)) {
        best = Math.max(best, fieldMatchScore(cv, token) * FIELD_WEIGHTS.code);
      }
      best = Math.max(best, fieldMatchScore(entry.nameEn, token) * FIELD_WEIGHTS.nameEn);
      best = Math.max(best, fieldMatchScore(entry.nameJa, token) * FIELD_WEIGHTS.nameJa);
      best = Math.max(best, fieldMatchScore((entry.tags || []).join(" "), token) * FIELD_WEIGHTS.tags);
      best = Math.max(best, fieldMatchScore(entry.description, token) * FIELD_WEIGHTS.description);
      if (best === 0) return 0; // すべてのトークンが一致する必要がある(AND検索)
      total += best;
    }
    return total;
  }

  function sortByCategoryThenCode(list) {
    return list.slice().sort((a, b) => {
      if (a.category !== b.category) return a.category.localeCompare(b.category);
      return a.codeInt - b.codeInt;
    });
  }

  /**
   * @param {string} query
   * @param {string[]|null} categories - nullまたは空配列なら全カテゴリ
   */
  function search(query, categories) {
    let entries = UDS.store.getAllEntriesFlat();
    if (categories && categories.length > 0) {
      const set = new Set(categories);
      entries = entries.filter((e) => set.has(e.category));
    }
    const q = (query || "").trim().toLowerCase();
    if (!q) return sortByCategoryThenCode(entries);

    const tokens = q.split(/\s+/).filter(Boolean);
    const scored = entries
      .map((e) => ({ entry: e, score: scoreEntry(e, tokens) }))
      .filter((s) => s.score > 0)
      .sort((a, b) => (b.score - a.score) || (a.entry.codeInt - b.entry.codeInt));
    return scored.map((s) => s.entry);
  }

  return { search };
})();
