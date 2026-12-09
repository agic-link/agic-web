#!/bin/bash
# 演示用「收益涓流」：每隔几秒往卡池里注入一小笔分红，
# 让页面上的待领数字持续滚动、并且随时点「领取」都有东西可领。
# 真实环境里这一步由金库 harvest → feeRouter 完成，这里用 keeper 顶替。
set -u

export PATH="$HOME/.foundry/bin:$PATH"

CARD=0x298A02a208a65Cb68D0bbfb8b00817a07219D2aC
WETH=0x4200000000000000000000000000000000000006
PK=0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d
RPC=http://172.17.0.1:8545
AMOUNT=50000000000000   # 0.00005 WETH / 次
INTERVAL=3

while true; do
  cast send "$CARD" "fundDividends(address,uint256)" "$WETH" "$AMOUNT" \
    --private-key "$PK" --rpc-url "$RPC" >/dev/null 2>&1
  sleep "$INTERVAL"
done
