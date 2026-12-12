# 利用条件と出典

本プロジェクト固有の配布条件は LICENSE に記載しています。パッケージごとのバージョンとライセンスは [依存一覧](docs/dependencies.md)、フロントエンドの同梱文書は [licenses.txt](frontend/public/licenses.txt) にまとめています。配布時は各パッケージに含まれる著作権表示とライセンス文書を保持してください。

| 使用技術・素材 | ライセンス / 取扱い |
|---|---|
| [Sheet-Music-Recognition / score-reader](https://github.com/Luckolite/Sheet-Music-Recognition) 0.2.1.1 | Copyright 2026 Luckolite。コード、TFLite、補正用ONNXモデル、デコーダは Apache-2.0。[LICENSE](docs/Apache-2.0.txt) と [NOTICE](docs/SCORE_READER_NOTICE.txt)。重みはセットアップ時に公式配布物から取得 |
| [TensorFlow](https://www.tensorflow.org/)、[OpenCV](https://opencv.org/)、[RapidOCR](https://github.com/RapidAI/RapidOCR)、[PaddleOCR](https://github.com/PaddlePaddle/PaddleOCR) のPP-OCR系 | Apache-2.0。OCRモデルはRapidOCR配布物のPP-OCRv6 small検出・認識とmobile方向分類。バイナリに含まれる追加ライブラリの条件にも従う |
| [ONNX Runtime](https://onnxruntime.ai/) | MIT |
| [Bravura](https://github.com/steinbergmedia/bravura) | Copyright © 2026 Steinberg Media Technologies GmbH。改変していないBravura.otfを拍子照合に使用。[SIL OFL 1.1](backend/app/assets/OFL.txt) |
| [PDF.js](https://mozilla.github.io/pdf.js/) | Apache-2.0。標準フォントとCMap、WASMの付属ライセンスはビルドでディレクトリごと複製 |
| [pdf-lib](https://pdf-lib.js.org/)、[React](https://react.dev/)、[Immer](https://immerjs.github.io/immer/)、[Zod](https://zod.dev/)、[Vite](https://vite.dev/)、[Vitest](https://vitest.dev/) | MIT |
| [Dexie](https://dexie.org/)、[TypeScript](https://www.typescriptlang.org/)、[Playwright](https://playwright.dev/) | Apache-2.0 |
| [Lucide](https://lucide.dev/) | ISC。Feather由来のMIT表示を含むライセンスを同梱 |
| [FastAPI](https://fastapi.tiangolo.com/) / Pydantic / Uvicorn | MIT / MIT / BSD-3-Clause |
| Python、Java、Node.js、Docker | 外部ランタイム。使用環境と配布元の条件が適用される。DockerfileはOpenJDK 17を使用 |
| ピアノ譜とテスト譜 | 原曲は Johann Pachelbel のパブリックドメイン作品。今回用の編曲・浄書と自作変拍子譜を同梱。LilyPond 2.24.4 で生成。Emmentalerフォントの文書埋め込み例外を使用。LilyPond本体は非同梱 |

ブラウザ標準の Canvas、Pointer Events、Web Audio、Service Worker、IndexedDB を使用しています。MIDIとWAVのエンコードは本プロジェクト内の実装です。
