"""Local dev server that tells the browser never to cache files,
so every refresh shows your latest changes.

Usage:  python3 serve.py      then open http://localhost:8000
"""
import http.server
import socketserver

PORT = 8000


class NoCacheHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


socketserver.TCPServer.allow_reuse_address = True
with socketserver.TCPServer(("", PORT), NoCacheHandler) as httpd:
    print(f"Serving on http://localhost:{PORT}  (Ctrl+C to stop)")
    httpd.serve_forever()
