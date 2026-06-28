window.UDS = window.UDS || {};

/**
 * 計測データ(CANログ等)を読み込み、ISO-TP(SF/FF/CF/FC)を解釈してUDSメッセージとして
 * 一括解読する機能。検索ボックスのフレームデコーダ(frame-decoder.js)は1行分の曖昧な
 * バイト列を「推測」するのに対し、ここでは各行が実際の1個のCANフレームであることが
 * 分かっている前提でN_PCIニブルを直接判定するため、推測のロジック(decode())は使わず
 * decodeUdsMessage()を直接呼ぶ(0x10/0x11等とFFの衝突を考慮する必要がないため、より正確)。
 *
 * 対応する入力形式(1行に1フレーム):
 *  - candump形式:        (1700000000.123456) can0 7E8#0210030000000000
 *  - candump拡張形式:     can0  7E8   [8]  02 10 03 00 00 00 00 00
 *  - ID#DATA:             7E8#0210030000000000
 *  - ID + 空白区切りbyte:  7E8 02 10 03 00 00 00 00 00
 *  - CSV:                 1700000000.0,7E8,02 10 03 00 00 00 00 00
 *  - 生byte列のみ(ID無し): 02 10 03
 * 認識できない行はスキップし、結果の「未解読行」に列挙する(処理は継続する)。
 */
