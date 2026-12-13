# 開発・検証

## 起動と変更箇所

README の環境を用意し、開発時は backend で python -m uvicorn app.main:app --port 9000 --no-access-log を起動します。別の端末で frontend から npm run dev を実行します。Vite が /api を転送します。Service Worker、キャッシュ、オフライン、配布するPDF用フォント等の検証には npm run build 後に README の1プロセス構成で起動してください。

- frontend/src/model.ts に共通スキーマ、認識結果の変換、初回譜をまとめています。画面のブランド名は VITE_APP_NAME でビルド時に変更できます。配布名を変えるときは index.html、public/manifest.webmanifest、アイコンも変更してください。文言は日本語で、辞書の全面分離は未実施です。
- document.ts は原本の取扱いとページの画像化、ink.ts と Paper.tsx は描画、tempo.ts は時刻表と音声、Workspace.tsx は各編集機能の連携を担当します。更新には Immer を用いて最大55件の変更履歴を保持します。IndexedDB 保存は storage.ts、バックアップの読込検証は Zod です。
- PDF.js は専用ワーカーを使用し、PDF資料の解析はブラウザ内で実行します。連続表示のページ描画は IntersectionObserver で制御します。ページ画像のメモリキャッシュは6エントリです。MIDI や WAV は別ワーカーで出力します。
- backend/app/main.py はジョブ管理、worker.py はプロセス間通信、engine.py は推論モデルの初期化、vision.py は画像処理と共通形式への変換を行います。
- scripts/canon.ly は同梱譜の原稿、backend/tests/mixed.ly は拍子変更試験用の原稿です。LilyPond 2.24.4 で浄書しました。通常の起動には不要です。初回譜の印刷用PDF、表示用画像、小画像、対応矩形は frontend/public と frontend/src/edition.json にあります。

## テスト

Python環境を有効にし、プロジェクトルートで以下を実行します。E2Eは別端末でビルド版を3000番で起動した状態で行います。

~~~sh
python -m pip install -r backend/requirements-dev.txt
python backend/scripts/setup_model.py --verify-only
cd backend
python -m pytest -q -s
python -m scripts.bench
cd ../frontend
npm ci
npm run build
npm test
npx playwright install chromium
npm run e2e
cd ..
python backend/scripts/check_files.py frontend/test-results/downloads
~~~

インストール済み Chromium を使う場合は CHROMIUM に実行ファイルパスを指定します。BASE_URL で試験対象を、ARTIFACTS でダウンロード先を変更できます。最後のコマンドにも同じ出力先を渡します。scripts/licenses.py は Python 仮想環境と package-lock.json を調べて一覧と npm 配布用のライセンス文書を更新します。

## 設定と運用

| 環境変数 | 既定 | 用途 |
|---|---|---|
| PORT | 3000 | Compose のホスト側ポート |
| WORKERS | 1 | 同時推論数。最大4。メモリに注意 |
| MODEL_THREADS | 2 | 推論ごとのCPUスレッド数 |
| MODEL_WIDTH | 1344 | 認識時の横幅。768〜2048。速度と検出率は譜面別に評価 |
| OCR_DEVICE | cpu | cpu、standard、cuda。cudaはOCRのみ |
| JOB_TIMEOUT | 180 | 推論処理の上限秒数 |
| MAX_BYTES | 10485760 | 受付画像の上限バイト |
| RESULT_TTL | 300 | 完了後の結果保持秒数 |

手動起動の場合はシェルで環境変数を設定します。Compose はルートの .env を参照します。推論キューはメモリ管理のため、Uvicorn のHTTPプロセス数は1に維持してください。複数ホストにする際はジョブテーブル、キュー、キャンセル通知を共有サービスに切り出します。WORKERSを増やすとモデルも同数常駐します。

標準配布はCPU向けです。CUDA対応OCRを試す場合は、NVIDIA ドライバー、CUDA、cuDNN と互換のある onnxruntime-gpu を別環境で使用し、CPU版と共存させないでください。CUDAExecutionProvider を確認して OCR_DEVICE=cuda を指定します。この切替は未実機検証です。楽譜本体のセグメンテーションは上流のCPUモデルです。

公開前にTLS、接続元単位の利用制限、実行資源の監視、プロセス監督、ログの最小化、容量監視、ブラウザごとの実機試験を用意してください。既定ではアカウントと永続サーバーDBはありません。クライアント向けドメインを固定し、配信元の変更前にはバックアップを案内します。ジョブURLをリバースプロキシのアクセスログに残さないでください。

## PWAと公開版の検証

静的版を確認する場合は frontend で npm ci と npm run build:static を実行し、npm exec vite preview -- --host 127.0.0.1 で dist を配信します。表示されたルートURLを BASE_URL に指定します。開発用の npm run dev は Service Worker を登録しません。

~~~sh
cd frontend
npm ci
npx playwright install chromium
BASE_URL=https://scoreflow-practice.endearingfox64.chatgpt.site npx playwright test tests/install.spec.ts tests/practice.spec.ts
~~~

通常のChromiumプロファイルで開き、開発者ツールの Application → Manifest と Service Workers からアイコン、スコープ、インストール条件を確認します。プライベートブラウズではインストールが制限されます。自動試験のChrome用ボタンは beforeinstallprompt イベントを模擬しており、OSへアプリをインストールしません。

| 設定 | 用途 |
|---|---|
| frontend/.env.static | npm run build:static の既定で VITE_AI_MODE=browser を読み込む |
| VITE_API_ORIGIN | フロントエンドのビルド時に指定するAPIのオリジン。HTTPS必須。localhost のみ HTTP 可。VITE_AI_MODE より優先 |
| ALLOWED_ORIGINS | APIで許可するフロントエンドの完全なオリジン。複数はカンマ区切り。空の場合は同一オリジンのみ |
| REQUIRE_HTTPS | true で HTTP を拒否。/api/health を除く |
| FORWARDED_ALLOW_IPS | 接続元・プロトコルの転送ヘッダーを信頼するプロキシの範囲 |
| UPLOADS_PER_MINUTE | IP当たりの受付回数。既定24、Render設定16 |
| MAX_UPLOADS | 同時に受信する画像数。既定3、Render設定2 |
| DISABLE_DOCS | 1 で /docs と /redoc を停止 |

ARMや異なるプロバイダでの動作はその環境で再検証してください。GitHub Actions の Test published ScoreFlow は公開URLに対する手動テストです。実行時に candidate をオンにすると本番と同じ静的ビルドを作って localhost で試験します。オフの場合は本番の検証です。別の公開先に移す場合は .github/workflows/published.yml の BASE_URL を合わせます。
