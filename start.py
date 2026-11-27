#!/usr/bin/env python3
"""Start the timeline app locally and open it in the default browser."""
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import os
import sys
import webbrowser

HOST = "127.0.0.1"
PORT = 4173


def main():
    os.chdir(Path(__file__).resolve().parent)
    try:
        server = ThreadingHTTPServer((HOST, PORT), SimpleHTTPRequestHandler)
    except OSError as error:
        print(f"無法啟動本機服務（{HOST}:{PORT}）：{error}")
        print("請確認連接埠 4173 未被其他程式使用，再重新啟動。")
        return 1
    url = f"http://{HOST}:{PORT}/"
    print(f"卷證時序已啟動：{url}")
    print("資料保存在此瀏覽器中；關閉本視窗會停止服務。")
    webbrowser.open(url)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\n服務已停止。")
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
