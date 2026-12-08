# 漫画リーダー

自炊した漫画のzip(中身は画像)をiPadで読むための、個人用のPWAです。

- 取り込んだ漫画は端末内(IndexedDB)にだけ保存され、サーバーには送りません
- `app/` を GitHub Pages で公開しています
- 設計: [docs/design.md](docs/design.md) / 実装計画: [docs/plan.md](docs/plan.md)

## 開発
- アイコンとテスト用zipの生成: `python tools/make_assets.py`
- ローカル確認: `python -m http.server 8765 --directory app`
- `app/` のファイルを変えたら `app/sw.js` の `VERSION` と `app/js/shelf.js` の `APP_VERSION` を同じ値に上げる(キャッシュ更新と、本棚右上の版表示のため)
- GitHub Pages と同じキャッシュ条件(max-age=600)で確認: `python tools/serve_like_pages.py 8766 app`
