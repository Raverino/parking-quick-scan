"""Local server for the Parking Quick Scan. Like `python -m http.server`, but tells the
browser not to cache, so an edited file is always loaded fresh (no stale ES modules).
Usage: python serve.py [port]   (default 8765, serves this folder on 127.0.0.1)"""
import functools
import http.server
import os
import sys


class NoCache(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
    handler = functools.partial(NoCache, directory=os.path.dirname(os.path.abspath(__file__)))
    with http.server.ThreadingHTTPServer(("127.0.0.1", port), handler) as httpd:
        print(f"Parking Quick Scan on http://127.0.0.1:{port}")
        httpd.serve_forever()
