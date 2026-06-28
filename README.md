# UDS Knowledge Base (ISO 14229 診断通信ナレッジアプリ)

SID / NRC / DID / PID / RID と、CAN・CAN FD・LIN・CXPI・Ethernetの通信プロトコル詳細を
すぐに検索・参照できるナレッジベースです。**サーバーを起動せずに `index.html` を直接
ブラウザで開くのが基本の使い方**ですが、追加/削除した内容をファイルとして永続化したい
場合や他端末と共有したい場合は同梱の軽量サーバー(Python標準ライブラリのみ)も使えます。

## 使い方

### 1. すぐに開く(サーバー不要)

`index.html` をブラウザで直接開くだけです(ダブルクリック、または `file://` のURLを開く)。

**環境ごとの開き方:**

| 環境 | 開き方 |
|---|---|
| Windows(ファイルがWindows側にある場合) | `index.html` をエクスプローラーでダブルクリック、またはブラウザに `file:///C:/path/to/CommunicationTools/index.html` を入力 |
| Linux(ネイティブ。ブラウザもLinux側) | `file:///home/user/.../CommunicationTools/index.html` をブラウザに入力、またはファイルマネージャーでダブルクリック |
| **WSL上のファイルをWindowsのブラウザで開く場合** | 下記参照(`file:///home/...` をそのままWindows側ブラウザに入力しても開けません) |

**WSL(Windows Subsystem for Linux)の場合の注意:**
WSL上の `/home/...` パスは、Windows側のブラウザに直接 `file:///home/...` と入力しても開けません
(LinuxとWindowsでファイルシステムが分かれているため)。次のいずれかの方法を使ってください。

- **方法A: サーバーモードを使う(推奨)** — WSL2はデフォルトで`localhost`をWindows側に自動転送するため、
  下記「2. サーバーを起動して使う」の手順でWSL内で `python3 server.py` を実行し、Windows側のブラウザで
  `http://localhost:8765/` を開く。追加/削除がWSL側の `data/*.json` にそのまま保存されるので一番扱いやすい。
- **方法B: WSL用のWindowsパス(UNCパス)を使う** — Windows側のブラウザのアドレスバーに
  `\\wsl.localhost\<ディストリビューション名>\home\<ユーザー名>\...\CommunicationTools\index.html`
  を入力する(ディストリビューション名は `Ubuntu-24.04` など。WSL内で `echo $WSL_DISTRO_NAME` で確認できる)。
  例: `\\wsl.localhost\Ubuntu-24.04\home\daiki-ubuntu2404\work\project\CommunicationTools\index.html`

- 検索ボックスにコード(`22`)、英名(`VIN`)、和名(`セキュリティ`)などを入力すると即座に絞り込まれます。
  - **コード1個に完全一致**(例: `22`、`F190`)させると、一覧をクリックしなくても詳細パネルにその場で
    プレビュー表示されます。複数カテゴリで一致する場合(例: `22` はSID 0x22とNRC 0x22の両方に一致)は
    両方を並べて表示します。
  - **複数byteの並び**(例: `02 10 03`、`7F 22 33`、`30 00 00`)を入力すると、UDSメッセージやISO-TPの
    フレーム(Single Frame/First Frame/Consecutive Frame/Flow Control)として解読し、検索結果の上部に
    解読パネルを表示します。「実際にCAN上で送るとどうなるか」「このバイト列は何を意味するか」を調べるのに使えます。
- 左サイドバーはツリー構造です。「すべて」「UDS通信」(子: SID/NRC/DID/PID/RID)、CAN通信/CAN FD通信/
  LIN通信/CXPI通信/Ethernet通信(各プロトコルの子に終端抵抗・通信レート・エンディアン等のトピック)、
  「その他」(子: 通信プロトコル比較表)という構成です。NRCは通信プロトコルとは無関係(UDSのSID要求への
  応答コード)なので「UDS通信」側に分類しています。
  - グループ行(▾/▸が付いた行)は**クリックするだけで開閉**します。まだ開いていないグループをクリックすると
    展開してそのまま詳細(全体)を表示し、すでに表示中のグループをもう一度クリックすると折りたたみます
    (矢印だけを狙ってクリックする必要はありません)。開閉状態はブラウザに保存され、リロード後も維持されます。
  - プロトコルの子項目(例: CAN通信の「終端抵抗」)をクリックすると、そのトピックだけにフォーカスした
    詳細が表示され、「← ◯◯の全詳細に戻る」でプロトコル全体の詳細に戻れます。
