"""Build the versioned Windows x64 setup after npm ci."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import urllib.request
import zipfile

ROOT = Path(__file__).resolve().parents[1]
CACHE = ROOT / ".kotoba/setup-build"
PYTHON = "python-3.12.10-embed-amd64.zip"
WHEEL = "zopfli-0.2.3.post1-cp312-cp312-win_amd64.whl"


def verify(file, expected):
    if hashlib.sha256(file.read_bytes()).hexdigest() != expected:
        raise SystemExit(f"Unexpected download hash. Remove {file} and retry.")


def build(release_tag=None):
    version = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))["version"]
    profile = json.loads((ROOT / "profiles/compatibility.json").read_text(encoding="utf-8"))
    ide, backend = profile["version"], profile["backendVersion"]
    for number in (version, ide, backend):
        if not re.fullmatch(r"(?:0|[1-9][0-9]*)(?:\.(?:0|[1-9][0-9]*)){2}", number):
            raise SystemExit(f"Expected a major.minor.patch version, got {number!r}")
    if any(int(part) > 65534 for part in version.split(".")):
        raise SystemExit("The product version exceeds the Windows file version limit.")
    if release_tag is not None and release_tag != f"v{version}":
        raise SystemExit(f"Release tag {release_tag!r} must match package.json (v{version}).")
    filename = f"KotobaPatch-v{version}-Setup-IDE-{ide}-Backend-{backend}-win-x64.exe"
    CACHE.mkdir(parents=True, exist_ok=True)
    runtime = CACHE / PYTHON
    if not runtime.exists():
        urllib.request.urlretrieve("https://www.python.org/ftp/python/3.12.10/" + PYTHON, runtime)
    verify(runtime, "4acbed6dd1c744b0376e3b1cf57ce906f9dc9e95e68824584c8099a63025a3c3")
    wheel = CACHE / WHEEL
    if not wheel.exists():
        subprocess.run([sys.executable, "-m", "pip", "download", "zopfli==0.2.3.post1",
                        "--only-binary=:all:", "--no-deps", "--platform", "win_amd64",
                        "--python-version", "312", "--implementation", "cp", "--abi", "cp312",
                        "--dest", str(CACHE)], check=True)
    verify(wheel, "4e50ffac74842c1c1018b9b73875a0d0a877c066ab06bf7cccbaa84af97e754f")
    bundle = CACHE / "payload.zip"
    with zipfile.ZipFile(bundle, "w", zipfile.ZIP_DEFLATED, compresslevel=9) as payload:
        for pattern in ("backend.py", "package.json", "LICENSE", "THIRD-PARTY-NOTICES", "installer/worker.mjs",
                        "src/*.js", "src/*.mjs", "locales/*.json", "profiles/*.json"):
            for file in ROOT.glob(pattern):
                payload.write(file, file.relative_to(ROOT))
        for file in ("package.json", "LICENSE", "dist/acorn.js", "dist/acorn.mjs"):
            name = "node_modules/acorn/" + file
            payload.write(ROOT / name, name)
        # Both redistributables ship their license notices alongside the runtime.
        for archive in (runtime, wheel):
            with zipfile.ZipFile(archive) as source:
                for name in source.namelist():
                    if not name.endswith("/"):
                        payload.writestr("runtime/" + name, source.read(name))
    metadata = CACHE / "ReleaseInfo.g.cs"
    metadata.write_text(f'''using System.Reflection;
[assembly: AssemblyTitle("Kotoba Patch Setup")]
[assembly: AssemblyProduct("Kotoba Patch")]
[assembly: AssemblyDescription("Japanese UI for Antigravity IDE {ide} and backend {backend} (Windows x64)")]
[assembly: AssemblyVersion("{version}.0")]
[assembly: AssemblyFileVersion("{version}.0")]
[assembly: AssemblyInformationalVersion("{version}")]
internal static class ReleaseInfo {{
    public const string Version = "{version}";
    public const string Ide = "{ide}";
    public const string Backend = "{backend}";
}}
''', encoding="utf-8")
    output = ROOT / "dist" / filename
    output.parent.mkdir(exist_ok=True)
    compiler = Path(os.environ["WINDIR"]) / "Microsoft.NET/Framework64/v4.0.30319/csc.exe"
    subprocess.run([str(compiler), "/nologo", "/target:winexe", "/platform:x64", "/optimize+",
                    "/utf8output", "/codepage:65001", "/reference:System.Windows.Forms.dll",
                    "/reference:System.Drawing.dll", "/reference:System.IO.Compression.dll",
                    "/reference:System.IO.Compression.FileSystem.dll", "/resource:" + str(bundle) + ",payload.zip",
                    "/out:" + str(output), str(metadata), str(ROOT / "installer/Setup.cs")], check=True)
    print(f"{output.name}: {output.stat().st_size:,} bytes")
    if "GITHUB_OUTPUT" in os.environ:
        with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as stream:
            print(f"filename={filename}", file=stream)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--release-tag", help="Require a Git tag matching the product version")
    build(parser.parse_args().release_tag)
