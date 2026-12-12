# ScoreFlow

楽譜を読み込み、拍子の変化に合わせてメトロノームを鳴らし、練習中の小節を追いながら書き込める日本語のWebアプリです。初回は同梱のピアノ譜「Canon in D」が開きます。左側の「楽譜を追加」からご自身の楽譜を読み込めます。

## Mac・Windowsでの起動

Docker Desktop を起動します。Windows は Linux コンテナを使用してください。ZIPを展開し、Mac のターミナルまたは Windows の PowerShell で Dockerfile のある scoreflow フォルダに移動して実行します。

~~~sh
docker compose up --build
~~~

[http://localhost:3000](http://localhost:3000) を開きます。停止は Ctrl+C、コンテナを外す場合は同じディレクトリで docker compose down を実行します。初回は Java、TensorFlow、モデルなどの取得にネット接続と数GBのディスク容量が必要です。標準ではこのPCからだけ接続できます。ポートは .env.example を .env としてコピーし、PORT を変更できます。ポートを変えるとブラウザの保存領域も変わります。

検証環境では Compose の構成確認とコンテナ内での依存関係解決を行いました。イメージ全体の生成は、検証環境のプロキシ証明書と空き容量の制約で未完了です。動作確認は次の直接起動で行いました。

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

[http://localhost:3000](http://localhost:3000) で利用できます。初回解析はモデル読込を含むため時間がかかります。認識精度や処理時間には楽譜や端末による差があります。Mac / Windows の実機検証は残っています。

## 保存とプライバシー

アカウントは不要です。原本や練習内容はブラウザの IndexedDB に保存します。楽譜解析を開始した場合だけ、解析用の画像を同じ配信元の FastAPI に送ります。外部の解析サービスや追加学習には使いません。保存先はブラウザと配信元の組み合わせごとに異なります。端末や配信先を変える前に、楽譜ごとに「書き出し」から .scoreflow を保管してください。

## ドキュメント

- [使い方](docs/user.md)
- [システム構成図とデータ設計](docs/architecture.md)
- [認識エンジン調査と採用仕様](docs/recognition.md)
- [API仕様](docs/api.md) と起動後の [OpenAPI UI](http://localhost:3000/docs)
- [開発・検証手順](docs/development.md)
- [テストと性能測定](docs/results.md)
- [既知の制約と改善点](docs/limits.md)
- [ライセンス](THIRD_PARTY_NOTICES.md) と [パッケージ一覧](docs/dependencies.md)