- `+` ボタンから新規エントリを追加できます。追加/編集/削除した内容はブラウザの
  `localStorage` に保存されます(このPC・このブラウザ限定)。
- ヘッダーの **Export JSON** で現在のデータ(標準データ+自分の追加分)をファイルに
  書き出せます。別のPC/ブラウザで **Import JSON** すれば同じ内容を再現できます。

### ログ解析(計測データの読み込み・自動解読)

左サイドバーの **「📊 ログ解析」** から、実際に計測したCANログ等を貼り付け/ファイル選択して
まとめて解読できます。

- **対応形式**(1行に1フレーム): `candump`形式(`(時刻) iface ID#DATA`)、`ID#DATA`、
  `ID B0 B1 B2 ...`、CSV(`時刻,ID,データ`)、生byte列のみ(IDなし)。認識できない行はスキップし、
  結果に「未認識」として列挙します(処理は止まりません)。
- 同じCAN IDで続くISO-TPの **First Frame + Consecutive Frame** は自動的に結合してから
  1つのUDSメッセージとして解読します(Flow Controlフレームも内容を表示します)。
- 解読結果の中のSID/NRC/DID等のリンクをクリックすると、そのままナレッジ詳細ページに遷移できます
  (戻ると解析結果はそのまま残っています)。
- ファイル選択は `.txt`/`.log`/`.csv`/`.asc`/`.trc` を想定していますが、テキストであれば拡張子を問わず読み込めます。

### 2. サーバーを起動して使う(書き込みをファイルに永続化したい場合)

```bash
python3 server.py
# http://127.0.0.1:8765/ をブラウザで開く
```

pipでの追加インストールは不要です(Python標準ライブラリのみで動作)。サーバー起動中は
追加/編集/削除が `data/<category>.json` に直接書き込まれます。`project/CommunicationTools`
フォルダ自体をコピーしたりgitで共有すれば、その変更がそのまま他の環境にも引き継がれます。

ポートを変えたい場合: `python3 server.py --port 9000`

## ディレクトリ構成

```
index.html              SPA本体(直接開く対象)
server.py               任意起動の軽量サーバー(標準ライブラリのみ)
tools/build_bundle.py    data/*.json -> assets/js/data-bundle.js を再生成するスクリプト
data/
  sid.json               SID(サービスID) 26件
  nrc.json               NRC(否定応答コード) 33件
  did.json               DID(データ識別子) 26件
  pid.json               PID(OBD-II Mode01) 22件
  rid.json               RID(ルーチン識別子、代表例のみ) 7件
  protocols.json         CAN/CAN FD/LIN/CXPI/Ethernet + 比較表
assets/
  css/                   見た目(tokens=配色・余白の変数, layout=3カラムの骨格, components=部品)
  js/
    data-bundle.js        自動生成ファイル。直接編集しない(理由は下記「データの仕組み」参照)
    data-loader.js         file:// か http:// かを判定してデータをロード
    store.js                データ本体 + ローカル編集分(localStorage)のマージ管理
    search-index.js         自前の軽量あいまい検索
    frame-decoder.js         検索ボックスでのUDS/ISO-TPフレーム解読(複数byte入力時)
    log-analyzer.js          計測データ(CANログ等)の読み込み・ISO-TP結合・一括解読(「ログ解析」画面)
    category-overview.js     「SIDとは」等のカテゴリ概要(個別エントリ未選択時に表示)
    render-*.js              カテゴリごとの詳細パネル描画
    render-diagrams.js       プロトコル構成図(終端抵抗/マスタスレーブ/スイッチ/ビットタイミング)のSVG生成
    admin-forms.js           追加/編集/削除モーダル
    router.js                #/sid/sid-22 のようなハッシュルーティング
    app.js                   起動・画面更新の中心
tests/manual-checklist.md  変更後の手動動作確認チェックリスト
```

