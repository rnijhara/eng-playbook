import hashlib
import pathlib
import subprocess

root = pathlib.Path(__file__).resolve().parent.parent


def revision():
    def git(*args):
        return subprocess.check_output(
            ["git", *args], cwd=root, text=True, stderr=subprocess.DEVNULL
        ).strip()

    try:
        if not git("rev-parse", "--show-prefix") and not git(
            "status", "--porcelain", "--", "VERSION", "scripts", "template"
        ):
            return git("rev-parse", "--verify", "HEAD")
    except (FileNotFoundError, subprocess.CalledProcessError):
        pass

    digest = hashlib.sha256()
    for name in ("VERSION", "scripts", "template"):
        directory = root / name
        files = sorted(directory.rglob("*")) if directory.is_dir() else [directory]
        for path in files:
            if path.is_file():
                digest.update(str(path.relative_to(root)).encode() + b"\0")
                digest.update(hashlib.sha256(path.read_bytes()).digest())
    return "sha256:" + digest.hexdigest()


if __name__ == "__main__":
    print(revision())
