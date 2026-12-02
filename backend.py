"""Localize the embedded UI in the reviewed Windows agy backend."""
import argparse
from contextlib import contextmanager
import ctypes
import hashlib
import io
import json
import os
from pathlib import Path
import shutil
import struct
import subprocess
import sys
import tempfile
import zipfile
import zlib

ROOT = Path(__file__).resolve().parent
PROFILE = json.loads((ROOT / "profiles/compatibility.json").read_text(encoding="utf-8"))
ORIGINAL = PROFILE["backendSha512"]
ZIP_START = 217657294
ZIP_LENGTH = 6343274
LOCAL_HEADER = 217807404 - ZIP_START
CENTRAL_HEADER = 223956338 - ZIP_START


def digest(path):
    with path.open("rb") as file:
        return hashlib.file_digest(file, "sha512").hexdigest()


def read_archive(path):
    with path.open("rb") as file:
        file.seek(ZIP_START)
        return file.read(ZIP_LENGTH)


def translate_archive(original, node="node"):
    with zipfile.ZipFile(io.BytesIO(original)) as source:
        info = source.getinfo("main.js")
        if info.header_offset != LOCAL_HEADER or info.compress_type != zipfile.ZIP_DEFLATED:
            raise ValueError("Unsupported main.js entry")
        result = subprocess.run(
            [node, str(ROOT / "src/backend-ui.mjs")], input=source.read(info),
            stdout=subprocess.PIPE, check=True,
        )
        translated = result.stdout
        try:
            from zopfli.zlib import compress
        except ImportError as exc:
            raise ValueError("Install zopfli with python -m pip install -r requirements.txt") from exc
        payload = compress(translated, numiterations=2)[2:-4]
        if len(payload) > info.compress_size:
            raise ValueError("The translated resource exceeds the available space")
        edited = bytearray(original)
        name_length, extra_length = struct.unpack_from("<HH", original, LOCAL_HEADER + 26)
        start = LOCAL_HEADER + 30 + name_length + extra_length
        if original[CENTRAL_HEADER:CENTRAL_HEADER + 4] != b"PK\x01\x02" or original[CENTRAL_HEADER + 46:CENTRAL_HEADER + 53] != b"main.js":
            raise ValueError("Unexpected ZIP directory")
        edited[start:start + info.compress_size] = payload.ljust(info.compress_size, b"\x00")
        fields = (zlib.crc32(translated), len(payload), len(translated))
        for offset in (LOCAL_HEADER + 14, CENTRAL_HEADER + 16):
            struct.pack_into("<III", edited, offset, *fields)
        with zipfile.ZipFile(io.BytesIO(edited)) as check:
            if check.namelist() != source.namelist():
                raise ValueError("Archive directory changed")
            for entry in source.infolist():
                expected = translated if entry.filename == "main.js" else source.read(entry)
                if check.read(entry.filename) != expected:
                    raise ValueError("Archive validation failed for " + entry.filename)
        return edited


@contextmanager
def temporary(directory):
    with tempfile.NamedTemporaryFile(dir=directory, prefix=".kotoba-", suffix=".tmp", delete=False) as f:
        path = Path(f.name)
    try:
        yield path
    finally:
        path.unlink(missing_ok=True)


@contextmanager
def locked(directory):
    directory.mkdir(parents=True, exist_ok=True)
    lock = directory / "operation.lock"
    with lock.open("x", encoding="ascii") as file:
        file.write(str(os.getpid()))
    try:
        yield
    finally:
        lock.unlink()


def write_image(original, staged, archive):
    shutil.copyfile(original, staged)
    with staged.open("r+b") as out:
        out.seek(ZIP_START)
        out.write(archive)
        out.flush()
        os.fsync(out.fileno())


def copy_verified(original, target, expected):
    shutil.copyfile(original, target)
    if digest(target) != expected:
        raise ValueError("Copy verification failed")


def install(staged, target, expected):
    if digest(target) != expected:
        raise ValueError("The installation changed during the operation")
    # ReplaceFile preserves the target's Windows attributes and ACL.
    if os.name == "nt":
        replace = ctypes.WinDLL("kernel32", use_last_error=True).ReplaceFileW
        replace.argtypes = [ctypes.c_wchar_p, ctypes.c_wchar_p, ctypes.c_wchar_p,
                            ctypes.c_uint32, ctypes.c_void_p, ctypes.c_void_p]
        if not replace(str(target), str(staged), None, 0, None, None):
            raise ctypes.WinError(ctypes.get_last_error())
    else:
        os.replace(staged, target)


def run(args):
    target = args.executable.resolve(strict=True)
    identity = hashlib.sha256(os.path.normcase(str(target)).encode()).hexdigest()[:16]
    directory = args.backup_dir or Path(os.environ["LOCALAPPDATA"]) / "KotobaPatch" / ("backend-" + PROFILE["backendVersion"]) / identity
    backup = directory / "agy.exe.original"
    receipt = directory / "manifest.json"
    def state():
        current = digest(target)
        if current == ORIGINAL:
            return "original", current
        if receipt.is_file() and json.loads(receipt.read_text())["localized"] == current:
            return "localized", current
        return "unrecognized", current

    if args.command == "status":
        print(state()[0], str(target))
        print("Backup:", backup)
        return
    if args.command == "preview":
        if state()[0] != "original":
            raise ValueError("Preview requires the reviewed original")
        translate_archive(read_archive(target), args.node)
        print("Validated all embedded files. Preview complete.")
        return
    with locked(directory):
        status, current = state()
        if status == "unrecognized":
            raise ValueError("Unrecognized backend. This version requires its own profile.")
        if args.command == "restore" and status == "original":
            print("Already original.")
            return
        if status == "localized" and (not backup.exists() or digest(backup) != ORIGINAL):
            raise ValueError("Original backup is missing or damaged")
        if args.command == "apply" and status == "localized":
            print("Already localized. Restore before applying an updated dictionary.")
            return
        with temporary(target.parent) as staged:
            if args.command == "apply":
                archive = translate_archive(read_archive(target), args.node)
                if not backup.exists():
                    with temporary(directory) as pending:
                        copy_verified(target, pending, ORIGINAL)
                        os.replace(pending, backup)
                if digest(backup) != ORIGINAL:
                    raise ValueError("Backup does not match the reviewed original")
                write_image(backup, staged, archive)
                expected = digest(staged)
                with temporary(directory) as pending:
                    pending.write_text(json.dumps({"original": ORIGINAL, "localized": expected}), encoding="ascii")
                    os.replace(pending, receipt)
            else:
                copy_verified(backup, staged, ORIGINAL)
                expected = ORIGINAL
            install(staged, target, current)
            if digest(target) != expected:
                raise ValueError("Installed file verification failed")
        print(("Localized" if args.command == "apply" else "Restored"), str(target))
        print("Verified original backup:", backup)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["status", "preview", "apply", "restore"])
    parser.add_argument("--executable", type=Path, default=Path.home() / ".gemini/bin/agy.exe")
    parser.add_argument("--backup-dir", type=Path)
    parser.add_argument("--node", default="node", help="Node-compatible executable for the UI translator")
    try:
        run(parser.parse_args())
    except (OSError, ValueError, KeyError, subprocess.CalledProcessError) as error:
        sys.exit(str(error))
