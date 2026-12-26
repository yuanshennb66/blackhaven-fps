#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""黑港行动 BLACKHAVEN 本地启动器：启动静态服务器并自动打开浏览器。"""
import functools
import http.server
import mimetypes
import os
import socket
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


def _lan_ip():
    """获取本机局域网 IP，供手机在同一 Wi-Fi 下访问。"""
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        try:
            s.connect(('10.255.255.255', 1))
            return s.getsockname()[0]
        finally:
            s.close()
    except OSError:
        return None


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
            # 绑定 0.0.0.0：本机与同一局域网内的手机都可以访问
            httpd = GameServer(('0.0.0.0', candidate), handler)
            port = candidate
            break
        except OSError:
            continue
    if httpd is None:
        print('8080-8099 端口均被占用，无法启动本地服务器。')
        input('按回车键退出…')
        return 1

    url = f'http://127.0.0.1:{port}/'
    lan = _lan_ip()
    print('=' * 60)
    print('  BLACKHAVEN // 黑港行动 · 战术射击')
    print('=' * 60)
    print(f'  电脑访问：{url}')
    if lan:
        print(f'  手机访问（同一 Wi-Fi）：http://{lan}:{port}/')
        print('  手机浏览器打开上方地址即可游玩（自动识别触屏并显示触控按键）')
    else:
        print(f'  手机访问：http://<电脑局域网IP>:{port}/')
    print('  已自动打开默认浏览器；若未打开请手动复制上方地址。')
    print('  建议使用 Chrome / Edge 最新版，按 F11 或浏览器全屏获得最佳体验。')
    print('  按 Ctrl + C 可关闭服务器。')
    print('=' * 60)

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
