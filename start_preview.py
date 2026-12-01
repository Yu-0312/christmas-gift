#!/usr/bin/env python3
"""Serve the already-built Christmas gift on localhost; no npm install required."""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import threading
import webbrowser


def main():
    folder = Path(__file__).resolve().parent / 'dist'
    if not (folder / 'index.html').exists():
        raise SystemExit('找不到 dist/index.html，請先完整解壓縮禮物資料夾。')
    handler = partial(SimpleHTTPRequestHandler, directory=str(folder))
    with ThreadingHTTPServer(('127.0.0.1', 0), handler) as server:
        url = f'http://127.0.0.1:{server.server_port}/'
        print(f'給依依的聖誕禮物\n開啟：{url}\n此視窗保持開啟。按 Control+C 結束預覽。', flush=True)
        threading.Timer(0.5, lambda: webbrowser.open(url)).start()
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            print('\n預覽已結束。')


if __name__ == '__main__':
    main()
