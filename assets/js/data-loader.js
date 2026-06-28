window.UDS = window.UDS || {};

UDS.dataLoader = (function () {
  const ARRAY_CATEGORIES = ["sid", "nrc", "did", "pid", "rid"];

  /**
   * file:// で開いている場合は <script src="data-bundle.js"> が事前にセットした
   * window.UDS_KB を使う(fetchはfile://でCORSにより失敗するため使えない)。
   * http(s):// 経由(server.py起動中)の場合は /data/*.json を直接fetchし、
   * バンドルの再生成タイミングに依存せず常に最新の内容を見られるようにする。
   */
  async function loadKB() {
    if (location.protocol === "file:") {
      if (!window.UDS_KB) {
        throw new Error("data-bundle.js が読み込まれていません。index.html を直接開いてください。");
      }
      return { kb: window.UDS_KB, mode: "file", canWrite: false };
    }

    const entries = await Promise.all(
      ARRAY_CATEGORIES.map((c) => fetch(`data/${c}.json`).then((r) => r.json()))
    );
    const protocols = await fetch("data/protocols.json").then((r) => r.json());

    const kb = { generatedAt: new Date().toISOString() };
    ARRAY_CATEGORIES.forEach((c, i) => { kb[c] = entries[i]; });
    kb.protocols = protocols;

    return { kb, mode: "server", canWrite: true };
  }

  return { loadKB, ARRAY_CATEGORIES };
})();
