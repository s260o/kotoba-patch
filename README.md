# Kotoba Patch

A reversible Japanese UI patch for Antigravity IDE on Windows.

| Kotoba Patch | Supported Antigravity IDE | Supported backend (`agy.exe`) | Platform |
| --- | --- | --- | --- |
| **0.1.1** | **2.9.0** | **1.5.21** | Windows x64 |

## Install

1. Download **`KotobaPatch-v0.1.1-Setup-IDE-2.9.0-Backend-1.5.21-win-x64.exe`** from the release's **Assets** section.
2. Save your work, close Antigravity IDE, open the setup and select **日本語化する**.
3. Select **IDE を起動**. Open **Antigravity → 設定を開く** in the status bar to see the Japanese settings.

Setup installs the Japanese language pack if needed, selects Japanese and applies both patches. The initial pack download requires internet access. On a fresh IDE installation, open chat once to provision the backend. If editor menus are still in English after the first launch with a new language pack, restart the IDE once. The standard per-user setup includes the required tooling.

To restore the original files, close the IDE, open the same setup and select **元に戻す**. Verified backups are stored under `%LOCALAPPDATA%\KotobaPatch`. The Japanese language pack and display-language preference stay installed.

**Signatures and updates.** Editing the embedded settings and chat UI invalidates the Google Authenticode signature on `agy.exe`. Restoring the backup restores the signed original. Windows may identify this independently distributed setup as an unknown publisher. The backend can update separately from the IDE. Setup checks the installed files and stops on an unknown build.

## Coverage

- The IDE patches translate the settings picker, status-bar actions, command titles and extension settings.
- The embedded UI dictionary covers 2,415 phrases at 3,507 display locations, including settings navigation, permissions, browser settings, model usage, chat controls and six greeting variants.
- Product names, model identifiers and user content retain their original text. New server messages may appear in English. The editor toolbar tooltip “Editor-Specific Settings” comes from an integrity-checked workbench file.

## Build and release

On Windows x64 with Node.js 22+, Python 3.11+ and the .NET Framework 4.x C# compiler:

```powershell
npm.cmd ci
npm.cmd test
python installer/build.py
```

The versioned installer is written to `dist/`. The build verifies the official embedded Python runtime and Zopfli wheel by SHA-256. Release assets contain the patch, its dependencies and license notices. Antigravity is supplied by the user's installation.

**Product releases.** Set the Kotoba Patch version with `npm.cmd version <major.minor.patch> --no-git-tag-version` to update both npm manifests. Update the compatibility table and filename in this README and add a changelog entry. The build reads the product version from `package.json` and the supported IDE and backend versions from `profiles/compatibility.json`. When adding compatibility, review the build fingerprints, translation anchors and backend archive layout, then test on copies of the new build.

Publish a GitHub Release from the matching tag, such as **`v0.1.1`**. The **Build Windows setup** workflow builds and attaches the versioned EXE to that release. A mismatched release tag fails the build. A manual workflow run produces a downloadable Actions artifact for testing. [Release history](CHANGELOG.md)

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