UDS.logAnalyzer = (function () {
  const C = UDS.common;

  function hexPairsToBytes(hex) {
    hex = (hex || "").replace(/\s+/g, "");
    const bytes = [];
    for (let i = 0; i + 1 < hex.length + 1 && i < hex.length; i += 2) {
      const pair = hex.substr(i, 2);
      if (!/^[0-9A-Fa-f]{2}$/.test(pair)) continue;
      bytes.push(parseInt(pair, 16));
    }
    return bytes;
  }

  function spaceHexToBytes(text) {
    return (text || "")
      .split(/\s+/)
      .filter(Boolean)
      .filter((t) => /^[0-9A-Fa-f]{1,2}$/.test(t))
      .map((t) => parseInt(t, 16));
  }

  function looksLikeTimestamp(token) {
    return /^\d+(\.\d+)?$/.test(token);
  }

  /** 1行を {timestamp, iface, id, bytes} に変換する。認識できなければnullを返す。 */
  function parseLine(rawLine) {
    const line = (rawLine || "").trim();
    if (!line || line.startsWith("#") || line.startsWith(";") || line.startsWith("//")) return null;

    // candump: (timestamp) iface ID#DATA
    let m = /^\(([\d.]+)\)\s+(\S+)\s+([0-9A-Fa-f]{1,8})#([0-9A-Fa-f]*)$/.exec(line);
    if (m) return { timestamp: m[1], iface: m[2], id: m[3].toUpperCase(), bytes: hexPairsToBytes(m[4]) };

    // candump拡張形式: iface ID [DLC] B0 B1 B2...
    m = /^(\S+)\s+([0-9A-Fa-f]{1,8})\s+\[(\d+)\]\s*([0-9A-Fa-f\s]*)$/.exec(line);
    if (m) return { timestamp: null, iface: m[1], id: m[2].toUpperCase(), bytes: spaceHexToBytes(m[4]) };

    // ID#DATA(タイムスタンプ/iface無し)
    m = /^([0-9A-Fa-f]{1,8})#([0-9A-Fa-f]*)$/.exec(line);
    if (m) return { timestamp: null, iface: null, id: m[1].toUpperCase(), bytes: hexPairsToBytes(m[2]) };

    // CSV: time,id,data...
    if (line.includes(",")) {
      const parts = line.split(",").map((s) => s.trim()).filter((s) => s !== "");
      if (parts.length >= 2 && looksLikeTimestamp(parts[0]) && /^(0x)?[0-9A-Fa-f]{1,8}$/.test(parts[1])) {
        const idTok = parts[1].replace(/^0x/i, "");
        const rest = parts.slice(2);
        let bytes;
        if (rest.length === 1 && /^[0-9A-Fa-f]+$/.test(rest[0]) && rest[0].length > 2) {
          bytes = hexPairsToBytes(rest[0]);
        } else {
          bytes = rest.filter((t) => /^(0x)?[0-9A-Fa-f]{1,2}$/.test(t)).map((t) => parseInt(t.replace(/^0x/i, ""), 16));
        }
        return { timestamp: parts[0], iface: null, id: idTok.toUpperCase(), bytes };
      }
    }

    const tokens = line.split(/[\s,]+/).filter(Boolean);

    // ID + 空白区切りbyte("7E8 02 10 03 ..."): IDは3〜8桁の16進とみなす(短い2桁は誤判定しやすいため除外)
    if (tokens.length >= 2) {
      const idTok = tokens[0].replace(/^0x/i, "");
      if (/^[0-9A-Fa-f]{3,8}$/.test(idTok) && tokens.slice(1).every((t) => /^(0x)?[0-9A-Fa-f]{1,2}$/.test(t))) {
        return { timestamp: null, iface: null, id: idTok.toUpperCase(), bytes: tokens.slice(1).map((t) => parseInt(t.replace(/^0x/i, ""), 16)) };
      }
    }

    // 生byte列のみ(IDなし)
    if (tokens.length >= 1 && tokens.every((t) => /^(0x)?[0-9A-Fa-f]{1,2}$/.test(t))) {
      return { timestamp: null, iface: null, id: null, bytes: tokens.map((t) => parseInt(t.replace(/^0x/i, ""), 16)) };
    }

    return null;
  }

  function parseLogText(text) {
    const lines = (text || "").split(/\r?\n/);
    return lines.map((raw, i) => ({ lineNumber: i + 1, raw, parsed: parseLine(raw) }));
  }

  /**
   * パース済みの行配列を解析し、ISO-TPのFF+CFをCAN IDごとに結合してUDSメッセージへ
   * 再構成する。各行は {type, ...} の結果に変換される。
   */
  function analyze(parsedLines) {
    const pending = {}; // CAN ID(文字列) -> 結合中のFF/CF状態
    const rows = [];

    parsedLines.forEach((entry) => {
      const { lineNumber, raw, parsed } = entry;
      if (!raw.trim()) return; // 完全な空行は結果に出さない
      if (!parsed) {
        rows.push({ type: "unrecognized", lineNumber, raw });
        return;
      }
      const { id, bytes, timestamp, iface } = parsed;
      if (!bytes || bytes.length === 0) {
        rows.push({ type: "empty-frame", lineNumber, raw, id, timestamp, iface });
        return;
      }
      const key = id || "(no-id)";
      const nibble = bytes[0] >> 4;

      if (nibble === 0) {
        const len = bytes[0] & 0x0f;
        const payload = bytes.slice(1, 1 + len);
        const decoded = UDS.frameDecoder.decodeUdsMessage(payload);
        rows.push({ type: "message", lineNumber, raw, id, timestamp, iface, frameType: "SF", payload, decoded });
        return;
      }
      if (nibble === 1) {
        const totalLen = ((bytes[0] & 0x0f) << 8) | bytes[1];
        pending[key] = { totalLen, buffer: bytes.slice(2), expectedSN: 1, startLine: lineNumber, frameCount: 1 };
        rows.push({ type: "ff-start", lineNumber, raw, id, timestamp, iface, totalLen });
        return;
      }
      if (nibble === 2) {
        const sn = bytes[0] & 0x0f;
        const p = pending[key];
        if (!p) {
          rows.push({ type: "cf-orphan", lineNumber, raw, id, timestamp, iface, sn });
          return;
        }
        const snOk = sn === p.expectedSN;
        p.buffer = p.buffer.concat(bytes.slice(1));
        p.expectedSN = (p.expectedSN % 15) + 1;
        p.frameCount += 1;
        if (p.buffer.length >= p.totalLen) {
          const payload = p.buffer.slice(0, p.totalLen);
          const decoded = UDS.frameDecoder.decodeUdsMessage(payload);
          rows.push({
            type: "message", lineNumber, raw, id, timestamp, iface, frameType: "FF+CF",
            payload, decoded, reassembledFromLine: p.startLine, frameCount: p.frameCount, snOk,
          });
          delete pending[key];
        } else {
          rows.push({ type: "cf-progress", lineNumber, raw, id, timestamp, iface, sn, snOk });
        }
        return;
      }
      if (nibble === 3) {
        const fs = bytes[0] & 0x0f;
        rows.push({ type: "fc", lineNumber, raw, id, timestamp, iface, fs, bs: bytes[1], stMin: bytes[2] });
        return;
      }
      rows.push({ type: "unrecognized", lineNumber, raw, id, timestamp, iface });
    });

    Object.keys(pending).forEach((key) => {
      rows.push({ type: "incomplete", lineNumber: pending[key].startLine, id: key === "(no-id)" ? null : key, totalLen: pending[key].totalLen, gotBytes: pending[key].buffer.length });
    });

    return rows;
  }

  function frameRowHtml(row) {
    const idLabel = row.id ? `<span class="is-mono">${C.escapeHtml(row.id)}</span>` : "<span style=\"color:var(--text-muted);\">(ID不明)</span>";
    const tsLabel = row.timestamp ? C.escapeHtml(row.timestamp) : "";
    let kindLabel, kindClass;
    switch (row.type) {
      case "message": kindLabel = row.frameType === "FF+CF" ? `結合済みメッセージ(${row.frameCount}フレーム)` : "Single Frame"; kindClass = "badge--accent"; break;
      case "ff-start": kindLabel = `First Frame(全長${row.totalLen}byte)`; kindClass = ""; break;
      case "cf-progress": kindLabel = `Consecutive Frame(SN=${row.sn}${row.snOk === false ? " ※SN不一致" : ""})`; kindClass = row.snOk === false ? "badge--illustrative" : ""; break;
      case "cf-orphan": kindLabel = "Consecutive Frame(対応するFirst Frameなし)"; kindClass = "badge--illustrative"; break;
      case "fc": kindLabel = "Flow Control"; kindClass = ""; break;
      case "incomplete": kindLabel = `未完結のマルチフレーム(${row.gotBytes}/${row.totalLen}byte受信)`; kindClass = "badge--illustrative"; break;
      case "empty-frame": kindLabel = "データ長0"; kindClass = ""; break;
      case "unrecognized": default: kindLabel = "未認識の行"; kindClass = "badge--illustrative"; break;
    }
    return `<tr>
      <td class="is-mono">${row.lineNumber}</td>
      <td class="is-mono">${tsLabel}</td>
      <td>${idLabel}</td>
      <td class="is-mono" style="white-space:normal; word-break:break-all;">${C.escapeHtml(row.raw || "")}</td>
      <td>${C.badgeHtml(kindLabel, kindClass || undefined)}</td>
    </tr>`;
  }

  function messageCardHtml(row) {
    const idLabel = row.id ? `CAN ID ${C.escapeHtml(row.id)}` : "ID不明";
    const sourceLabel = row.frameType === "FF+CF"
      ? `${row.lineNumber}行目から${row.frameCount}フレームを結合(開始: ${row.reassembledFromLine}行目)`
      : `${row.lineNumber}行目(Single Frame)`;
    const payloadStrip = C.byteStripHtml((row.payload || []).map((b) => UDS.frameDecoder.toHex(b)), []);
    const decodedHtml = row.decoded
      ? UDS.frameDecoder.renderUdsResultHtml(row.decoded)
      : `<p style="color:var(--text-muted);">既知のSID/NRC/応答パターンに一致しませんでした。</p>`;
    return `<div class="example-card">
      <div class="example-card__title">${idLabel} <span style="color:var(--text-muted); font-weight:400; font-size:var(--font-size-sm);">(${sourceLabel})</span></div>
      ${payloadStrip}
      ${decodedHtml}
    </div>`;
  }

  function renderResults(rows) {
    const messages = rows.filter((r) => r.type === "message");
    const issues = rows.filter((r) => ["unrecognized", "cf-orphan", "incomplete"].includes(r.type));
    const summary = `
      <div class="callout" style="margin-bottom: var(--space-4);">
        ${rows.length}行を処理し、${messages.length}件のUDSメッセージを解読しました
        ${issues.length > 0 ? `(うち${issues.length}行は未認識/不完全でした)` : ""}。
      </div>
    `;
    const messagesHtml = messages.length > 0
      ? messages.map(messageCardHtml).join("")
      : `<p style="color:var(--text-muted);">解読できたUDSメッセージはありませんでした。対応形式を確認してください。</p>`;

    const framesTable = `
      <table class="field-table">
        <thead><tr><th>行</th><th>時刻</th><th>CAN ID</th><th>生データ</th><th>種別</th></tr></thead>
        <tbody>${rows.map(frameRowHtml).join("")}</tbody>
      </table>
    `;

    return `
      ${summary}
      <div class="detail-section">
        <div class="detail-section__title">解読されたUDSメッセージ</div>
        <div class="detail-section__body">${messagesHtml}</div>
      </div>
      <div class="detail-section">
        <div class="detail-section__title">生フレーム一覧</div>
        <div class="detail-section__body">${framesTable}</div>
      </div>
    `;
  }

  function inputPanelHtml(initialText) {
    return `
      <div class="log-analyzer-input">
        <div class="field-table__summary">計測データ(CANログ等)を貼り付け、またはファイルを選択してください。</div>
        <textarea id="log-textarea" rows="14" placeholder="例:
(1700000000.123456) can0 7E0#0210030000000000
(1700000000.130012) can0 7E8#0359020059

または: 7E0 02 10 03
または: 02 10 03 (IDなし、生byte列のみ)">${C.escapeHtml(initialText || "")}</textarea>
        <div style="display:flex; gap:8px; margin-top:var(--space-2); flex-wrap:wrap;">
          <input type="file" id="log-file-input" accept=".txt,.log,.csv,.asc,.trc" hidden>
          <button type="button" class="btn" id="log-file-btn">ファイルを選択</button>
          <button type="button" class="btn btn--primary" id="log-analyze-btn">解析する</button>
          <button type="button" class="btn" id="log-clear-btn">クリア</button>
        </div>
        <div class="field-table__summary" style="margin-top:var(--space-3);">
          対応形式: <code>candump</code>形式(<code>(時刻) iface ID#DATA</code>)/ <code>ID#DATA</code> /
          <code>ID B0 B1 ...</code> / CSV(<code>時刻,ID,データ</code>)/ 生byte列のみ。
          複数フレームにわたるISO-TP(First Frame + Consecutive Frame)は同じCAN IDごとに自動で結合してから解読します。
        </div>
      </div>
    `;
  }

  return { parseLine, parseLogText, analyze, renderResults, inputPanelHtml };
})();
