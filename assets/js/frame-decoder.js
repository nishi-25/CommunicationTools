window.UDS = window.UDS || {};

/**
 * 検索ボックスに複数byteの並び(例: "02 10 03" や "7F 22 33")を入力したときに、
 * それが何を意味するか解読するミニデコーダ。
 *
 * 2段階で解読を試みる:
 *  1. 生のUDSメッセージとして(byte0をSID/レスポンスSID/0x7F否定応答パターンとして解釈)
 *  2. 1で解読できなかった場合のみ、byte0をISO-TPのN_PCI(SF/FF/CF/FC)として解釈し、
 *     SFなら残りをUDSメッセージとして再解読する。
 *
 * どちらも解読できなければ null を返し、呼び出し側は通常の検索にフォールバックする。
 */
UDS.frameDecoder = (function () {
  // SID(または対応するレスポンスSID)がDID/RIDを伴う場合の、データ部の開始オフセットと種別。
  const DID_BEARING_SIDS = { "0x22": 1, "0x2E": 1, "0x24": 1, "0x2F": 1 };
  const RID_BEARING_SIDS = { "0x31": 2 };

  function parseByteTokens(input) {
    const raw = (input || "").trim();
    if (!raw) return null;
    const parts = raw.split(/[\s,]+/).filter(Boolean);
    if (parts.length < 2) return null;
    const bytes = [];
    for (const p of parts) {
      const m = /^(0x)?([0-9a-fA-F]{1,2})$/.exec(p);
      if (!m) return null;
      bytes.push(parseInt(m[2], 16));
    }
    return bytes;
  }

  function toHex(n) {
    return "0x" + n.toString(16).toUpperCase().padStart(2, "0");
  }

  function lookupSidByCode(codeHex) {
    return UDS.store.getEntryByCode("sid", codeHex);
  }
  function lookupNrcByCode(codeHex) {
    return UDS.store.getEntryByCode("nrc", codeHex);
  }
  function lookupDidByCode(codeHex) {
    return UDS.store.getEntryByCode("did", codeHex);
  }
  function lookupRidByCode(codeHex) {
    return UDS.store.getEntryByCode("rid", codeHex);
  }

  /** 生のUDSメッセージ(byte配列, 数値)を解読する。見つからなければnullを返す。 */
  function decodeUdsMessage(bytes) {
    if (bytes.length === 0) return null;
    const b0 = toHex(bytes[0]);

    // 否定応答パターン: 0x7F + 要求SID + NRC
    if (bytes[0] === 0x7f && bytes.length >= 3) {
      const sidEntry = lookupSidByCode(toHex(bytes[1]));
      const nrcEntry = lookupNrcByCode(toHex(bytes[2]));
      if (sidEntry || nrcEntry) {
        return { kind: "negativeResponse", sidEntry, nrcEntry, sidCode: toHex(bytes[1]), nrcCode: toHex(bytes[2]) };
      }
    }

    // 要求(リクエスト)パターン: byte0が既知のSID
    const reqSidEntry = lookupSidByCode(b0);
    if (reqSidEntry) {
      const extra = decodeDidOrRid(reqSidEntry.code, bytes);
      return { kind: "request", sidEntry: reqSidEntry, extra };
    }

    // 肯定応答パターン: byte0 - 0x40 が既知のSID
    if (bytes[0] >= 0x40) {
      const origSidCode = toHex(bytes[0] - 0x40);
      const sidEntry = lookupSidByCode(origSidCode);
      if (sidEntry) {
        const extra = decodeDidOrRid(sidEntry.code, bytes);
        return { kind: "positiveResponse", sidEntry, extra };
      }
    }

    return null;
  }

  function decodeDidOrRid(sidCode, bytes) {
    if (DID_BEARING_SIDS[sidCode] !== undefined) {
      const off = DID_BEARING_SIDS[sidCode];
      if (bytes.length >= off + 2) {
        const didCode = toHex(bytes[off]).replace("0x", "") + toHex(bytes[off + 1]).replace("0x", "");
        const fullCode = "0x" + didCode;
        const entry = lookupDidByCode(fullCode);
        return { type: "did", code: fullCode, entry };
      }
    }
    if (RID_BEARING_SIDS[sidCode] !== undefined) {
      const off = RID_BEARING_SIDS[sidCode];
      if (bytes.length >= off + 2) {
        const ridCode = toHex(bytes[off]).replace("0x", "") + toHex(bytes[off + 1]).replace("0x", "");
        const fullCode = "0x" + ridCode;
        const entry = lookupRidByCode(fullCode);
        return { type: "rid", code: fullCode, entry };
      }
    }
    return null;
  }

  function decodeIsoTpPci(bytes) {
    const nibble = bytes[0] >> 4;
    if (nibble === 0) {
      const length = bytes[0] & 0x0f;
      return { type: "SF", length };
    }
    if (nibble === 1 && bytes.length >= 2) {
      const length = ((bytes[0] & 0x0f) << 8) | bytes[1];
      return { type: "FF", length, headerLen: 2 };
    }
    if (nibble === 2) {
      return { type: "CF", sn: bytes[0] & 0x0f };
    }
    if (nibble === 3) {
      const fs = bytes[0] & 0x0f;
      const fsLabel = fs === 0 ? "Continue To Send(CTS)" : fs === 1 ? "Wait" : fs === 2 ? "Overflow/Abort" : `予約(${fs})`;
      return { type: "FC", fs, fsLabel, bs: bytes[1], stMin: bytes[2] };
    }
    return null;
  }

  /**
   * @param {number[]} bytes
   * @returns {object|null} 解読結果。見つからなければnull(呼び出し側は通常検索にフォールバック)。
   */
  function decode(bytes) {
    // 注意: First Frameの先頭nibble(0x1)は、0x10/0x11/0x14/0x19等の実在するSIDの値と衝突する
    // (例: SID 0x10そのものとFF PCI "0x10 0x0F..."は先頭byteが同じ)。
    // classic CANの1フレーム分(8byte)かつ、PCIとして読んだ長さが7byteを超えて初めて
    // FFとして意味が成立する(7byte以下ならSFで送れるのでFFを使う理由がない)場合に限り、
    // 生SIDとしての解釈より先にFrame Frameとして優先的に解釈する。
    if (bytes.length === 8 && bytes[0] >> 4 === 1) {
      const ffLen = ((bytes[0] & 0x0f) << 8) | bytes[1];
      if (ffLen > 7) {
        const partial = decodeUdsMessage(bytes.slice(2));
        return { layer: "isotp-ff", pci: { type: "FF", length: ffLen, headerLen: 2 }, result: partial, bytes };
      }
    }

    const raw = decodeUdsMessage(bytes);
    if (raw) return { layer: "raw", result: raw, bytes };

    const pci = decodeIsoTpPci(bytes);
    if (!pci) return null;

    if (pci.type === "SF" && bytes.length - 1 === pci.length) {
      const inner = decodeUdsMessage(bytes.slice(1));
      if (inner) return { layer: "isotp-sf", pci, result: inner, bytes };
      return { layer: "isotp-sf-unknown", pci, bytes };
    }
    if (pci.type === "FF" && bytes.length > 2) {
      // FFのデータ部の先頭はUDSメッセージの先頭と一致するため、SIDだけは判定できる。
      const partial = decodeUdsMessage(bytes.slice(2));
      return { layer: "isotp-ff", pci, result: partial, bytes };
    }
    if (pci.type === "CF" || pci.type === "FC") {
      return { layer: "isotp-" + pci.type.toLowerCase(), pci, bytes };
    }
    return null;
  }

  function entryChip(entry, fallbackCode, categoryLabel) {
    const C = UDS.common;
    if (!entry) return C.chipHtml(`${fallbackCode}(${categoryLabel}未登録)`, {});
    return C.chipHtml(`${entry.code} ${entry.nameEn}`, { link: true, navTo: `${entry.category}:${entry.code}` });
  }

  function renderUdsResultHtml(result) {
    const C = UDS.common;
    if (result.kind === "negativeResponse") {
      return `<p>否定応答(Negative Response): <code>0x7F</code> + 要求SID + NRC というパターンに一致しました。</p>
        <p>${entryChip(result.sidEntry, result.sidCode, "SID")} の要求が
        ${entryChip(result.nrcEntry, result.nrcCode, "NRC")} で拒否された、という意味になります。</p>`;
    }
    if (result.kind === "request" || result.kind === "positiveResponse") {
      const dirLabel = result.kind === "request" ? "リクエスト(テスタ→ECU)" : "ポジティブレスポンス(ECU→テスタ)";
      let extraHtml = "";
      if (result.extra) {
        const label = result.extra.type === "did" ? "DID" : "RID";
        extraHtml = `<p>${label}: ${entryChip(result.extra.entry, result.extra.code, label)}</p>`;
      }
      return `<p>${C.escapeHtml(dirLabel)}と解釈しました: ${entryChip(result.sidEntry, result.sidEntry.code, "SID")}</p>${extraHtml}`;
    }
    return "";
  }

  /** decode()の結果をHTMLに変換する。検索結果リストの上部に表示される。 */
  function renderPanel(decoded) {
    const C = UDS.common;
    let title = "";
    let body = "";

    if (decoded.layer === "raw") {
      title = "UDSメッセージとして解読";
      body = renderUdsResultHtml(decoded.result);
    } else if (decoded.layer === "isotp-sf") {
      title = `ISO-TP Single Frame(長さ${decoded.pci.length}byte)として解読`;
      body =
        `<p>先頭byte <code>${C.escapeHtml(toHex(decoded.bytes[0]))}</code> はISO-TPのN_PCI(Single Frame, 長さ${decoded.pci.length}byte)です。
         残りのbyteをUDSメッセージとして解読しました。</p>` + renderUdsResultHtml(decoded.result);
    } else if (decoded.layer === "isotp-sf-unknown") {
      title = `ISO-TP Single Frame(長さ${decoded.pci.length}byte)`;
      body = `<p>先頭byteはISO-TPのSingle Frame PCIに見えますが、続くUDSメッセージは既知のSID/NRCパターンに一致しませんでした。</p>`;
    } else if (decoded.layer === "isotp-ff") {
      title = `ISO-TP First Frame(全長${decoded.pci.length}byte)`;
      body =
        `<p>これはUDSメッセージ全体(${decoded.pci.length}byte)の先頭部分(First Frame)です。
         実際の通信では、この後 Flow Control → Consecutive Frame が続きます。</p>` +
        (decoded.result ? renderUdsResultHtml(decoded.result) : "<p>先頭部分からSID/応答パターンを判別できませんでした。</p>");
    } else if (decoded.layer === "isotp-cf") {
      title = `ISO-TP Consecutive Frame(SN=${decoded.pci.sn})`;
      body = `<p>マルチフレーム伝送の続きを示すフレームです(シーケンス番号=${decoded.pci.sn})。単独ではUDSの内容までは分かりません。先行するFirst Frame・他のConsecutive Frameと組み合わせて解釈してください。</p>`;
    } else if (decoded.layer === "isotp-fc") {
      title = `ISO-TP Flow Control(${decoded.pci.fsLabel})`;
      body = `<p>受信側が送信側に「続きを送ってよいか」を伝えるフレームです。</p>
        <table class="field-table"><tbody>
          <tr><td>Flow Status</td><td>${C.escapeHtml(decoded.pci.fsLabel)}</td></tr>
          <tr><td>BlockSize</td><td class="is-mono">${C.escapeHtml(toHex(decoded.pci.bs))}(0=残り全部を続けて送信可)</td></tr>
          <tr><td>STmin</td><td class="is-mono">${C.escapeHtml(toHex(decoded.pci.stMin))}(フレーム間の最小送信間隔)</td></tr>
        </tbody></table>`;
    } else {
      return "";
    }

    return `<div class="decode-panel">
      <div class="decode-panel__title">🔎 ${C.escapeHtml(title)}</div>
      <div class="decode-panel__body">${body}</div>
    </div>`;
  }

  return { parseByteTokens, decode, decodeUdsMessage, decodeIsoTpPci, toHex, renderPanel, renderUdsResultHtml };
})();
