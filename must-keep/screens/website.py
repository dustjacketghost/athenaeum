#!/usr/bin/env python3
"""Takes screenshots of the website's main screens before and after a change, and compares them.

  python3 must-keep/screens/website.py --before origin/main --after HEAD --out /tmp/screens

Builds both versions as the Dockerfile does, starts each on its own copy of a made-up library and
photographs the screens in website.json. The second version starts from the first one's database, so
its database updates run too. Look at <out>/changes: report.md and one picture per changed screen.

  --serve before     leaves that version running on http://127.0.0.1:6270 (for the app's screens)

Needs PostgreSQL with pgvector (apt-get install postgresql-16-pgvector), Node, pnpm and Playwright.
Everything it makes is in <out>.
"""

import argparse
import json
import os
import shutil
import signal
import struct
import subprocess
import sys
import time
import urllib.error
import urllib.request
import zipfile
import zlib
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
PORT, DB_PORT = 6270, 6271
USER = {"username": "reader", "name": "Robin Reader", "email": "reader@example.com", "password": "MadeUp-Pass-1"}
BOOKS = [
    ("Emma", "Jane Austen", None, "Romance", 1815, "read"),
    ("Persuasion", "Jane Austen", None, "Romance", 1817, "reading"),
    ("Dracula", "Bram Stoker", None, "Horror", 1897, "want_to_read"),
    ("Frankenstein", "Mary Shelley", None, "Horror", 1818, "read"),
    ("Jane Eyre", "Charlotte Brontë", None, "Romance", 1847, "want_to_read"),
    ("Anne of Green Gables", "L. M. Montgomery", ("Anne of Green Gables", 1), "Classics", 1908, "read"),
    ("Anne of Avonlea", "L. M. Montgomery", ("Anne of Green Gables", 2), "Classics", 1909, "reading"),
    ("Anne of the Island", "L. M. Montgomery", ("Anne of Green Gables", 3), "Classics", 1915, None),
    ("A Study in Scarlet", "Arthur Conan Doyle", ("Sherlock Holmes", 1), "Mystery", 1887, "read"),
    ("The Sign of the Four", "Arthur Conan Doyle", ("Sherlock Holmes", 2), "Mystery", 1890, None),
    ("The Hound of the Baskervilles", "Arthur Conan Doyle", ("Sherlock Holmes", 5), "Mystery", 1902, None),
    ("The Time Machine", "H. G. Wells", None, "Science Fiction", 1895, "abandoned"),
]
DOCKED = [("Little Women", "Louisa May Alcott", None, "Classics", 1868, None), ("Middlemarch", "George Eliot", None, "Classics", 1871, None)]

started = time.time()


def say(text):
    print(f"[{int(time.time() - started):4d}s] {text}", flush=True)


def run(*args, cwd=ROOT, env=None, quiet=True, **more):
    done = subprocess.run([str(a) for a in args], cwd=cwd, env={**os.environ, **(env or {})}, capture_output=quiet, text=True, **more)
    if done.returncode:
        raise SystemExit(f"{' '.join(map(str, args))} failed\n{(done.stdout or '')[-3000:]}\n{(done.stderr or '')[-3000:]}")
    return done.stdout


# --- made-up books --------------------------------------------------------


def cover(seed):
    """A 400x600 PNG with two soft colors, so every book looks different."""
    a, b = [(seed * n) % 200 + 30 for n in (37, 73, 151)], [(seed * n) % 200 + 30 for n in (91, 17, 59)]
    rows = b"".join(b"\0" + bytes(int(a[c] + (b[c] - a[c]) * y / 600) for c in range(3)) * 400 for y in range(600))
    chunk = lambda kind, data: struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data))
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", 400, 600, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(rows)) + chunk(b"IEND", b"")


def write_epub(path, number, book):
    title, author, series, genre, year, _ = book
    extra = f'<meta name="calibre:series" content="{series[0]}"/><meta name="calibre:series_index" content="{series[1]}"/>' if series else ""
    opf = f"""<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">made-up-{number}</dc:identifier><dc:title>{title}</dc:title>
<dc:creator>{author}</dc:creator><dc:language>en</dc:language><dc:subject>{genre}</dc:subject><dc:publisher>Made Up Press</dc:publisher>
<dc:date>{year}-05-01</dc:date><dc:description>&lt;p&gt;A made-up description of &lt;b&gt;{title}&lt;/b&gt;, long enough to fill a few lines on the page so that the layout has something to hold.&lt;/p&gt;</dc:description>
<meta name="cover" content="cover"/>{extra}</metadata>
<manifest><item id="cover" href="cover.png" media-type="image/png" properties="cover-image"/><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
<item id="c1" href="c1.xhtml" media-type="application/xhtml+xml"/></manifest><spine><itemref idref="c1"/></spine></package>"""
    page = '<?xml version="1.0"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>{0}</title></head><body>{1}</body></html>'
    path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(path, "w") as epub:
        epub.writestr("mimetype", "application/epub+zip")
        epub.writestr("META-INF/container.xml", '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="c.opf" media-type="application/oebps-package+xml"/></rootfiles></container>')
        epub.writestr("c.opf", opf)
        epub.writestr("nav.xhtml", page.format(title, '<nav epub:type="toc"><ol><li><a href="c1.xhtml">Chapter 1</a></li></ol></nav>'))
        epub.writestr("c1.xhtml", page.format(title, "<h1>Chapter 1</h1>" + "<p>Some made-up words for this chapter.</p>" * 200))
        epub.writestr("cover.png", cover(number))
    # Old files, so that the scan doesn't wait to see if they are still being copied.
    os.utime(path, (1700000000 + number, 1700000000 + number))


