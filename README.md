# Kotoba Patch

Antigravity IDE のメニュー、設定画面、チャットを日本語にするツールです。お使いの OS に合ったインストーラーを選んでください。

## ダウンロード · v0.2.0

| OS | インストーラー | 対応 IDE | 対応バックエンド（agy） |
| --- | --- | --- | --- |
| **Mac · Apple silicon** | [Mac 版をダウンロード（DMG）](https://github.com/s260o/kotoba-patch/releases/download/v0.2.0/KotobaPatch-v0.2.0-IDE-2.9.0-Backend-1.5.23-macOS-arm64.dmg) | 2.9.0 | 1.5.23 |
| **Windows · x64** | [Windows 版をダウンロード（EXE）](https://github.com/s260o/kotoba-patch/releases/download/v0.2.0/KotobaPatch-v0.2.0-Setup-IDE-2.9.0-Backend-1.5.21-win-x64.exe) | 2.9.0 | 1.5.21 |

**Mac:** DMG を開き、**Kotoba Patch.app** を **Applications** にドラッグします。アプリケーションから起動し、バージョンの確認が終わったら **日本語化して起動** をクリックしてください。初回は日本語パックを取得し、設定・チャット画面を翻訳するため、少し時間がかかります。Node.js や Python の追加インストールは不要です。

**Mac 版の署名:** v0.2.0 はローカル署名（ad hoc）・Apple 未公証です。ダウンロードしたアプリの起動を macOS がブロックする場合があります。Intel Mac は対象外です。

**Windows:** 作業を保存して IDE を閉じ、EXE を開いて **日本語化する → IDE を起動** を選んでください。復元は同じ EXE の **元に戻す** から行えます。

初めて使う場合は、先に通常の IDE で一度チャットを開いて `agy` を準備してください。IDE と `agy` は個別に更新されます。未対応ビルドでは適用を停止します。更新後は両方のバージョンを照合してください。[すべてのリリース](https://github.com/s260o/kotoba-patch/releases)

## Mac 版の使い方

次回からも **Kotoba Patch.app → 日本語化して起動** で日本語版を開けます。専用ウィンドウのステータスバーで **Antigravity → 設定を開く** を選ぶと、日本語の設定画面が開きます。通常版は Antigravity IDE.app から起動できます。

インストーラーはユーザーの Mac にある `agy` を複製し、翻訳した複製をローカル署名します。生成物と日本語版のユーザーデータは `~/Library/Application Support/Kotoba Patch/` に保存します。アンインストールするには、専用ウィンドウを閉じて Kotoba Patch.app をゴミ箱に移します。保存先フォルダーを削除すると、日本語版で保存した設定や拡張機能も削除されます。

### 開発用 CLI から起動する

Apple silicon の Antigravity IDE 2.9.0 と agy 1.5.23 に対応しています。コマンドやステータスバーのほか、Antigravity 設定の「一般」「外観」「通知」や、チャットの名前付きの挨拶も日本語になります。

初回は IDE でチャットを一度開いて agy を準備します。Node.js 22 以降、Python 3.9 以降、macOS の `codesign` を使い、リポジトリのフォルダーで実行します。

```sh
npm ci
python3 -m venv .kotoba/macos/venv
.kotoba/macos/venv/bin/python -m pip install -r requirements.txt
node macos.mjs launch
```

初回は IDE の拡張機能ギャラリーから日本語パックを取得します。設定・チャット画面用には `~/.gemini/bin/agy` の複製に翻訳を適用し、その複製を開発用にローカル署名します。専用ウィンドウの起動時に元の実行ファイルと複製のハッシュを検証します。検証用の設定、拡張機能、バックエンドの複製はこのリポジトリの `.kotoba/macos/` に保存されます。

次回からは `node macos.mjs launch` だけで起動できます。新しく開いたウィンドウのステータスバーから **Antigravity → 設定を開く** を選ぶと、日本語の設定画面が開きます。通常の環境は普段どおり IDE を起動して使えます。

`node macos.mjs prepare` で起動せずに準備できます。`node cli.js status` と `node cli.js patch --dry-run` でビルドと辞書の一致を確認できます。アプリが標準の場所にない場合は、各コマンドに `--install-dir "/path/to/Antigravity IDE.app"` を指定してください。

## Windows install

1. Download **`KotobaPatch-v0.2.0-Setup-IDE-2.9.0-Backend-1.5.21-win-x64.exe`** from the release's **Assets** section.
2. Save your work, close Antigravity IDE, open the setup and select **日本語化する**.
3. Select **IDE を起動**. Open **Antigravity → 設定を開く** in the status bar to see the Japanese settings.

Setup installs the Japanese language pack if needed, selects Japanese and applies both patches. The initial pack download requires internet access. On a fresh IDE installation, open chat once to provision the backend. If editor menus are still in English after the first launch with a new language pack, restart the IDE once. The standard per-user setup includes the required tooling.

To restore the original files, close the IDE, open the same setup and select **元に戻す**. Verified backups are stored under `%LOCALAPPDATA%\KotobaPatch`. The Japanese language pack and display-language preference stay installed.

**Signatures and updates.** Editing the embedded settings and chat UI invalidates the Google Authenticode signature on `agy.exe`. Restoring the backup restores the signed original. Windows may identify this independently distributed setup as an unknown publisher. The backend can update separately from the IDE. Setup checks the installed files and stops on an unknown build.

## Coverage

- The IDE patches translate the settings picker, status-bar actions, command titles and extension settings.
- The Windows embedded UI dictionary covers 2,415 phrases at 3,507 display locations, including settings navigation, permissions, browser settings, model usage, chat controls and six greeting variants.
- Product names, model identifiers and user content retain their original text. New server messages may appear in English. The editor toolbar tooltip “Editor-Specific Settings” comes from an integrity-checked workbench file.

## Build and release

On an Apple silicon Mac with Xcode, Node.js 22+ and Python 3.9+, build the locally signed DMG with:

```sh
npm ci
python3 -m venv .kotoba/macos-build-env
.kotoba/macos-build-env/bin/python -m pip install 'pyinstaller==6.16.0' -r requirements.txt
.kotoba/macos-build-env/bin/python installer/build_macos.py
```

The DMG includes the native launcher and a self-contained Python/Zopfli helper. It uses the supported IDE’s Electron runtime to run the patch worker. Test the mounted image and attach the DMG from `dist/` to the matching GitHub Release.

On Windows x64 with Node.js 22+, Python 3.11+ and the .NET Framework 4.x C# compiler:

```powershell
npm.cmd ci
npm.cmd test
python installer/build.py
```

The versioned installer is written to `dist/`. The build verifies the official embedded Python runtime and Zopfli wheel by SHA-256. Release assets contain the patch, its dependencies and license notices. Antigravity is supplied by the user's installation.

**Product releases.** Set the Kotoba Patch version with `npm.cmd version <major.minor.patch> --no-git-tag-version` to update both npm manifests. Update the compatibility table and filename in this README and add a changelog entry. The build reads the product version from `package.json` and the supported IDE and backend versions from `profiles/compatibility.json`. When adding compatibility, review the build fingerprints, translation anchors and backend archive layout, then test on copies of the new build.

Publish a GitHub Release from the matching tag, such as **`v0.2.0`**. The **Build Windows setup** workflow builds and attaches the versioned EXE to that release. A mismatched release tag fails the build. A manual workflow run produces a downloadable Actions artifact for testing. [Release history](CHANGELOG.md)

## Command-line tools

Run commands from the project directory after installing the Node dependencies. For the backend CLI, also run `python -m pip install -r requirements.txt`. Close the IDE before applying or restoring patches.

| Task | IDE menus and commands | Embedded settings and chat |
| --- | --- | --- |
| Inspect | `node cli.js status` | `python backend.py status` |
| Preview | `node cli.js patch --dry-run` | `python backend.py preview` |
| Apply | `node cli.js patch` | `python backend.py apply` |
| Restore | `node cli.js restore` | `python backend.py restore` |

Use `node cli.js --help` for detection, scan and comparison commands. The IDE CLI accepts `--install-dir`; the backend CLI accepts `--executable` and `--backup-dir`. For manual installation, choose **Configure Display Language → 日本語 (ja)** in the IDE. When upgrading a dictionary on the same vendor build, restore first. For a corruption warning caused by an earlier workbench patch, close the IDE and use `node cli.js restore` to recover the verified originals.

The optional integration tests use `KOTOBA_TEST_INSTALL` for a reviewed IDE installation and `KOTOBA_TEST_BACKEND` for the original backend or its verified backup. [IDE dictionary](locales/ja.json) · [Embedded UI dictionary](locales/webview-ja.json)

## License

Kotoba Patch is an independent MIT-licensed project. Antigravity IDE and its resources belong to their respective owners. [License](LICENSE) · [Third-party notices](THIRD-PARTY-NOTICES)
