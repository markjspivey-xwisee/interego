"""Single-user loopback console. No filesystem routes or cross-origin API."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Lock
import json
import secrets
import webbrowser

from interface import local_language, safe_error
from memory import pack


class Console:
    def __init__(self, app, examples, local_model=None):
        self.app, self.examples, self.model = app, examples, local_model
        self.token = secrets.token_hex(32)
        self.lock = Lock()
        self.template = Path(__file__).with_name("console.html").read_text(encoding="utf8")

    def boot(self, offline=False):
        if offline:
            status = dict(mode='local', language='Recorded examples', pending=0, verified=False)
            return dict(token='', offline=True, status=status, history=[], examples=self.examples)
        status = self.app.status()
        if self.model:
            status['language'] = 'Local LLM'
        return dict(token=self.token, offline=False, status=status,
                    history=self.app.store.history(12), examples=self.examples)

    def page(self, offline=False):
        payload = pack(self.boot(offline)).replace('<', '\\u003c')
        return self.template.replace('__BOOT__', payload).encode('utf8')

    def server(self, port=0):
        view = self

        class Handler(BaseHTTPRequestHandler):
            def setup(self):
                super().setup()
                self.connection.settimeout(15)

            def log_message(self, *args):
                pass

            def send(self, code, data, mime='application/json'):
                raw = data if isinstance(data, bytes) else pack(data).encode('utf8')
                self.send_response(code)
                self.send_header('Content-Type', mime + '; charset=utf-8')
                self.send_header('Content-Length', str(len(raw)))
                self.send_header('Cache-Control', 'no-store')
                self.send_header('X-Content-Type-Options', 'nosniff')
                self.send_header('Referrer-Policy', 'no-referrer')
                self.send_header('Cross-Origin-Resource-Policy', 'same-origin')
                self.send_header('Content-Security-Policy',
                    "default-src 'none'; img-src data:; style-src 'unsafe-inline'; "
                    "script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; "
                    "form-action 'none'; base-uri 'none'")
                self.end_headers()
                self.wfile.write(raw)

            def handle_task(self):
                host = '127.0.0.1:' + str(self.server.server_port)
                origin = 'http://' + host
                if (self.headers.get_all('Host') != [host] or
                    self.headers.get('Origin', origin) != origin or
                    self.headers.get('Sec-Fetch-Site', 'none') not in ('same-origin','none') and
                    not (self.command=='GET' and self.path=='/' and self.headers.get('Sec-Fetch-Mode')=='navigate')):
                    return self.send(403, {'error':'Open the console on its loopback address.'})
                if self.command == 'GET' and self.path == '/':
                    return self.send(200, view.page(), 'text/html')
                if not secrets.compare_digest(self.headers.get('X-Session', '').encode(), view.token.encode()):
                    return self.send(403, {'error':'Reload the console to renew the session.'})
                if self.command == 'GET' and self.path == '/api/state':
                    return self.send(200, view.boot())
                if self.command != 'POST' or self.path not in ('/api/run','/api/feedback'):
                    return self.send(404, {'error':'Unknown operation.'})
                if (self.headers.get('Origin') != origin or self.headers.get_content_type() != 'application/json'
                    or 'Transfer-Encoding' in self.headers or len(self.headers.get_all('Content-Length', []))!=1):
                    return self.send(403, {'error':'Use the local form.'})
                try:
                    length = int(self.headers['Content-Length'])
                    if not 1 <= length <= 16384:
                        return self.send(413, {'error':'Request size outside permitted range.'})
                    args = json.loads(self.rfile.read(length))
                    if not isinstance(args,dict):
                        raise ValueError('Expected a goal or feedback object.')
                    with view.lock:
                        if self.path == '/api/run':
                            if view.model:
                                args = local_language(args, view.model)
                            view.app.run(args, language='Local LLM' if view.model else None)
                        else:
                            view.app.invoke(dict(tool='visual_feedback', arguments=args))
                        result = view.boot()
                except Exception as exc:
                    return self.send(400, {'error':safe_error(exc)})
                self.send(200, result)

            do_GET = do_POST = handle_task
        return ThreadingHTTPServer(('127.0.0.1',port), Handler)

    def serve(self, port=0, launch=False):
        self.app.sync(read_only=True)
        with self.server(port) as server:
            url = 'http://127.0.0.1:' + str(server.server_port) + '/'
            print(url, flush=True)
            if launch:
                webbrowser.open(url)
            try:
                server.serve_forever()
            except KeyboardInterrupt:
                pass
