# Kotoba Patch

Antigravity IDE のメニュー、設定画面、チャットを日本語で使うためのパッチです。

## ダウンロード（v0.2.1）

| OS | インストーラー | 対応する Antigravity IDE | 対応するバックエンド（agy） |
| --- | --- | --- | --- |
| Mac（Apple silicon） | [Mac 版をダウンロード（DMG）](https://github.com/s260o/kotoba-patch/releases/download/v0.2.1/KotobaPatch-v0.2.1-Setup-IDE-2.9.0-Backend-1.5.23-macOS-arm64.dmg) | 2.9.0 | 1.5.23 |
| Windows（x64） | [Windows 版をダウンロード（EXE）](https://github.com/s260o/kotoba-patch/releases/download/v0.2.1/KotobaPatch-v0.2.1-Setup-IDE-2.9.0-Backend-1.5.21-win-x64.exe) | 2.9.0 | 1.5.21 |

初めて使う場合は、通常の Antigravity IDE で一度チャットを開いてください。設定画面とチャットを表示するバックエンド `agy` が準備されます。IDE と `agy` は個別に更新されるため、インストーラーは両方を確認し、未対応のビルドでは適用を停止します。[すべてのリリース](https://github.com/s260o/kotoba-patch/releases)

## Mac 版のインストールと起動

1. DMG を開き、**Kotoba Patch.app** を隣の **Applications（アプリケーション）** にドラッグします。
2. 「アプリケーション」から **Kotoba Patch** を開き、互換性の確認が終わったら **日本語化して起動** をクリックします。初回は日本語パックのダウンロードと翻訳に少し時間がかかります。
3. 新しく開いたウィンドウのステータスバーで **Antigravity → 設定を開く** を選ぶと、日本語の設定画面が開きます。次回からも **Kotoba Patch** で起動してください。

Mac 版は手元にある `agy` を複製し、翻訳した複製にローカル署名します。Node.js や Python の追加インストールは不要です。v0.2.1 の配布アプリはローカル署名（ad hoc）・Apple 未公証のため、macOS が起動をブロックする場合があります。対応機種は Apple silicon 搭載 Mac です。

## Mac のパッチを削除する（アンインストール）

**通常の IDE に戻すだけなら**、Kotoba Patch から開いた専用ウィンドウを閉じ、**Antigravity IDE.app** を直接起動してください。後でもう一度日本語版を使えます。

**DMG からインストールしたパッチを完全に削除する場合**は、Finder で次の操作を行います。

1. 作業を保存し、日本語版の専用ウィンドウをすべて閉じ、**Kotoba Patch** を終了します。
2. Finder の「アプリケーション」で **Kotoba Patch.app** をゴミ箱に移します。
3. Finder で **移動 → フォルダへ移動**（⇧⌘G）を選び、`~/Library/Application Support/` と入力します。その中の **Kotoba Patch** フォルダーをゴミ箱に移します。これで翻訳済みのバックエンド、専用の日本語パック、専用ウィンドウの設定や拡張機能も削除されます。残したい設定があれば、この操作の前に保存してください。

通常版の **Antigravity IDE.app** と元の `~/.gemini/bin/agy` は、そのまま使えます。開発用 CLI でも試した方は、リポジトリ内の `.kotoba/macos/` が CLI 版の既定の保存先です。CLI 版の設定や生成物も削除したい場合は、そのフォルダーをゴミ箱に移してください。

## Windows 版のインストールと復元

1. 上の表から Windows 版の EXE をダウンロードします。作業を保存して IDE を閉じます。
2. EXE を開き、**日本語化する** を選びます。セットアップが必要に応じて日本語パックを取得し、表示言語を設定して、IDE とバックエンドの両方にパッチを適用します。初回の取得にはインターネット接続が必要です。標準のユーザー別インストール環境には必要なツールが含まれています。
3. **IDE を起動** を選び、ステータスバーから **Antigravity → 設定を開く** を開きます。日本語パックを初めて入れた直後にメニューが英語のままなら、IDE を一度再起動してください。

**元に戻すには**、IDE を閉じ、同じ EXE を開いて **元に戻す** を選びます。元のファイルは `%LOCALAPPDATA%\KotobaPatch` にある検証済みバックアップから復元されます。日本語パックと表示言語の設定は保持されます。

設定・チャット画面の変更により、パッチ適用中は `agy.exe` の Google Authenticode 署名が無効になります。復元すると元の署名も戻ります。セットアップは独立して配布しているため、Windows が「不明な発行元」と表示する場合があります。

## 日本語化の範囲

- IDE の設定メニュー、ステータスバーの操作、コマンド名、拡張機能の設定を翻訳します。
- 埋め込み画面では、設定の「一般」「外観」「通知」、権限やブラウザーの設定、モデル使用量、チャット操作、名前の有無に応じた挨拶などを翻訳します。Windows 版では 2,415 種類の文言が 3,507 か所で使われています。
- 製品名、モデルの識別子、ユーザーが入力した内容は元の表記を保ちます。サーバーから届く新しいメッセージは英語で表示される場合があります。ツールバーの「Editor-Specific Settings」は IDE が整合性を検証するファイルに含まれるため、英語表記です。

## 開発用のコマンド

### Mac でソースから起動する

Apple silicon 搭載 Mac で Node.js 22 以降、Python 3.9 以降、macOS の `codesign` を使います。リポジトリのフォルダーで実行してください。

```sh
npm ci
python3 -m venv .kotoba/macos/venv
.kotoba/macos/venv/bin/python -m pip install -r requirements.txt
node macos.mjs launch
```

次回からは `node macos.mjs launch` で起動できます。`node macos.mjs prepare` は翻訳済みの複製を準備するところまで実行します。`node cli.js status` でビルドを確認し、`node cli.js patch --dry-run` で辞書の一致を確認できます。IDE を別の場所に置いた場合は `--install-dir "/path/to/Antigravity IDE.app"` で指定してください。

### Windows でパッチを操作する

リポジトリのフォルダーで `npm ci` を実行します。バックエンドを操作する場合は `python -m pip install -r requirements.txt` も実行してください。適用・復元の前に IDE を閉じます。

| 操作 | IDE のメニューとコマンド | 埋め込みの設定・チャット画面 |
| --- | --- | --- |
| 状態を確認 | `node cli.js status` | `python backend.py status` |
| 適用内容を確認 | `node cli.js patch --dry-run` | `python backend.py preview` |
| 適用 | `node cli.js patch` | `python backend.py apply` |
| 復元 | `node cli.js restore` | `python backend.py restore` |

検出・スキャン・比較のコマンドは `node cli.js --help` に表示されます。IDE の場所は `--install-dir`、バックエンドの実行ファイルとバックアップ先は `--executable` と `--backup-dir` で指定できます。手動で日本語に切り替えるには、IDE で **Configure Display Language → 日本語 (ja)** を選びます。

同じビルドで翻訳辞書を更新するときは、先に元の状態に戻します。以前のパッチで IDE の破損警告が出ている場合は、IDE を閉じて `node cli.js restore` を実行すると、検証済みの元ファイルが復元されます。

### 実機を使うテスト

`npm test` でテストを実行します。実機を使うテストでは、`KOTOBA_TEST_INSTALL` に対応する IDE の場所を指定します。Windows では `KOTOBA_TEST_BACKEND` に元のバックエンドまたは検証済みバックアップを、Mac では `KOTOBA_TEST_MAC_BACKEND` に元の `agy` を指定できます。[IDE の翻訳辞書](locales/ja.json) · [埋め込み画面の翻訳辞書](locales/webview-ja.json)

## インストーラーのビルドと配布

**Mac 版**は、Xcode、Node.js 22 以降、Python 3.9 以降を用意した Apple silicon 搭載 Mac でビルドします。

```sh
npm ci
python3 -m venv .kotoba/macos-build-env
.kotoba/macos-build-env/bin/python -m pip install 'pyinstaller==6.16.0' -r requirements.txt
.kotoba/macos-build-env/bin/python installer/build_macos.py
```

生成した DMG にはランチャーと、Python・Zopfli を同梱した処理用プログラムが入ります。パッチの適用には、対応する IDE の Electron ランタイムを使います。`dist/` の DMG をマウントして動作を確認し、該当する GitHub リリースに添付します。

**Windows 版**は、Node.js 22 以降、Python 3.11 以降、.NET Framework 4.x の C# コンパイラを用意した x64 環境でビルドします。

```powershell
npm.cmd ci
npm.cmd test
python installer/build.py
```

ビルド時に公式の組み込み Python ランタイムと Zopfli の配布パッケージを SHA-256 で検証し、バージョン付き EXE を `dist/` に出力します。配布物にはパッチ、依存ライブラリ、ライセンス表記を含めます。Antigravity 本体は利用者のインストール環境にあるものを使います。

**新版を公開するとき**は、`npm version <major.minor.patch> --no-git-tag-version` で `package.json` と `package-lock.json` を更新し、README の対応表・ダウンロードリンクと変更履歴を更新します。対応ビルドの情報は Windows 版が `profiles/compatibility.json`、Mac 版が `profiles/macos-arm64.json` にあります。新しいビルドに対応するときは、ファイルのハッシュ、翻訳対象の位置、バックエンド内のアーカイブ構造を確認し、新しいビルドの複製でテストしてください。

製品バージョンと同じタグ（例：`v0.2.1`）で GitHub リリースを公開すると、**Build Windows setup** が EXE をビルドして自動で添付します。タグと製品バージョンが一致しない場合はビルドが停止します。手動実行では、動作確認用の EXE を GitHub Actions の成果物からダウンロードできます。[変更履歴](CHANGELOG.md)

## ライセンス

Kotoba Patch は MIT ライセンスで公開している独立プロジェクトです。Antigravity IDE とそのリソースの権利は各権利者に帰属します。[ライセンス](LICENSE) · [第三者のライセンス表記](THIRD-PARTY-NOTICES)
