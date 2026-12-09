import sys

path = "/root/default.conf"
s = open(path).read()

anchor = """    location / {
        proxy_pass http://172.17.0.1:8001;"""

rpc_block = """    # AGIC Base fork RPC —— 前端同域读取链上数据
    # 预检由 nginx 直接回，实际请求交给 anvil（CORS 头由 anvil 的 --allow-origin 给）
    location = /rpc {
        if ($request_method = OPTIONS) {
            add_header Access-Control-Allow-Origin "https://agic.link" always;
            add_header Access-Control-Allow-Headers "content-type" always;
            add_header Access-Control-Allow-Methods "POST, OPTIONS" always;
            add_header Access-Control-Max-Age 600 always;
            return 204;
        }
        proxy_pass http://172.17.0.1:8545/;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        client_max_body_size 1m;
    }

"""

if "location = /rpc" in s:
    print("already present")
    sys.exit(0)

n = s.count(anchor)
if n != 1:
    print(f"anchor count = {n}, abort")
    sys.exit(1)

s = s.replace(anchor, rpc_block + anchor)
open(path, "w").write(s)
print("inserted")
