#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""黑港行动 BLACKHAVEN 本地启动器：启动静态服务器并自动打开浏览器。"""
import functools
import http.server
import mimetypes
import os
import socketserver
import sys
import threading
import webbrowser

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(BASE_DIR, 'dist')

mimetypes.add_type('model/gltf-binary', '.glb')
mimetypes.add_type('application/javascript', '.js')
mimetypes.add_type('text/css', '.css')
mimetypes.add_type('image/svg+xml', '.svg')


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, fmt, *args):
        # 仅输出错误，保持控制台整洁
        if args and str(args[1] if len(args) > 1 else '').startswith(('4', '5')):
            sys.stderr.write('[HTTP] ' + (fmt % args) + '\n')


class GameServer(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True


def main():
    if not os.path.isfile(os.path.join(ROOT, 'index.html')):
        print('未找到 dist/index.html，请先在项目目录运行：npm install && npm run build')
        input('按回车键退出…')
        return 1

    handler = functools.partial(QuietHandler, directory=ROOT)
    httpd = None
    port = None
    for candidate in range(8080, 8100):
        try:
            httpd = GameServer(('127.0.0.1', candidate), handler)
            port = candidate
            break
        except OSError:
            continue
    if httpd is None:
        print('8080-8099 端口均被占用，无法启动本地服务器。')
        input('按回车键退出…')
        return 1

    url = f'http://127.0.0.1:{port}/'
    print('=' * 56)
    print('  BLACKHAVEN // 黑港行动 · 战术射击')
    print('=' * 56)
    print(f'  游戏地址：{url}')
    print('  已自动打开默认浏览器；若未打开请手动复制上方地址。')
    print('  建议使用 Chrome / Edge 最新版，按 F11 或浏览器全屏获得最佳体验。')
    print('  按 Ctrl + C 可关闭服务器。')
    print('=' * 56)

    if not os.environ.get('BLACKHAVEN_NO_BROWSER'):
        threading.Timer(0.8, lambda: webbrowser.open(url)).start()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print('\n服务器已关闭，感谢游玩黑港行动。')
    finally:
        httpd.server_close()
    return 0


if __name__ == '__main__':
    sys.exit(main())
