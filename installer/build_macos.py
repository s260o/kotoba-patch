"""Build the Apple silicon DMG using the Python environment containing PyInstaller and zopfli."""
from importlib import metadata
import json
from pathlib import Path
import platform
import plistlib
import shutil
import subprocess
import sys
import sysconfig
import tempfile

ROOT = Path(__file__).resolve().parents[1]


def run(*args):
    subprocess.run(args, check=True)


def build():
    if sys.platform != "darwin" or platform.machine() != "arm64":
        raise SystemExit("Build on an Apple silicon Mac.")
    version = json.loads((ROOT / "package.json").read_text())["version"]
    profile = json.loads((ROOT / "profiles/macos-arm64.json").read_text())
    name = f'KotobaPatch-v{version}-Setup-IDE-{profile["version"]}-Backend-{profile["backendUi"]["version"]}-macOS-arm64.dmg'
    output = ROOT / "dist"
    output.mkdir(exist_ok=True)
    with tempfile.TemporaryDirectory(prefix="kotoba-build-") as temp:
        work = Path(temp)
        image = work / "image"
        app = image / "Kotoba Patch.app"
        executables = app / "Contents/MacOS"
        patch = app / "Contents/Resources/patch"
        licenses = app / "Contents/Resources/Licenses"
        executables.mkdir(parents=True)
        licenses.mkdir(parents=True)
        patch.mkdir()
        for name_in_patch in ["macos.mjs", "backend.py", "package.json", "LICENSE", "THIRD-PARTY-NOTICES"]:
            shutil.copy2(ROOT / name_in_patch, patch)
        for folder in ["src", "profiles", "locales", "node_modules/acorn"]:
            shutil.copytree(ROOT / folder, patch / folder)
        shutil.copy2(Path(sysconfig.get_path("stdlib")) / "LICENSE.txt", licenses / "Python.txt")
        for dist, filename in [("PyInstaller", "COPYING.txt"), ("zopfli", "COPYING")]:
            package = metadata.distribution(dist)
            source = next(f for f in package.files if f.name == filename)
            shutil.copy2(package.locate_file(source), licenses / (dist + ".txt"))

        run(sys.executable, "-m", "PyInstaller", "--onefile", "--noconfirm", "--log-level", "WARN",
            "--name", "kotoba-backend", "--distpath", executables, "--workpath", work / "pybuild",
            "--specpath", work, "--hidden-import", "zopfli.zlib", ROOT / "backend.py")
        run("xcrun", "swiftc", "-O", "-target", "arm64-apple-macos13.0", "-module-cache-path", work / "swift",
            ROOT / "installer/macos/Launcher.swift", "-o", executables / "Kotoba Patch")
        info = {"CFBundleName": "Kotoba Patch", "CFBundleDisplayName": "Kotoba Patch",
                "CFBundleIdentifier": "dev.kotoba.patch", "CFBundleExecutable": "Kotoba Patch",
                "CFBundlePackageType": "APPL", "CFBundleShortVersionString": version, "CFBundleVersion": version,
                "LSMinimumSystemVersion": "13.0", "NSHighResolutionCapable": True}
        (app / "Contents/Info.plist").write_bytes(plistlib.dumps(info))
        run("/usr/bin/codesign", "--force", "--sign", "-", executables / "kotoba-backend")
        run("/usr/bin/codesign", "--force", "--sign", "-", app)
        run("/usr/bin/codesign", "--verify", "--deep", "--strict", app)
        (image / "Applications").symlink_to("/Applications")
        run("hdiutil", "create", "-quiet", "-volname", "Kotoba Patch", "-srcfolder", image,
            "-format", "UDZO", work / name)
        run("hdiutil", "verify", "-quiet", work / name)
        shutil.copy2(work / name, output / name)
    print(output / name)


if __name__ == "__main__":
    build()
