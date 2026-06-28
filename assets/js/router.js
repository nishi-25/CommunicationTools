window.UDS = window.UDS || {};

/**
 * ハッシュルーティング。
 * 形式: #/<category>            -> そのカテゴリのみ表示(一覧)、詳細未選択
 *       #/<category>/<id>       -> カテゴリ + 個別エントリ詳細
 *       #/protocols/compare     -> プロトコル比較表(idの代わりに"compare"を使う特殊ケース)
 *       #/ または空              -> 全カテゴリ表示、詳細未選択
 * categoryは常に小文字(sid/nrc/did/pid/rid/protocols)。
 */
UDS.router = (function () {
  function parse() {
    const hash = location.hash.replace(/^#\/?/, "");
    const parts = hash.split("/").filter(Boolean);
    if (parts.length === 0) return { category: "all", id: null };
    if (parts.length === 1) return { category: parts[0], id: null };
    return { category: parts[0], id: parts.slice(1).join("/") };
  }

  function navigate(hash) {
    if (location.hash === hash) {
      // 同じハッシュでも再描画したい場合があるため明示的にトリガーする
      dispatch();
    } else {
      location.hash = hash;
    }
  }

  function dispatch() {
    const route = parse();
    UDS.app.handleRoute(route.category, route.id);
  }

  function start() {
    window.addEventListener("hashchange", dispatch);
    dispatch();
  }

  return { start, navigate, parse };
})();
