# 花合わせ 点数計算

3人で遊ぶ花札「花合わせ」の点数計算アプリです。取った札をタップするだけで、役と得点を計算します。

**アプリを開く: https://waata-k.github.io/hanafuda-hanaawase-score/**

## 使い方

1. 上の名前から、札を割り当てる人を選びます。
2. その人が取った札をタップします。もう一度タップすると戻ります。
3. 2人分を入れたら3人目を選び、「残りを全部〇〇へ」を押します。
4. 得点を確かめて「記録」を押すと、成績表に加わり次の回へ進みます。

名前、回数（3・6・9・12回戦）、特殊ルール、役の点数は「設定」で変えられます。記録はブラウザの中だけに保存されます。

## 計算方法

得点 = 札の点の合計 − 88 + 自分の役の点 × 2 − 他の2人の役の点

役と点数の初期値は[任天堂の「花合わせ」](https://www.nintendo.com/jp/others/hanafuda_kabufuda/howtoplay/hanaawase/index.html)に合わせています。

特殊ルールの扱い（初期値はすべてオフ）:

- 大場・絶場: 役の点も含めた得点全体を2倍・3倍にします。
- 七カス・六カス: 30点・20点の役として加えます。雨島役流しでは消えません。
- フケ: 手役も含めて全員0点にします。
- 雨島役流し: 柳の札を4枚取った人の、取り札の役を数えません。
- 松桐坊主を重複させない: 四光か五光ができたら松桐坊主を無効にします。

## 開発

ビルドは不要で、`index.html` を開けば動きます。計算は `score.js`、画面は `app.js` にあります。

```bash
node --test
```

## 札の画像

`cards/` の画像は [Hanafuda-Louie-Recolor](https://github.com/dotty-dev/Hanafuda-Louie-Recolor)（dotty-dev）のもので、原画は [Louie Mantia](https://commons.wikimedia.org/wiki/Category:Hanafuda_by_Louie_Mantia) の作品です。ライセンスは [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.ja) です。ファイル名だけを変更しています。