# --- the two versions -----------------------------------------------------


def check_out(ref, folder):
    wanted = run("git", "rev-parse", f"{ref}^{{commit}}").strip()
    if folder.exists() and run("git", "rev-parse", "HEAD", cwd=folder).strip() != wanted:
        run("git", "worktree", "remove", "--force", folder)
    if not folder.exists():
        run("git", "worktree", "add", "--detach", folder, wanted)
    if not (folder / "server/node_modules").exists():
        run("pnpm", "install", "--frozen-lockfile", "--ignore-scripts", "--prefer-offline", cwd=folder)


def build(folder):
    if (folder / "server/public/index.html").exists():
        return
    # An earlier run that stopped halfway leaves the renamed files behind.
    run("git", "checkout", "--", ".", cwd=folder)
    run("git", "clean", "-fdq", "client", cwd=folder)
    pnpm = ("pnpm", "--config.verify-deps-before-run=false", "--filter")
    for package in ("@bookorbit/types", "@bookorbit/plugin-api"):
        run(*pnpm, package, "run", "build", cwd=folder)
    for script in ("client/fork-brand/rebrand.mjs", "client/fork-icons/apply.mjs"):
        if (folder / script).exists():
            run("node", script, "client", cwd=folder)
    memory = {"NODE_OPTIONS": "--max-old-space-size=5120"}
    with ThreadPoolExecutor() as pool:
        list(pool.map(lambda job: run(*pnpm, *job, cwd=folder, env=memory), [("client", "run", "build-only"), ("server", "run", "build")]))
    shutil.copytree(folder / "client/dist", folder / "server/public")
    say(f"{folder.name}: built")


# --- the database ---------------------------------------------------------


class Database:
    def __init__(self, folder):
        self.folder = folder
        self.bin = sorted(Path("/usr/lib/postgresql").glob("*/bin"))[-1]
        self.as_user = ["runuser", "-u", "postgres", "--"] if os.geteuid() == 0 else []

    def __enter__(self):
        self.folder.mkdir(parents=True, exist_ok=True)
        if self.as_user:
            shutil.chown(self.folder, "postgres")
        if not (self.folder / "data").exists():
            run(*self.as_user, self.bin / "initdb", "-D", self.folder / "data", "-U", "postgres", "-A", "trust", cwd="/")
        # Its output goes to the log: a pipe would stay open as long as the server runs.
        options = f"-p {DB_PORT} -k {self.folder} -c listen_addresses=127.0.0.1 -c fsync=off"
        subprocess.run([*self.as_user, str(self.bin / "pg_ctl"), "-D", str(self.folder / "data"), "-l", str(self.folder / "log"), "-o", options, "-w", "start"], cwd="/", check=True, stdout=subprocess.DEVNULL)
        return self

    def __exit__(self, *_):
        run(*self.as_user, self.bin / "pg_ctl", "-D", self.folder / "data", "-m", "fast", "stop", cwd="/")

    def sql(self, text, database="postgres"):
        return run(self.bin / "psql", "-h", "127.0.0.1", "-p", DB_PORT, "-U", "postgres", "-v", "ON_ERROR_STOP=1", "-Atc", text, database, cwd="/")


# --- the server -----------------------------------------------------------


