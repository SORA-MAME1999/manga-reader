# 実装計画 v0.1(初版)

設計書: [design.md](design.md) / 2026-12-08

## 方針変更(設計書からの差分)
- zip展開は外部ライブラリ(fflate)を使わず、**ブラウザ標準の DecompressionStream で自作**する
  - 理由:外部ファイルのダウンロードが不要/zipを丸ごと読み込まず必要な部分だけ読むので、大きなzipでもメモリを使いにくい
  - 対応:無圧縮(stored)と deflate、ZIP64、日本語ファイル名(UTF-8 / Shift_JIS)
  - 前提:iPadOS 16.4 以降の Safari

## ファイル構成(`app/` を GitHub Pages で公開)
| ファイル | 役割 |
|---|---|
| index.html | 画面の骨組み(本棚・リーダー) |
| styles.css | 見た目 |
| js/zip.js | zipの読み取り・展開 |
| js/db.js | IndexedDB(books / pages / settings) |
| js/import.js | 取り込み(展開 → 並べ替え → 保存 → 表紙作成) |
| js/shelf.js | 本棚 |
| js/reader.js | リーダー |
| js/app.js | 起動・画面切替 |
| sw.js | Service Worker(アプリ本体をキャッシュ) |
| manifest.webmanifest, icons/ | ホーム画面用 |

## データ
- books:id, 作品名, ページ数, 表紙サムネ, めくり方向, 最後に読んだページ, 追加日, 最終閲覧日
- pages:[book id, ページ番号] → 画像
- settings:1P/見開き など

## 手順
1. zip展開・保存 → 2. 本棚 → 3. リーダー → 4. オフライン・アイコン
5. PCのブラウザで確認(テスト用zipを自動生成)
6. GitHub Pagesに公開(公開前にご確認をいただく) → iPadで確認
