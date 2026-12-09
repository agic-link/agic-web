#!/usr/bin/env bash
# anvil 健康检查：连续两次探活失败才重启，避免网络抖动导致抖动重启。
# 由 agic-anvil-health.timer 每 2 分钟调用一次。
set -u

RPC="http://172.17.0.1:8545"
UNIT="agic-anvil"
STATE="/var/lib/agic-anvil-health.fail"

probe() {
  curl -sf -m 10 -X POST -H 'content-type: application/json' \
    --data '{"jsonrpc":"2.0","id":1,"method":"eth_blockNumber","params":[]}' \
    "$RPC" >/dev/null 2>&1
}

if probe; then
  rm -f "$STATE"
  exit 0
fi

# 第一次失败：记一笔，等下一轮再确认
if [ ! -f "$STATE" ]; then
  date '+%F %T first failure' >"$STATE"
  exit 0
fi

echo "$(date '+%F %T') still down, restarting $UNIT" >>"$STATE"
systemctl restart "$UNIT"
# 重启后给 20 秒，能探活就清掉标记
for _ in 1 2 3 4; do
  sleep 5
  if probe; then
    rm -f "$STATE"
    exit 0
  fi
done
echo "$(date '+%F %T') restart did not recover" >>"$STATE"
exit 1
