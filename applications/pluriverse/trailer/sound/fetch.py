"""Brings the recordings of sound/recordings.txt to build/sound/dl and checks each. `python sound/fetch.py [--check | --try | --add source member path]`.

A line that begins with = names a source: `= name address`. Every other line is one file: `sha256  source  member  path under build/sound/dl`. A member of a zip archive is read out of the archive where it lies, so only what is
wanted comes down; a tar archive has to come down whole, and is thrown away when it is unpacked; `-` for a member means that the address, with the path's last part put on, is the file itself.
A file that is there and is right is not fetched again. --check fetches nothing and says what is missing or wrong. --try asks every address for its beginning, fetches the smallest wanted member of each zip archive, checks it, and keeps nothing.
--add fetches one more member of a zip archive and writes its line into the list: for a piano note that the score has not played before, `--add piano <member> sal/<member>`."""
import hashlib, io, os, sys, tarfile, time, urllib.request, zipfile
HERE = os.path.dirname(os.path.abspath(__file__)); DL = os.path.normpath(HERE + '/../build/sound/dl')
def ask(url, a=None, b=None, tries=4):
    """The answer to one request, from byte a up to b if they are given."""
    for k in range(tries):
        try: return urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': 'fetch', **({'Range': f'bytes={a}-{b - 1}'} if a is not None else {})}), timeout=120)
        except OSError as e:
            if k == tries - 1 or getattr(e, 'code', 500) in (403, 404): raise
            time.sleep(3 * 2 ** k)
class Far(io.RawIOBase):
    """A file on a server, read piece by piece; its end, where a zip archive keeps its list, is kept."""
    def __init__(s, url):
        s.url, s.at = url, 0
        with ask(url, 0, 1) as r:
            if r.status != 206: raise OSError(f'{url} does not give parts of a file')
            s.size = int(r.headers['Content-Range'].split('/')[1])
        s.tail = max(0, s.size - (1 << 20)); s.end = s.part(s.tail, s.size)
    def part(s, a, b):
        for k in range(4):
            with ask(s.url, a, b) as r: x = r.read()
            if len(x) == b - a: return x
        raise OSError(f'{s.url}: bytes {a} to {b} did not come whole')
    def readable(s): return True
    def seekable(s): return True
    def tell(s): return s.at
    def seek(s, n, how=0): s.at = n + (0, s.at, s.size)[how]; return s.at
    def readinto(s, b):
        n = min(len(b), s.size - s.at)
        if n <= 0: return 0
        b[:n] = s.end[s.at - s.tail:s.at - s.tail + n] if s.at >= s.tail else s.part(s.at, s.at + n); s.at += n; return n
def lines():
    src, want = {}, {}
    for l in open(HERE + '/recordings.txt', encoding='utf-8'):
        q = l.rstrip('\n').split('\t')
        if l.startswith('= '): name, url = l[2:].split(); src[name] = url
        elif len(q) == 4: want.setdefault(q[1], []).append((q[0], q[2], q[3]))
    return src, want
def right(sha, path):
    if not os.path.exists(path): return False
    h = hashlib.sha256()
    with open(path, 'rb') as f:
        while x := f.read(1 << 20): h.update(x)
    return h.hexdigest() == sha
def put(sha, path, data):
    if hashlib.sha256(data).hexdigest() != sha: raise SystemExit(f'{path} is not the file it should be.')
    os.makedirs(os.path.dirname(f'{DL}/{path}'), exist_ok=True); part = f'{DL}/{path}.part'
    with open(part, 'wb') as f: f.write(data)
    os.replace(part, f'{DL}/{path}')
def whole(url):
    with ask(url) as r: return r.read()
def archive(url): return zipfile.ZipFile(io.BufferedReader(Far(url), 1 << 18))
def fetch(name, url, files):
    kind = 'plain' if files[0][1] == '-' else 'tar' if '.tar.gz' in url else 'zip'; print(f'{name}: {len(files)} files from {url}', flush=True)
    if kind == 'plain':
        for sha, _, path in files: put(sha, path, whole(url + urllib.request.quote(os.path.basename(path))))
    elif kind == 'zip':
        with archive(url) as z:
            for sha, member, path in sorted(files, key=lambda q: z.getinfo(q[1]).header_offset): put(sha, path, z.read(member))
    else:
        by = {}; [by.setdefault(m, []).append((sha, path)) for sha, m, path in files]
        with ask(url) as r, tarfile.open(fileobj=r, mode='r|gz') as t:
            for i in t:
                for sha, path in by.pop(i.name.removeprefix('./'), []): put(sha, path, t.extractfile(i).read())
                if not by: break
        if by: raise SystemExit(f'{name} does not hold {sorted(by)[:3]}')
def attempt(name, url, files):
    if files[0][1] == '-':
        for sha, _, path in files:
            with ask(url + urllib.request.quote(os.path.basename(path)), 0, 16) as r: b, n = r.read(4), r.headers['Content-Range']
            if b not in (b'RIFF', b'FORM'): raise SystemExit(f'{path}: not a recording')
        print(f'{name}: {len(files)} addresses answer')
    elif '.tar.gz' in url:
        by = {m: sha for sha, m, _ in files}; n = 0
        with ask(url, 0, 4 << 20) as r, tarfile.open(fileobj=r, mode='r|gz') as t:
            try:
                for i in t:
                    m = i.name.removeprefix('./')
                    if m in by and hashlib.sha256(t.extractfile(i).read()).hexdigest() != by[m]: raise SystemExit(f'{name}: {m} IS NOT THE SAME')
                    n += m in by
            except (tarfile.ReadError, EOFError): pass   # the piece ends in the middle of something
        print(f"{name}: answers; of the {len(files)} members wanted the first {n} are right, the others lie farther on in {r.headers['Content-Range'].split('/')[1]} bytes")
    else:
        with archive(url) as z:
            i = [z.getinfo(m) for _, m, _ in files]; k = min(range(len(files)), key=lambda k: i[k].compress_size); ok = hashlib.sha256(z.read(files[k][1])).hexdigest() == files[k][0]
            print(f"{name}: all {len(files)} members are in the archive, {sum(q.compress_size for q in i) / 1e6:.0f} MB to fetch; {files[k][1]} {'is right' if ok else 'IS NOT THE SAME'}")
            if not ok: raise SystemExit(1)
if __name__ == '__main__':
    src, want = lines(); bad = 0
    if '--add' in sys.argv:
        name, member, path = sys.argv[sys.argv.index('--add') + 1:][:3]
        with archive(src[name]) as z: x = z.read(member)
        sha = hashlib.sha256(x).hexdigest(); put(sha, path, x); L = open(HERE + '/recordings.txt', encoding='utf-8').read().split('\n'); k = max(i for i, l in enumerate(L) if l.split('\t')[1:2] == [name]); L.insert(k + 1, '\t'.join((sha, name, member, path)))
        open(HERE + '/recordings.txt', 'w', encoding='utf-8').write('\n'.join(L)); print('added', path); sys.exit()
    for name, files in want.items():
        if '--try' in sys.argv: attempt(name, src[name], files); continue
        todo = [q for q in files if not right(q[0], f'{DL}/{q[2]}')]; bad += len(todo)
        if '--check' in sys.argv: print(f'{name}: {len(files) - len(todo)} of {len(files)} are there and right' + (f"; not {', '.join(q[2] for q in todo[:3])}{' and others' if len(todo) > 3 else ''}" if todo else ''))
        elif todo: fetch(name, src[name], todo)
    if '--check' in sys.argv: sys.exit(1 if bad else 0)
    if '--try' not in sys.argv: print('The recordings are there.')