## データの追加・編集・削除

アプリ内の `+` ボタン(追加)、各エントリ詳細の ✎(編集)/🗑(削除)から行います。

フォームの `code` / `nameEn` / `nameJa` / `description` / `tags` / `source` は通常の入力欄です。
リクエスト/レスポンスのバイト構成や実行例などのネストしたデータは `details` 欄にJSONとして
まとめて入力します。「テンプレートを挿入」ボタンを押すとカテゴリに応じた雛形が入るので、
他の既存エントリ(`data/*.json`)を参考にしながら埋めてください。

`details` の主なキー(カテゴリ別):

| カテゴリ | details の主なキー |
|---|---|
| SID | `usageNotes`, `subFunctions[]`, `requestFormat`, `positiveResponseFormat`, `relatedNrcCodes[]`, `examples[]` |
| NRC | `meaning`, `typicalCause`, `commonSids[]`, `responseFormat` |
| DID | `dataLengthBytes`, `dataFormatNotes`, `accessedBySids[]`, `examples[]` |
| PID | `mode`, `unit`, `formula`, `dataLengthBytes`, `examples[]` |
| RID | `standardization`(`"illustrative"` 固定推奨), `controlOptionsNotes`, `accessedBySid`, `examples[]` |
| PROTOCOL | `frameStructure[]`, `addressing`, `busAccessMethod`, `maxPayloadBytes`, `typicalBitrates[]`, `physicalLayerNotes`, `errorHandling`, `networkManagement`, `typicalUseCases[]`, `topics[]`(`{title, body}`の自由形式の深掘り解説), `topologyDiagram`(`"bus-terminated"`\|`"master-slave"`\|`"switched"`、構成図の種類), `showBitTimingDiagram`(true/falseでビットタイミング図の表示有無) |

`requestFormat` / `positiveResponseFormat` / `frameStructure` は
`{ "summary": "...", "fields": [{ "byteRange": "1-2", "fieldName": "...", "description": "...", "exampleValue": "..." }] }`
の形、`examples` は
`{ "title": "...", "requestBytes": ["0x22","0xF1","0x90"], "requestExplanation": "...", "responseBytes": [...], "responseExplanation": "..." }`
の形です。既存エントリ(例: `data/sid.json` の `sid-22`)を見ながら書くのが一番早いです。

### `data/*.json` を直接手編集した場合

サーバーを使わずファイルを直接編集したときは、file://モードに反映するために1回だけ
以下を実行してバンドルを再生成してください(サーバー経由の追加/削除では自動的に行われます)。

```bash
python3 tools/build_bundle.py
```

## 他の環境と共有する

- **手軽に渡す**: ヘッダーの Export JSON でダウンロードしたファイルを渡し、相手は
  Import JSON で取り込む(file://モードでもサーバーモードでも使えます)。
- **フォルダ全体を共有する**: `project/CommunicationTools` ごとコピー/git共有すれば、
  `data/*.json` に保存された内容(サーバーモードで永続化した分)がそのまま渡ります。

## 設計上の注意点(今後手を入れる人向け)

- `<script type="module">` は使っていません。Chromeは `file://` でのESモジュール読み込みを
  CORSでブロックするため、すべて古典的な `<script>` + `window.UDS.*` というグローバル名前空間
  方式にしています。同じ理由で `fetch()` でのローカルJSON読み込みも file:// では行わず、
  `data-bundle.js` が `<script src>` で読み込まれて `window.UDS_KB` をセットする方式にしています。
- 検索は外部ライブラリを同梱せず `assets/js/search-index.js` に自前実装しています(データ件数が
  小規模なため、重み付き部分一致+簡易編集距離で十分高速かつオフラインで動作するため)。
- サーバーは個人/チーム向けのローカルツールという前提で、認証なし・`127.0.0.1` 限定バインドが
  既定です。社内LANなどで他端末からも開きたい場合のみ `--host 0.0.0.0` を指定してください。
