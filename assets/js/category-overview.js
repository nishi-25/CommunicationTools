window.UDS = window.UDS || {};

/**
 * カテゴリ単体では分かりにくい「そもそもSID/DID/PID/RIDとは何か」という概念レベルの説明。
 * 個々のコードのdescriptionとは別に、カテゴリを選んだ(でも個別エントリは未選択の)時に表示する。
 * PIDのみ、OBD-II Mode(Service)一覧という固定の参照表を併せて持つ
 * (SAE J1979で10個のModeが規定された固定リストであり、ユーザーが追加/削除するデータではないため
 * data/*.json には入れず、説明文の一部としてここに直接書いている)。
 */
UDS.categoryOverview = (function () {
  const C = UDS.common;

  const OBD_MODE_ROWS = [
    ["01", "現在のデータ(Show current data)", "本アプリで収録しているモード。エンジン回転数・車速・水温など走行中のライブデータを読む。"],
    ["02", "フリーズフレームデータ", "DTC発生時点のセンサ値のスナップショットを読む。PID構成はMode01とほぼ同じ。"],
    ["03", "保存DTCの読み出し", "確定(confirmed)しているDTCの一覧を読む。"],
    ["04", "DTC/MILのクリア", "故障コードと関連データを消去する。"],
    ["05", "O2センサモニタ結果(非CAN)", "CANより前の世代の車両向け。CAN車両ではMode06を使う。"],
    ["06", "オンボードモニタ結果(CAN)", "CAN車両でのO2センサ等の自己診断テスト結果を読む。"],
    ["07", "ペンディングDTCの読み出し", "確定前(pending)のDTC一覧を読む。"],
    ["08", "制御操作の実行", "車両側コンポーネントの制御要求(例: エバポシステムテスト起動)。"],
    ["09", "車両情報の読み出し", "VINやキャリブレーションIDなど車両情報を読む(UDSのDIDに近い位置づけ)。"],
    ["0A", "パーマネントDTCの読み出し", "クリアしても消えないパーマネントDTCの一覧を読む。"],
  ];

  function obdModeTableHtml() {
    const rows = OBD_MODE_ROWS.map(
      ([mode, name, note]) =>
        `<tr><td class="is-mono">Mode ${C.escapeHtml(mode)}</td><td>${C.escapeHtml(name)}</td><td>${C.escapeHtml(note)}</td></tr>`
    ).join("");
    return `<table class="field-table">
      <thead><tr><th>Mode</th><th>名称</th><th>説明</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>`;
  }

  const OVERVIEW = {
    all: {
      title: "UDS Knowledge Base",
      lead: "ISO 14229(UDS)の診断通信と、車載通信プロトコルのリファレンスです。左のナビゲータは「UDS通信」(SID/NRC/DID/PID/RID)と「通信プロトコル」(CAN/CAN FD/LIN/CXPI/Ethernet)の2グループに分かれています。",
      sections: [
        [
          "使い方",
          `<p>各グループの見出し(「UDS通信」「通信プロトコル」)をクリックすると配下をまとめた一覧、
           その下の個別項目(SID、CAN など)をクリックするとそのカテゴリ単体の説明や詳細に絞り込まれます。
           検索ボックスにコード・名称を入力すれば、グループを問わず横断的に探せます。</p>`,
        ],
      ],
    },
    uds: {
      title: "UDS通信 (SID / NRC / DID / PID / RID)",
      lead: "UDS(ISO 14229)診断のアプリケーション層で使われる識別子・コード群です。通信プロトコル(CAN等)とは別の階層の概念です。",
      sections: [
        [
          "全体の関係",
          `<p><b>SID</b>(どの操作をするか)を指定して要求し、操作対象として <b>DID</b>(データ)・
           <b>RID</b>(ルーチン)・メモリアドレス等を渡します。要求が拒否されると、SIDに対応する
           <b>NRC</b>(否定応答コード)が <code>0x7F + SID + NRC</code> の形式で返ります。
           <b>PID</b> はUDSではなくOBD-II(SAE J1979)という別規格の識別子ですが、考え方はDIDに近いため
           このグループに含めています。</p>`,
        ],
        [
          "なぜNRCがこのグループにあるか",
          `<p>NRCはCANやLINのような通信プロトコル(物理層/データリンク層)とは無関係で、あくまでUDSの
           SID要求が失敗したときに返るアプリケーション層のコードです。そのため「通信プロトコル」ではなく
           「UDS通信」グループに分類しています。</p>`,
        ],
        [
          "CAN上でのフレーム分割(ISO-TP / ISO 15765-2)",
          `<p>このアプリの実行例で示しているバイト列(例: SID 0x10の要求 <code>10 03</code>)は、あくまで
           <b>UDSメッセージそのもの(ISO 14229が規定する範囲)</b> です。実際にCAN上を流れる1フレームの
           データには、これに加えて<b>ISO 15765-2(ISO-TP)のN_PCI(1byteのヘッダ)</b>が先頭に付きます。
           例えば <code>10 03</code>(2byte)をCAN上に送る場合、実際のCANフレームのデータは
           <code>02 10 03</code>(+パディング)になります。先頭の <code>0x02</code> が
           「シングルフレーム、UDSデータ長=2byte」を示すISO-TPヘッダです。</p>
           <p>classic CAN(8byteフレーム)では1byteをこのヘッダに使うため、UDSメッセージが
           <b>7byte以下ならシングルフレーム(SF)</b> 1個で収まりますが、<b>8byte以上</b>になると
           複数フレームに分割する必要があります。この分割の仕組みがISO-TPです。</p>`,
        ],
        [
          "ISO-TPのフレーム種別とN_PCIバイトの符号化",
          `<table class="field-table">
            <thead><tr><th>種別</th><th>先頭byte(N_PCI)</th><th>用途</th></tr></thead>
            <tbody>
              <tr><td class="is-mono">SF (Single Frame)</td><td class="is-mono">0x0L</td><td>Lはデータ長(0〜7)。UDSメッセージが7byte以下のとき、1フレームで送る。</td></tr>
              <tr><td class="is-mono">FF (First Frame)</td><td class="is-mono">0x1X 0xYY</td><td>全体の長さが8byte以上のとき最初に送るフレーム。2byteで全長(12bit、X=上位4bit, YY=下位8bit)を示し、続けて先頭6byteのデータを送る。</td></tr>
              <tr><td class="is-mono">CF (Consecutive Frame)</td><td class="is-mono">0x2N</td><td>FFに続けて残りのデータを7byteずつ送る。Nは1から始まり16ごとに0に戻る連番(シーケンス番号)。</td></tr>
              <tr><td class="is-mono">FC (Flow Control)</td><td class="is-mono">0x3S</td><td><b>受信側</b>がFFを受け取った直後に返す。S=0(Continue To Send/CTS)が最も一般的で、続く2byteにBlockSize・STmin(送信間隔)を指定する。代表例: <code>30 00 00</code>。</td></tr>
            </tbody>
          </table>
          <p>つまり「複数フレームに分かれるデータを受け取ったら <code>0x30</code>(Flow Control / CTS)を送って
           続きの送信を許可する」必要があり、これがISO-TPマルチフレーム通信の必須手順です。
           送信側はFCを受け取るまで2フレーム目以降(CF)を送ってはいけません。</p>`,
        ],
        [
          "マルチフレームの具体例(CF/FCのやり取り)",
          `<p>例えば15byteのレスポンス(SID 0x19で複数DTCを返す場合など)は次のように分割されます。</p>
           <p>① ECU→テスタ: <code>10 0F ...(先頭6byte)</code>(FF, 全長15byte)<br>
           ② テスタ→ECU: <code>30 00 00</code>(FC, CTS・BS=0・STmin=0)<br>
           ③ ECU→テスタ: <code>21 ...(7byte)</code>(CF #1)<br>
           ④ ECU→テスタ: <code>22 ...(残り2byte)</code>(CF #2)</p>
           <p>具体的なバイト値はSID 0x19の実行例(複数DTCのケース)に掲載しています。</p>`,
        ],
        [
          "アドレッシング(CAN IDとの関係)",
          `<p>ISO-TPのSF/FF/CF/FCはあくまでCANフレームの<b>データ部</b>の話で、どのCAN IDで送るかは別途
           アドレッシング方式で決まります。代表的にはテスタ→ECUは個別の物理アドレス(例: <code>0x7E0</code>)、
           ECU→テスタはそれに対応する応答ID(例: <code>0x7E8</code>)を使う物理アドレッシングと、
           複数ECUに一斉送信する機能アドレッシング(例: <code>0x7DF</code>)があります(SAE J1979 / ISO 15765-4)。</p>`,
        ],
        [
          "DoIP/K-Lineでは事情が異なる",
          `<p>このフレーム分割が必要なのはCAN(8byteフレーム)特有の事情です。Ethernet経由のDoIP(ISO 13400)は
           TCP/IPが大きなデータのセグメント化を担うため、ISO-TPのようなSF/FF/CF/FCの仕組みは不要です。
           K-Line(ISO 14230, ISO 9141)はバイト単位の可変長フレームを使うため分割方式が異なります。</p>`,
        ],
      ],
    },
    sid: {
      title: "SID (Service Identifier) とは",
      lead: "UDS診断リクエストの先頭1byteで、「どの診断サービスを呼び出すか」を表す識別子です。",
      sections: [
        [
          "応答との関係",
          `<p>肯定応答(成功)時は <code>SID + 0x40</code> が応答の先頭byteになります(例: 要求 <code>0x22</code> →
           応答 <code>0x62</code>)。失敗時は <code>0x7F + 要求SID + NRC</code> の形式で否定応答が返ります。</p>`,
        ],
        [
          "サブファンクション",
          `<p>0x10(セッション制御)や0x31(ルーチン制御)など一部のSIDは、2byle目に「サブファンクション」を持ち、
           同じSIDの中でさらに細かい動作(例: どのセッションに切り替えるか)を指定します。</p>`,
        ],
        [
          "収録範囲",
          "<p>ISO 14229-1で標準化されている26個のSIDをすべて収録しています。</p>",
        ],
      ],
    },
    nrc: {
      title: "NRC (Negative Response Code) とは",
      lead: "UDS要求が失敗したときに、その理由を表す1byteのコードです。",
      sections: [
        [
          "応答フォーマット",
          `<p>否定応答は常に <code>0x7F + 要求SID + NRC</code> の3byte形式です。例えばDID読み出し(0x22)が
           セキュリティ未解除で失敗すると <code>0x7F 0x22 0x33</code>(securityAccessDenied)が返ります。</p>`,
        ],
        [
          "RCR-RP(0x78)について",
          `<p>NRC <code>0x78</code> は厳密には「失敗」ではなく、「処理に時間がかかるので少し待って」という
           中間応答です。最終的には肯定応答か別のNRCが続けて返ります。</p>`,
        ],
        ["収録範囲", "<p>ISO 14229-1で標準化されている33個のNRCをすべて収録しています。</p>"],
      ],
    },
    did: {
      title: "DID (Data Identifier) とは",
      lead: "UDSのSID 0x22(ReadDataByIdentifier)やSID 0x2E(WriteDataByIdentifier)で「何を読み書きするか」を指定する2byteの識別子です。VIN、ソフトウェアバージョン、センサ値など様々な値に割り当てられます。",
      sections: [
        [
          "番号の範囲",
          `<p>ISO 14229-1が標準化しているのは主に <code>0xF180〜0xF1EF</code> 付近の「識別情報系」DIDです。
           それ以外の多くの範囲(例: 0x0100台など)はOEM/ECUメーカーが独自に割り当てる実装依存の領域で、
           車種・ECUごとに意味が異なります。</p>`,
        ],
        [
          "収録範囲",
          `<p>標準範囲の代表的な26件(VIN、ECUシリアル番号、ソフトウェア識別情報など)を収録しています。
           OEM独自のDIDは「+」から自分で追加していくことを想定しています。</p>`,
        ],
      ],
    },
    pid: {
      title: "PID (Parameter ID) とは",
      lead: "OBD-II(SAE J1979 / ISO 15031)で使われるパラメータ識別子です。UDS(ISO 14229)とは別の規格ですが、考え方はDIDに近いです。",
      sections: [
        [
          "Mode(Service)という単位",
          `<p>OBD-IIには「Mode」という上位区分があり、どのModeで要求するかによって使えるPIDの集合や意味が
           変わります。Modeは要求メッセージの1byte目(例: <code>0x01</code>)に相当し、UDSのSIDに近い役割です。</p>
           ${obdModeTableHtml()}`,
        ],
        [
          "収録範囲",
          `<p>最も利用頻度が高い <b>Mode 01(現在のデータ)</b> のPID 22件を収録しています。応答は
           <code>0x41 + PID + データ</code>(要求 <code>0x01</code> への応答は <code>0x01+0x40=0x41</code>)という
           形式です。Mode 02以降のPIDは現在未収録ですが、「+」から同じ形式で追加できます。</p>`,
        ],
      ],
    },
    rid: {
      title: "RID (Routine Identifier) とは",
      lead: "UDSのSID 0x31(RoutineControl)で「どの定型処理(ルーチン)を実行するか」を指定する2byteの識別子です。",
      sections: [
        [
          "ISO非標準であること",
          `<p>ISO 14229-1はRIDの値そのものを標準化していません。メモリ消去や書き込み前提条件チェックなど、
           リプログラミング手順でよく使われる番号付けの慣習はありますが、実際の値はOEM/ECUごとに異なります。
           本アプリのRIDエントリには「OEM例(ISO非標準)」バッジを付けて区別しています。</p>`,
        ],
        [
          "収録範囲",
          "<p>よく見られる実装例として7件を収録しています。自分の環境のRIDを「+」から追加してください。</p>",
        ],
      ],
    },
    protocols: {
      title: "通信プロトコルについて",
      lead: "CAN・CAN FD・LIN・CXPI・Ethernetは、UDSメッセージを実際に運ぶ物理層/データリンク層の通信方式です。",
      sections: [
        [
          "UDSとの関係",
          `<p>SID/NRC/DID等のUDSメッセージは、これらの通信プロトコル + トランスポートプロトコル
           (CAN上であればISO 15765 / ISO-TPなど)を介して送受信されます。プロトコルが変わっても
           UDSのメッセージ内容(SID/DIDの意味など)自体は基本的に同じです。</p>`,
        ],
        [
          "収録範囲",
          "<p>5つの代表的なプロトコルのフレーム構造・速度・用途と、比較表を収録しています。一覧下部の「比較表を見る」から横並びで確認できます。</p>",
        ],
      ],
    },
  };

  function render(categoryKey) {
    const ov = OVERVIEW[categoryKey] || OVERVIEW.all;
    const sections = (ov.sections || [])
      .map(([title, body]) => C.sectionHtml(title, body))
      .join("");
    return `
      <div class="detail-header">
        <div>
          <div class="detail-header__name-en" style="font-size: var(--font-size-xl); font-weight:700;">${C.escapeHtml(ov.title)}</div>
        </div>
      </div>
      ${C.sectionHtml("概要", `<p>${C.escapeHtml(ov.lead)}</p>`)}
      ${sections}
      <div class="callout" style="margin-top: var(--space-4);">
        左の一覧からエントリを選ぶと、個別の詳細(説明・使い方・リクエスト/レスポンス構造など)を確認できます。
      </div>
    `;
  }

  return { render };
})();
