# ScoreFlow

[**ScoreFlow を開く**](https://kurtkensuke-ui.github.io/ScoreFlow/)　·　[操作ガイド](docs/user.md)　·　[検証結果](docs/results.md)

楽譜を開き、変拍子のメトロノームに合わせて練習できる日本語のWebアプリです。アカウントは不要です。初回はピアノ譜「Canon in D」が開きます。「楽譜を追加」で自分のPDFや画像を読み込めます。

## 使い始める

ブラウザでそのまま使えます。インストールする場合は上部の「インストール」、または「設定」→「アプリをインストール」を押してください。直接のインストールに対応した端末では確認ボタンが表示されます。OSのメニューからも追加できます。

| 端末 | 追加手順 |
|---|---|
| iPhone・iPad | Safariの共有メニューから「ホーム画面に追加」。表示された場合は「Webアプリとして開く」をオンにして「追加」 |
| Android | Chromeの ⋮ から「ホーム画面に追加」→「インストール」、または「アプリをインストール」 |
| macOS | Safariの「ファイル」→「Dockに追加」（Sonoma以降）。Chromeのアドレスバーからも追加可能 |
| Windows | EdgeまたはChromeのアドレスバーのインストールアイコン。Edgeでは「…」→「アプリ」からも追加可能 |

追加後にオンラインで一度開き、設定のインストール案内で**「オフラインで練習できます」**が出るまで待ちます。閲覧、書き込み、テンポトラック編集、メトロノーム、自動譜めくり、保存した解析結果の再利用ができます。新しいAI解析には通信が必要です。更新時は開いているタブとアプリをすべて閉じ、オンラインで開き直します。

楽譜、注釈、解析結果、テンポトラックはブラウザの IndexedDB に自動保存されます。URLや端末、ブラウザ、インストール前後で保存領域が分かれることがあります。移行前やサイトデータ消去前に、各楽譜の「書き出し」から**バックアップ（.scoreflow）**を保存し、移行先で「楽譜を追加」から読み込んでください。ストレージの空き容量不足、OSによる自動削除、プライベートブラウズに注意してください。

**以前のURLで使っていた方へ**　保存領域はドメインごとに分かれます。以前のアプリを削除する前に、必要な楽譜を1曲ずつバックアップし、新URLのアプリに読み込んでください。書き込みとテンポの復元を確認してから、古いアイコンを整理してください。

## 公開構成と料金

公開版は **GitHub Pages** から直接配信しています。ソースは main、配信ファイルは gh-pages にあり、main だけを更新しても公開版は切り替わりません。Vercel と Render へのデプロイは以下の手順で選択できます。

| 構成 | AI処理と適した使い方 |
|---|---|
| 公開版・Vercel単体 | オンライン取得した Sheet-Music-Recognition のTFLiteモデルを Web Worker で実行。画像を送信せず、五線・小節線・符頭・数字の拍子・速度を推定。初回の解析用データは約15 MB。端末のメモリ・速度に依存します |
| Docker単体・Vercel＋Docker API | 選択したページ画像だけを API に送信。Python、OpenCV、原版のJavaデコーダ、RapidOCR を使って音符、休符、音価、反復、弱起、速度表現なども認識します。従来のサーバー解析が必要な場合はこちらを選びます |

どちらも解析後に小節や拍子を修正できます。印刷譜が対象です。ブラウザ解析では休符、音価、反復、弱起、複雑な拍子・速度表現などは手で確認・設定してください。モデル取得時に SHA-256 を照合します。推論結果の確実性は保証できません。

- **無料枠を優先する場合**は Vercel 単体で始められます。[Hobby の利用条件と上限](https://vercel.com/docs/plans/hobby)を確認してください。個人・非商用向けで、モデルやWASMのダウンロードも転送量に含まれます。継続的な無料提供を保証するものではありません。
- **Docker版**は GPU 不要です。Linux x86_64、CPU 2コア相当、1ワーカー、推論幅1344、GPUなしで、HTTPプロセス・Python・Java の合計ピークRSSは短い譜面で約1,015 MiB、ピアノ譜で約1,309 MiB でした。目安は2 GB以上、余裕を持たせる場合は2 vCPU・4 GB以上です。画像や同時実行数で増減します。実測方法は[性能測定](docs/results.md)にあります。
- [Renderの公式料金](https://render.com/pricing)で無料枠と最小有料枠のメモリは各512 MBです。実測値を下回るため、同梱の Blueprint は**有料の 1 CPU・2 GB（1c-2g）**を選びます。適用前に画面の金額を確認してください。アプリの利用やVercel単体の公開でこの契約は不要です。
- 代わりに自宅PCの Docker でサーバー版を利用できます。[Hugging Face Spaces の CPU Basic](https://huggingface.co/docs/hub/spaces-overview) も 2 vCPU・16 GB の無料候補です。Docker Space でポートを合わせ、休止後の起動時間と公開範囲を確認してください。外部サービスの条件・金額は変更されます。

## GitHub から一般公開まで

### 1. GitHub にコードを置く

このリポジトリは [kurtkensuke-ui/ScoreFlow](https://github.com/kurtkensuke-ui/ScoreFlow) に掲載済みです。所有者は次のステップへ進めます。別のアカウントでは利用条件を確認し、権利を持つソースを空のリポジトリに保存します。ZIPを展開した場合は Dockerfile と README.md があるフォルダで以下を実行します。YOUR_NAME は自分のユーザー名に置き換えます。

~~~sh
git init -b main
git add .
git status --short
git commit -m "Initial ScoreFlow release"
git remote add origin https://github.com/YOUR_NAME/ScoreFlow.git
git push -u origin main
~~~

コミット前に .env、秘密鍵、個人の楽譜・バックアップが含まれないことを確認してください。以降は変更をコミットして main へ push します。GitHub Actions の Verify ScoreFlow は静的ビルド、Dockerビルド、実モデルを使うブラウザ試験を実行します。

### 2. フロントエンドを公開

#### GitHub Pages（現在の公開先）

Node.js 24 を用意し、frontend で npm ci、npm run build:pages を実行します。ScoreFlow リポジトリのパス `/ScoreFlow/` に合わせてビルドされます。別名のリポジトリに移す場合は package.json の build:pages の --base を変更してください。

ビルドした dist の**中身だけ**と空の .nojekyll を配信用ブランチ gh-pages の直下に置きます。リポジトリの Settings → Pages で Deploy from a branch、gh-pages、/ (root) を選択します。公開後は HTTPS を有効にし、Actions の pages build and deployment で配信状況を確認します。更新時も同じブランチに最新版の配信ファイルをコミットします。ソースコード、環境変数ファイル、個人の楽譜は配信用ブランチに配置しないでください。

#### Vercel

1. [Vercelでプロジェクトをインポート](https://vercel.com/new)し、GitHubの ScoreFlow を選択します。必要な場合はこのリポジトリへのアクセスを許可します。
2. **Root Directory を frontend** に設定し、Vite、Node.js 24、Production Branch は main を選びます。frontend/vercel.json でインストールは npm ci、ビルドは npm run build:static、出力先は dist に設定済みです。
3. 端末内解析を使う場合、環境変数の追加は不要です。配信元をルートパスにして Deploy を実行します。独自ドメインを使う場合はこの段階で設定します。
4. 発行された本番用 HTTPS URL をログアウトしたブラウザでも開きます。公開範囲を確認し、共有するURLを固定してください。GitHub連携後は main への変更が Vercel の再ビルド対象になります。

### 3. 必要な場合のみ Docker API を Render に追加

1. [Render Dashboard](https://dashboard.render.com/) で New → Blueprint を選び、同じ GitHub リポジトリの main とルートの render.yaml を指定します。サービス名が衝突する場合は変更します。**有料サービスが作成されます。**
2. ALLOWED_ORIGINS に手順2で発行された正確なフロントエンドのオリジンを設定します。例は https://your-app.vercel.app です。複数ならカンマで区切ります。ワイルドカードやパスは指定できません。
3. 費用とリージョンを確認して適用し、発行された https://YOUR-SERVICE.onrender.com/api/health で status が ok、java が true になることを確認します。初回起動時は数GBの依存パッケージとJavaが必要です。
4. Vercel の Production 環境変数に VITE_API_ORIGIN を追加し、値を https://YOUR-SERVICE.onrender.com にします。末尾の /api は不要です。再デプロイし、AI解析画面に表示される送信先を確認してください。設定を外して再ビルドすると端末内解析に戻せます。
5. Blueprint は自動デプロイを無効にしています。バックエンドの更新はテスト後に Manual Deploy を実行します。メモリ上の処理待ちジョブは再起動で失われるため、推論中の更新を避けます。

Dockerfile はフロントエンド同梱の構成で、Render単体でも配信できます。別のDocker対応ホストで API だけ必要な場合は次のようにビルドします。コンテナは非rootで動作し、環境変数 PORT（既定3000）を使用します。

~~~sh
docker build --target api -t scoreflow-api .
~~~

### 4. 公開後の確認

- アプリの公開先ディレクトリにある manifest.webmanifest、sw.js、icon512.png を取得できることを確認します。設定のインストール案内で準備完了を待ちます。
- backend/tests/mixed.png を2枚読み込んで解析します。第1小節の7/8、第3小節の3/4、BPM 96、計8小節を確認します。
- ペンで書き込み、テンポを編集して再読み込みします。機内モードで起動し直し、閲覧、追記、メトロノーム再生、4小節目からの自動譜めくりを確認します。新しい解析は接続を求めます。
- [ブラウザの自動試験](docs/development.md)は BASE_URL に本番URLを指定して実行できます。サーバー版では試験譜の画像を送信します。

### セキュリティ

HTTPS終端は配信サービスに任せ、Renderは REQUIRE_HTTPS=true で HTTP の処理を拒否します。ヘルスチェックを除きます。FORWARDED_ALLOW_IPS の「*」は信頼できるプロキシの背後で直接の外部接続を受けない場合に限ります。他の環境ではプロキシのIP範囲に絞ってください。フロントエンドに埋め込まれる VITE_ 変数は利用者に見えるため、秘密情報は置けません。

API には送信元を限定したCORS、実データとMIMEの照合、10 MiB・1,400万画素の上限、同時アップロード数・送信元別の回数制限、タイムアウトがあります。ジョブごとのランダムIDは秘密として扱います。CORSは認証機能ではありません。多数の利用者にサーバー解析を提供する際はエッジのレート制限・費用アラートと必要に応じた利用者認証を併用し、ジョブURLと画像をログに残さないでください。

## Mac・Windowsでの起動

Docker Desktop を起動します。Windows は Linux コンテナを使用してください。ZIPは展開してから、Mac のターミナルまたは Windows の PowerShell で Dockerfile のあるフォルダに移動して実行します。

~~~sh
docker compose up --build
~~~

[http://localhost:3000](http://localhost:3000) を開きます。停止は Ctrl+C、コンテナを外す場合は同じディレクトリで docker compose down を実行します。初回は Java、TensorFlow、モデルなどの取得にネット接続と数GBのディスク容量が必要です。標準ではこのPCからだけ接続できます。ポートは .env.example を .env としてコピーし、PORT を変更できます。ポートを変えるとブラウザの保存領域も変わります。

## 直接起動

Python 3.11、Java 17以上、Node.js 24 と npm を使用します。java -version が通ることを確認してください。Python 3.12以降は固定した認識エンジンの対象外です。

### Mac・Linux

~~~sh
python3.11 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
python backend/scripts/setup_model.py
cd frontend
npm ci
npm run build
cd ../backend
python -m uvicorn app.main:app --port 3000 --no-access-log
~~~

### Windows PowerShell

~~~powershell
py -3.11 -m venv .venv
.\.venv\Scripts\python.exe -m pip install --upgrade pip
.\.venv\Scripts\python.exe backend\scripts\setup_model.py
Set-Location frontend
npm.cmd ci
npm.cmd run build
Set-Location ..\backend
..\.venv\Scripts\python.exe -m uvicorn app.main:app --port 3000 --no-access-log
~~~

[http://localhost:3000](http://localhost:3000) で利用できます。初回解析はモデル読込を含むため時間がかかります。認識精度や処理時間には楽譜や端末による差があります。macOSとWindowsでのブラウザ自動試験は[検証結果](docs/results.md)にまとめています。各OSの実機へのインストールや、上記の手動セットアップ全工程は未検証です。

## ドキュメント

- [使い方](docs/user.md)
- [システム構成図とデータ設計](docs/architecture.md)
- [認識エンジン調査と採用仕様](docs/recognition.md)
- [API仕様](docs/api.md) と起動後の [OpenAPI UI](http://localhost:3000/docs)
- [開発・検証手順](docs/development.md)
- [テストと性能測定](docs/results.md)
- [既知の制約と改善点](docs/limits.md)
- [ライセンス](THIRD_PARTY_NOTICES.md) と [パッケージ一覧](docs/dependencies.md)
