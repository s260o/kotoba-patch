# Changelog

## 0.2.1

- Mac 版 DMG のファイル名とリリースでの表示を Windows 版と同じ命名規則に統一しました。
- README を日本語に統一し、Mac 版のアンインストール手順を追加しました。

## 0.2.0

- Added an Apple silicon DMG for Antigravity IDE 2.9.0 and agy 1.5.23, with a Japanese launcher, build checks, localized settings and six chat greetings. The Mac app is ad-hoc signed and not notarized.
- Published separate Mac and Windows downloads. Windows x64 continues to support IDE 2.9.0 and agy 1.5.21.

## 0.1.1

Supports Antigravity IDE 2.9.0 with backend 1.5.21 on Windows x64.

- Setup displays the Kotoba Patch version in its title and both supported versions in its main window.
- The release asset filename includes the product version, IDE version, backend version and architecture. Windows file properties also show the product version.
- GitHub Releases builds check the tag against the product version before attaching the installer.

## 0.1.0

- Added the Windows setup, fixed Japanese UI dictionaries and verified backups for the IDE menus, settings and chat.
