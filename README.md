# カステラぽいぽい

焼きたてのベビーカステラを、ぽいぽい投げて袋詰め！ 30個の「正確さ」と「速さ」を競う、お祭り屋台の3Dミニゲームです。

- 公開先: https://ryotagami.github.io/toss-castella/ （`main` への push で自動デプロイ）
- 要件定義: [doc/requirement.md](doc/requirement.md)

## あそびかた

カステラをさわって上へスワイプ（PCはドラッグして離す）すると、奥に開いたフタへ飛んでいきます。フタの中に入れば成功。強すぎ・弱すぎ・横ブレでこぼれたり、ふちではねたりします。横にスワイプすると芝生へ、下にスワイプするとテーブルへ落ちて失敗です。ときどき手前の型にくっついているカステラは遠いので、強めに投げます。制限時間は60秒で、時間が来たら投げ残しがあっても終了です。入ったかどうかは、全部投げ終わるまで分かりません（手前のテーブルに落ちたものを除く）。

| スコア | 計算 |
| --- | --- |
| 個数 | 成功1個につき100点 |
| タイム | (60 − 秒数) × 50 × 成功率 |
| パーフェクト | 30個すべて成功で +1000点 |

## オフラインで遊ぶ

PWA なので、一度オンラインで開けば、次からは圏外でも遊べます。ホーム画面にも追加できます（iPhone / iPad は Safari の共有メニュー →「ホーム画面に追加」、Android や PC の Chrome はメニューの「インストール」）。オンラインで開いたときは、いつも最新版になります。

## 版の確認

タイトル画面の右下に、公開中の版のコミットハッシュ値と日付が出ます。

## 開発

```bash
npm install
npm run dev     # 開発サーバー
npm test        # ルールのテスト
npm run build   # dist/ に出力
```

| 場所 | 内容 |
| --- | --- |
| `src/logic/rules.ts` | スワイプ判定・飛距離・成否・スコア（難易度調整はここ） |
| `src/toss.ts` | カステラを投げる操作 |
| `src/main.ts` | 場面の流れとカメラ |
| `src/scene/` | 3Dモデル・背景・エフェクト（すべてコードで生成） |
| `src/audio.ts` | BGM・効果音（Web Audio で合成） |
| `pwa/sw.js` | オフライン用の Service Worker（保存リストはビルド時に `vite.config.ts` が埋める） |
| `tools/build_assets.py` | ロゴとサブセットフォントの生成。文言に新しい漢字を足したら再実行 |

## 使用ライブラリ・素材

- [three.js](https://threejs.org/) (MIT)
- [Mochiy Pop One](https://fonts.google.com/specimen/Mochiy+Pop+One) (SIL OFL 1.1、`src/assets/mochiy-pop-one.OFL.txt`)