class Server:
    def __init__(self, folder, database, data, log):
        self.folder, self.log = folder, log
        self.env = {
            "NODE_ENV": "production",
            "PORT": str(PORT),
            "HOST": "127.0.0.1",
            "DATABASE_URL": f"postgres://postgres@127.0.0.1:{DB_PORT}/{database}",
            "APP_DATA_PATH": str(data),
            "BACKUP_PATH": str(data / "backups"),
            "SETUP_BOOTSTRAP_TOKEN": "made-up",
            "JWT_SECRET": "made-up-for-screenshots-only-0123456789",
            "TZ": "America/Chicago",
        }

    def __enter__(self):
        run("node", "dist/scripts/migrate.js", cwd=self.folder / "server", env=self.env)
        self.process = subprocess.Popen(["node", "dist/main.js"], cwd=self.folder / "server", env={**os.environ, **self.env}, stdout=open(self.log, "w"), stderr=subprocess.STDOUT)
        for _ in range(120):
            if self.process.poll() is not None:
                break
            try:
                urllib.request.urlopen(f"http://127.0.0.1:{PORT}/api/v1/health", timeout=2)
                return self
            except OSError:
                time.sleep(0.5)
        raise SystemExit(f"The server did not start:\n{Path(self.log).read_text()[-3000:]}")

    def __exit__(self, *_):
        self.process.send_signal(signal.SIGTERM)
        try:
            self.process.wait(15)
        except subprocess.TimeoutExpired:
            self.process.kill()


def call(method, path, body=None, token=None, headers=None):
    request = urllib.request.Request(f"http://127.0.0.1:{PORT}/api/v1{path}", method=method, data=None if body is None else json.dumps(body).encode())
    for key, value in {"Content-Type": "application/json", **({"Authorization": f"Bearer {token}"} if token else {}), **(headers or {})}.items():
        request.add_header(key, value)
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            return json.loads(response.read() or b"null")
    except urllib.error.HTTPError as error:
        raise SystemExit(f"{method} {path}: {error.code} {error.read().decode()[:500]}")


def fill(books, data, database, name):
    """Signs the made-up reader up, scans the books in and gives some a reading status."""
    for number, book in enumerate(BOOKS):
        write_epub(books / book[1] / book[0] / f"{book[0]}.epub", number + 1, book)
    token = call("POST", "/auth/setup", USER, headers={"x-setup-token": "made-up"})["accessToken"]
    call("POST", "/libraries", {"name": "Books", "icon": "book", "folders": [str(books)]}, token)  # which scans it, too
    for _ in range(120):
        found = dict(line.split("|")[::-1] for line in database.sql("select b.id, m.title from books b join book_metadata m on m.book_id = b.id", name).splitlines())
        if all(book[0] in found for book in BOOKS):
            break
        time.sleep(0.5)
    else:
        raise SystemExit(f"Not every book was scanned in: {sorted(found)}")
    for title, *_, status in BOOKS:
        if status:
            call("PATCH", f"/books/{found[title]}/status", {"status": status}, token)
    for number, book in enumerate(DOCKED):
        write_epub(data / "book-dock" / f"{book[0]}.epub", 40 + number, book)
    call("PATCH", "/users/me/settings", {"settings": {"onboarding": {"tourCompleted": True}}}, token)
    time.sleep(8)
    return found


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--before", default="origin/main")
    parser.add_argument("--after", default="HEAD")
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--serve", choices=["before"])
    args = parser.parse_args()
    out = args.out.resolve()
    if out.is_relative_to(ROOT):
        raise SystemExit("Pick a folder outside the repository")
    out.mkdir(parents=True, exist_ok=True)
    versions = [("before", args.before)] + ([] if args.serve else [("after", args.after)])
    for name, ref in versions:
        check_out(ref, out / name)
    say("packages installed")
    for name, _ in versions:
        build(out / name)

    data, books = out / "data", out / "books"
    for folder in (data, books, out / "database"):
        shutil.rmtree(folder, ignore_errors=True)
    with Database(out / "database") as database:
        for name, _ in versions:
            database.sql(f"create database {name}{' template before' if name == 'after' else ''}")
            if name == "before":
                database.sql("create extension if not exists vector", name)
            with Server(out / name, name, data, out / f"{name}.log"):
                if name == "before":
                    (out / "ids.json").write_text(json.dumps(fill(books, data, database, name)))
                say(f"{name}: running")
                if args.serve:
                    print(f"http://127.0.0.1:{PORT}  {USER['username']} / {USER['password']}  (stop it with Ctrl+C)", flush=True)
                    signal.signal(signal.SIGTERM, lambda *_: sys.exit(0))
                    try:
                        signal.pause()
                    except KeyboardInterrupt:
                        return 0
                shutil.rmtree(out / "shots" / name, ignore_errors=True)
                run("node", HERE / "shoot-website.mjs", f"http://127.0.0.1:{PORT}", out / "shots" / name, out / "ids.json", quiet=False)
                say(f"{name}: screens taken")
    shutil.rmtree(out / "changes", ignore_errors=True)
    return subprocess.run(["node", str(HERE / "compare.mjs"), str(out / "shots/before"), str(out / "shots/after"), str(out / "changes")]).returncode


if __name__ == "__main__":
    sys.exit(main())
