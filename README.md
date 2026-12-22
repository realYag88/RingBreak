# RING BREAK

外向きの重力がかかる球で、中心から迫るリングを崩す円形のブロック崩し。

公開ページ: https://caprame.com/

## 遊び方

- 画面下の舵輪を回すと、ギアでつながったリングとパドルが回ります。速く回して離すと、少しのあいだ惰性で回ります。
- ボールには外向きの重力がかかります。パドルで打ち返して、中央のブロックを壊します。
- 時間が経つと中心から新しいリングが生まれ、外へ押し出されます。赤い線に届くと残機を1つ使って最外周のリングが消え、残機がなくなるとゲームオーバーです。
- 壊したブロックから時々カプセルが出ます。パドルで拾うと、まとめてブロックを壊す・残機が増える・パドルが1周つながる・1回だけ球を防ぐ、のどれかの効果が出ます。
- 壊したブロックから出る経験値の粒をパドルで拾うと、レベルが上がり装備を選べます。
- STAGEモードでは、Lv5・10・15で中ボス、Lv20でラスボスのクラーケンが現れます。ボスの弾や触手の攻撃は予告のあとに来るので、よけながら白い球を当てます。ENDLESSモードは終わりなく続きます。
- 右上の歯車のボタンで一時停止と設定(ギアの組み方・ギアの感度・効果音)ができます。
- PCでは ← → キーで回転、スペースキーで発射、Escキーで一時停止。
- ゲームオーバー後に「ランキングに登録」から3文字の名前でオンラインランキングに登録できます。DAY(毎日0:00)とWEEK(毎週月曜0:00)でリセットされます(日本時間)。
- ゲームオーバー後の「共有」で、盤面とスコアの入った記録の画像をSNSに共有できます(スマホは共有メニュー、PCは画像の保存とXの投稿画面)。

## ファイル

- `index.html` … ゲーム本体(CSS・JSを含む1ファイル)
- `icon.svg` … アイコン
- `CHANGELOG.md` … 更新履歴
- `worker/index.js` … オンラインランキングのAPI(Cloudflare Workers。`GET /scores?mode=endless|stage` で DAY・WEEK の上位10件、`POST /scores` で登録)
- `wrangler.jsonc` … APIの設定(Worker名 `ringbreak`、D1 `ringbreak-ranking`、`api.caprame.com`)。main に push すると Cloudflare が自動でデプロイする
- `mascot/shark_*.png` … マスコットのサメの船長のドット絵(72×108、縁取りあり。idle・cheer・sad・panic)。v0.8.1でゲームからは外したが、今後のために残している

ベストスコア・記録・設定はこの端末のブラウザの中に保存されます(キー: `caprame-ringbreak-best`、`caprame-ringbreak-records`(ENDLESS)、`caprame-ringbreak-records-stage`(STAGE)、`caprame-ringbreak-settings`、`caprame-ringbreak-name`、`caprame-ringbreak-dev`)。

現在のバージョン: v1.5.1
