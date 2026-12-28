"""لا قاعدة بيانات على جهاز ماك، فهذا سيرفر يقول لكل من يسأل: لم تدخل بعد. يطبع كل سؤال وصله"""

from http.server import BaseHTTPRequestHandler, HTTPServer
import json


class Nobody(BaseHTTPRequestHandler):
    def do_GET(self):
        answer = json.dumps({"code": "unauthenticated", "message": "لم تدخل بعد"}).encode()
        self.send_response(401)
        self.send_header("content-type", "application/json")
        self.send_header("content-length", str(len(answer)))
        self.end_headers()
        self.wfile.write(answer)


HTTPServer(("127.0.0.1", 4100), Nobody).serve_forever()
