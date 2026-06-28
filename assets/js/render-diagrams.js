window.UDS = window.UDS || {};

/**
 * プロトコル詳細ページ用の簡易構成図(インラインSVG)。
 * 画像ファイルを使わずSVGを直接生成することで、file://でも追加リソース無しに表示できる。
 * 正確な縮尺や配線図ではなく、トポロジ・終端・マスタ/スレーブ関係など「概念を視覚的に伝える」ための簡略図。
 */
UDS.diagrams = (function () {
  const C = UDS.common;

  function style() {
    return `<style>
      .dg-bus { stroke: var(--accent); stroke-width: 3; fill: none; }
      .dg-line { stroke: var(--border-strong); stroke-width: 2; fill: none; }
      .dg-line-dashed { stroke: var(--text-muted); stroke-width: 1.5; fill: none; stroke-dasharray: 4 3; }
      .dg-box { fill: var(--bg-elevated-2); stroke: var(--border-strong); stroke-width: 1.5; }
      .dg-box-master { fill: var(--accent-bg); stroke: var(--accent); stroke-width: 1.5; }
      .dg-res { fill: var(--bg-elevated); stroke: var(--warning); stroke-width: 1.5; }
      .dg-switch { fill: var(--accent-bg); stroke: var(--accent); stroke-width: 1.5; }
      .dg-text { fill: var(--text-primary); font-size: 13px; font-family: var(--font-sans); text-anchor: middle; }
      .dg-text-sm { fill: var(--text-muted); font-size: 11px; font-family: var(--font-sans); text-anchor: middle; }
      .dg-text-title { fill: var(--text-secondary); font-size: 12px; font-family: var(--font-sans); text-anchor: middle; }
      .dg-seg-text { fill: #051018; font-size: 12px; font-family: var(--font-sans); text-anchor: middle; font-weight: 600; }
    </style>`;
  }

  function wrap(inner, vbW, vbH, caption) {
    const captionHtml = caption
      ? `<div class="field-table__summary" style="margin-top:var(--space-2);">${C.escapeHtml(caption)}</div>`
      : "";
    return `<div style="border:1px solid var(--border); border-radius:var(--radius-md); padding:var(--space-3); background:var(--bg-elevated); margin-bottom:var(--space-3);">
      <svg viewBox="0 0 ${vbW} ${vbH}" width="100%" style="max-width:640px; display:block; margin:0 auto;" role="img">
        ${style()}
        ${inner}
      </svg>
      ${captionHtml}
    </div>`;
  }

  function nodeBox(cx, topY, label, master) {
    const w = 86, h = 34;
    return `<rect x="${cx - w / 2}" y="${topY}" width="${w}" height="${h}" rx="4" class="${master ? "dg-box-master" : "dg-box"}"/>
      <text x="${cx}" y="${topY + h / 2 + 4}" class="dg-text">${C.escapeHtml(label)}</text>`;
  }

  /** マルチドロップ・バス型(両端を抵抗で終端)。CAN/CAN FD向け。 */
  function busTerminated(label, nodes) {
    nodes = nodes || ["ECU A", "ECU B", "ECU C"];
    const busY = 86, left = 70, right = 570;
    let inner = `<text x="320" y="20" class="dg-text-title">${C.escapeHtml(label)} バス(マルチドロップ、両端を終端)</text>`;
    inner += `<line x1="${left}" y1="${busY}" x2="${right}" y2="${busY}" class="dg-bus"/>`;
    inner += `<rect x="${left - 16}" y="${busY - 18}" width="16" height="36" class="dg-res"/>
      <text x="${left - 8}" y="${busY + 32}" class="dg-text-sm">120Ω</text>`;
    inner += `<rect x="${right}" y="${busY - 18}" width="16" height="36" class="dg-res"/>
      <text x="${right + 8}" y="${busY + 32}" class="dg-text-sm">120Ω</text>`;
    const step = (right - left) / (nodes.length + 1);
    nodes.forEach((label2, i) => {
      const cx = left + step * (i + 1);
      inner += `<line x1="${cx}" y1="${busY}" x2="${cx}" y2="${busY - 32}" class="dg-line"/>`;
      inner += nodeBox(cx, busY - 66, label2);
    });
    return wrap(inner, 640, 150, `バスの両端に120Ωの終端抵抗(合計で約60Ω)を配置するのが標準。各ECUはバスに対し並列に接続される(マルチドロップ)。`);
  }

  /** マスタ・スレーブ(単線、終端抵抗の概念は使わない)。LIN/CXPI向け。 */
  function masterSlave(label, slaveCount) {
    slaveCount = slaveCount || 3;
    const busY = 86, left = 70, right = 570;
    let inner = `<text x="320" y="20" class="dg-text-title">${C.escapeHtml(label)}(シングルマスタ・マルチスレーブ)</text>`;
    inner += `<line x1="${left}" y1="${busY}" x2="${right}" y2="${busY}" class="dg-bus"/>`;
    inner += `<line x1="${left}" y1="${busY}" x2="${left}" y2="${busY - 32}" class="dg-line"/>`;
    inner += nodeBox(left, busY - 66, "マスタ", true);
    const slaveArea = right - (left + 80);
    const step = slaveArea / (slaveCount + 1);
    for (let i = 0; i < slaveCount; i++) {
      const cx = left + 80 + step * (i + 1);
      inner += `<line x1="${cx}" y1="${busY}" x2="${cx}" y2="${busY - 32}" class="dg-line"/>`;
      inner += nodeBox(cx, busY - 66, `スレーブ${i + 1}`);
    }
    return wrap(inner, 640, 150, `マスタが一方的に発話権を与え(ポーリング)、対応するスレーブだけが応答する。スレーブ同士が自発的にバスを占有することはない。`);
  }

  /** スイッチ経由のポイントツーポイント(全二重)。Ethernet向け。 */
  function switched(label) {
    const cx = 320, cy = 80;
    let inner = `<text x="320" y="20" class="dg-text-title">${C.escapeHtml(label)}(スイッチ経由のポイントツーポイント)</text>`;
    inner += `<rect x="${cx - 50}" y="${cy - 20}" width="100" height="40" rx="4" class="dg-switch"/>
      <text x="${cx}" y="${cy + 5}" class="dg-text">Switch</text>`;
    const positions = [
      { x: 110, y: 30 }, { x: 530, y: 30 }, { x: 110, y: 130 }, { x: 530, y: 130 },
    ];
    const labels = ["ECU A\n(カメラ)", "ECU B\n(ADAS)", "ECU C\n(ゲートウェイ)", "ECU D\n(テスタ)"];
    positions.forEach((p, i) => {
      inner += `<line x1="${cx}" y1="${cy}" x2="${p.x}" y2="${p.y}" class="dg-line"/>`;
      inner += nodeBox(p.x, p.y - 17, labels[i].split("\n")[0]);
    });
    return wrap(inner, 640, 170, `各ノードはスイッチに個別の専用リンク(全二重)で接続される。CAN/LINのような共有バスではなく、衝突は原理上発生しない。`);
  }

  /** CANのビットタイミング(Sync/Prop/Phase1/Phase2とサンプルポイント)。 */
  function bitTiming() {
    const y = 70, h = 36, left = 60;
    const segs = [
      { name: "Sync Seg", w: 50, color: "var(--border-strong)" },
      { name: "Prop Seg", w: 100, color: "var(--bg-elevated-2)" },
      { name: "Phase Seg 1", w: 200, color: "var(--accent-bg)" },
      { name: "Phase Seg 2", w: 150, color: "var(--bg-elevated-2)" },
    ];
    let x = left;
    let inner = `<text x="320" y="20" class="dg-text-title">1bit時間のビットタイミング構成(代表例。実際の比率はビットタイミング設定値による)</text>`;
    segs.forEach((s) => {
      inner += `<rect x="${x}" y="${y}" width="${s.w}" height="${h}" fill="${s.color}" stroke="var(--border-strong)"/>`;
      inner += `<text x="${x + s.w / 2}" y="${y + h / 2 + 4}" class="dg-text-sm">${s.name}</text>`;
      x += s.w;
    });
    const samplePointX = left + segs[0].w + segs[1].w + segs[2].w;
    inner += `<line x1="${samplePointX}" y1="${y - 14}" x2="${samplePointX}" y2="${y + h + 14}" class="dg-line-dashed"/>`;
    inner += `<text x="${samplePointX}" y="${y - 20}" class="dg-text-sm">サンプルポイント</text>`;
    return wrap(inner, 640, 120, `各ノードはエッジ検出のたびに再同期し、Phase Seg 1とPhase Seg 2の境界(サンプルポイント)でビット値を確定する。`);
  }

  function render(topologyType, label) {
    if (topologyType === "bus-terminated") return busTerminated(label);
    if (topologyType === "master-slave") return masterSlave(label);
    if (topologyType === "switched") return switched(label);
    return "";
  }

  return { render, bitTiming };
})();
