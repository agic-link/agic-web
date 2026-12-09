#!/usr/bin/env bash
# AGIC 演示链的「收益结算」keeper（fork 环境专用）
#
# 为什么需要它：金库的收益来自借贷市场随时间产生的利息，而 fork 链只有在出块时才会
# 推进时间。没有这个脚本，链路是死的：金库永不增长 -> harvest 没有收益 ->
# feeRouter 分不到钱 -> 卡池永远 0，页面看起来像「后端挂了」。
#
# 每轮做三件事：
#   1) 按真实流逝的秒数推进链上时间（用固定 60s 会累计漂移，让区块时间跑到墙钟后面）
#   2) harvest() 两个金库：把绩效费铸成份额给 feeRouter
#   3) distribute()：份额赎回 -> 60% 进利息卡池（fundDividends），其余给 treasury
#
# 注意 distribute() 的 gas 必须给足：内部 `try this.distributeVenue()` 只能拿到
# 63/64 的 gas，按节点默认估算会 revert，表现为「分账被静默跳过」（VenueSkipped）。
set -euo pipefail

RPC=http://172.17.0.1:8545
CAST=/home/ubuntu/.foundry/bin/cast
PK=${AGIC_SETTLE_KEY:-0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80}
WETH_VAULT=0x26B87F5BA1EAa0f8e457FE29d9007060862BD923
USDC_VAULT=0x3E1d732456232A2cAdBb407B776a0482490150D5
ROUTER=0xD1eAb323c6eFa2720011931c78637340DFf088e3
LAST=/home/ubuntu/agic-settle/last

# 1) 推进链上时间
now=$(date +%s)
last=$(cat "$LAST" 2>/dev/null || echo $((now - 60)))
step=$((now - last))
[ "$step" -lt 1 ] && step=1
[ "$step" -gt 300 ] && step=300
echo "$now" > "$LAST"

$CAST rpc evm_increaseTime "$step" --rpc-url $RPC >/dev/null
$CAST rpc evm_mine --rpc-url $RPC >/dev/null

# 2) 结算收益
$CAST send $WETH_VAULT "harvest()" --gas-limit 8000000 --private-key $PK --rpc-url $RPC >/dev/null
$CAST send $USDC_VAULT "harvest()" --gas-limit 8000000 --private-key $PK --rpc-url $RPC >/dev/null

# 3) 分账给卡池
$CAST send $ROUTER "distribute()" --gas-limit 12000000 --private-key $PK --rpc-url $RPC >/dev/null
