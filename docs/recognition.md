# 認識エンジンの調査と実装

同名の公開リポジトリのうち、学習済みモデル、API仕様、座標を含むJSONと商用利用条件を確認できた [Luckolite/Sheet-Music-Recognition](https://github.com/Luckolite/Sheet-Music-Recognition) を採用しました。

- [README](https://github.com/Luckolite/Sheet-Music-Recognition/blob/main/README.md) は画像・スキャンPDF、印刷された五線、鍵盤・弦・アンサンブル、音符・和音・休符、拍子や速度の変更、反復・括弧等を対象としています。認識は実験段階です。
- [APIと座標](https://github.com/Luckolite/Sheet-Music-Recognition/blob/main/docs/integration.md)、[配布条件](https://github.com/Luckolite/Sheet-Music-Recognition/blob/main/docs/licensing.md)、[依存定義](https://github.com/Luckolite/Sheet-Music-Recognition/blob/main/pyproject.toml) とインストールした配布物を照合しました。
- [PyPI 0.2.1.1](https://pypi.org/project/score-reader/0.2.1.1/) の wheel に Java デコーダ、music_sheets_v4_float16.tflite、paper_field_v1.onnx が含まれます。コードとモデルは Apache-2.0 です。モデルのSHA-256実測値は 92ab7c34c27cb704d95f0cde247b3611d1563fdf1c114b9f9817abb18a7b6a93 です。
- Python 3.10 / 3.11、Java 17以上、TensorFlow 2.15.1、NumPy 1系、Pillow、RapidOCR 3.9.2、ONNX Runtime 1.23.2 が主な依存です。Windows AMD64 では upstream が LiteRT も選択します。
- 公式CLIは画像から JSON、MusicXML、MIDI 等を出力できます。本アプリは score_reader.Interpreter を常駐させ、Pillow画像を interpret(image, width=..., meter=..., page_index=...) に渡します。PDFはクライアントでラスタライズするためモデル側のPDF追加依存は不要です。

## 実出力と補完

付属の scale.png で実行してから、自作の mixed.png と同梱ピアノ譜で再確認しました。score.measures の left / right / top / bottom はページ全体に対する0〜1の座標です。score.meterChanges は measureIndex、numerator、denominator、score.tempoChanges は measureIndex、positionInMeasure、四分音符換算の bpm、印刷された音価を示す beatUnit を使います。BPMの表示値は bpm ÷ beatUnit です。score.notes、score.rests 等の生情報は結果の詳細から確認できます。score.openingPickup が真なら measureBeats から弱起長を換算します。

公式の警告には初期拍子が呼び出し時の引数である旨が含まれます。2048pxの初期試験では7/8と3/4の両方が欠落し、1344pxでは3/4のみ取得できました。そこで OpenCV の直線検出で小さな傾きを補正し、五線間隔から数字の高さを推定し、Bravuraの拍子用グリフを上下対で照合します。最初の拍子をモデルの入力に使い、その後の未検出の拍子を対応する小節境界に付加します。これは印刷譜向けの補助処理です。モデル・テンプレートの照合値を信頼度として表示しません。未検出の場合は前の拍子、冒頭なら初期設定を用います。

反復・移動は score.playbackDirections の measureBoundary と kind、details を使います。0.2.1.1同梱の ScorePlaybackDirection.Kind と semantic_wire.py を参照し、セーニョ、To Coda、D.S. al Coda、コーダ、反復開始・終了、括弧、D.C.、D.S.、各種 Fine/Coda 付き移動、Fine を共通形式に変換します。単純反復と1、2番括弧を優先した実装です。複雑な移動は手動確認が必要です。rit.、rall.、ritenuto、accel. は score.expressiveEvents の開始小節で15%の変化を初期案として置きます。実際の曲想に合わせて編集してください。

公式CPUエンジンを変更せず、画像の短辺に合わせて拡大し過ぎないよう OCR 用の入力上限を設定しています。設定の接続箇所は app/engine.py です。OCR_DEVICE=standard で配布物の標準動作に戻せます。新しいバージョンへ更新するときはJSONと記号IDを再確認してください。

## 公開版のオンライン端末解析

Vercel向け静的ビルドでは、APIのオリジンを設定していない場合に LiteRT.js 2.6.0 の CPU 互換版で同じ重みを実行します。Service Worker が保存するのは練習用アプリ本体です。新規推論のたびに取得するモデルは /online/ に置き、SHA-256 が一致することを確認してから読み込みます。公開版で入力画像はネットワーク送信されません。

frontend/src/webReader.worker.ts がグレースケール画像を320ピクセル角、192ピクセル間隔の重複タイルに分けて処理します。重複領域では縁から最も遠い推論を使います。frontend/src/webScore.ts はモデルの出力マスクを連結成分に分解し、五線の間隔、複数の五線を縦断する小節線、符頭の座標を求めます。拍子は五線間隔に合わせた対の数字、速度は等号に続く数字を照合します。数字の特徴量は scripts/web_digits.py で再生成できます。

この経路の notes は符頭の矩形です。音高・音価の認識結果ではありません。サーバーの Java デコーダやOCRが必要な項目は自動補完せず、結果の警告に記録します。譜面を傾けず、余白を調整してください。Dockerで原版の認識を使う際は保存済みの結果を再利用せず解析し直します。
