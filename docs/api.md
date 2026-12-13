# API仕様

Docker版で利用できます。フロントエンドと別オリジンの場合は ALLOWED_ORIGINS にフロントエンドのオリジンを指定します。静的な端末内解析はこのAPIを呼びません。既定では FastAPI が /openapi.json と /docs を生成します。DISABLE_DOCS=1 のとき /docs と /redoc を無効にします。ジョブIDは192ビットの乱数をURL用に変換した値で、結果取得とキャンセルの鍵として扱います。他の利用者に知らせないでください。

| メソッド | パス | 内容 |
|---|---|---|
| GET | /api/health | status と Java 実行ファイルの有無。モデルの推論検査は別途 pytest で行う |
| GET | /api/capabilities | モデル名・バージョン、入力幅、デバイス設定、ワーカー数、上限、結果保持秒数 |
| POST | /api/analysis/jobs | PNG、JPEG、WebP のバイト列を本体とし Content-Type を設定。応答202 |
| GET | /api/analysis/jobs/{key} | id、status、progress、stage、error を返す |
| GET | /api/analysis/jobs/{key}/result | 完了した1ページの結果。未完了時は409 |
| DELETE | /api/analysis/jobs/{key} | 予約取消・実行停止と結果削除。成功は200 |

POST はクエリーで物理ページ page（1始まり）、継承する分子 n（1〜32）と分母 d（1、2、4、8、16、32）を受けます。既定は1ページ目、4/4です。画像は既定10 MiBまで、1,400万画素以下、短辺50px以上、長短比20倍以下の静止画に制限します。ファイル名、パスの指定、外部URLは受け取りません。

~~~sh
curl -H 'Content-Type: image/png' --data-binary @backend/tests/mixed.png 'http://127.0.0.1:3000/api/analysis/jobs?page=1'
~~~

状態は queued → running → done または error です。progress は工程の目安です。認識の信頼度や残り時間を表しません。結果は次のグループに分かれています。

| フィールド | 意味 |
|---|---|
| page、sha、seconds | 物理ページ、使用モデルのハッシュ、ワーカー内の処理秒数 |
| boxes、staffs | 入力画像基準の正規化矩形。staffs の横幅はページ幅の概算 |
| meters、beats、pickup、first、tempos | ページ内の0始まり小節番号をキーにした拍子変更、四分換算長、弱起、検出開始番号、速度変更 |
| directions、expressions | 反復・移動と発想記号の元データ |
| notes、rests、events | 認識された音符・休符、演奏イベント |
| raster、inverse、warnings | モデルの座標寸法、前処理の逆変換行列、モデルの警告 |

413はサイズ、415はMIME、422は画像またはパラメータ、429は受付枠超過、404は不明または削除済みを示します。実行時エラーはジョブの error に格納します。サーバーは結果の取得後もDELETEされるかTTLを過ぎるまでメモリに結果だけを保持します。クライアントは結果取得の成否にかかわらず削除を試みます。回収周期は10秒です。
