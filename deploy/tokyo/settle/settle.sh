#!/usr/bin/env bash
set -euo pipefail
RPC=http://172.17.0.1:8545
CAST=/home/ubuntu/.foundry/bin/cast
PK=${AGIC_SETTLE_KEY:-0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80}
WETH_VAULT=0x26B87F5BA1EAa0f8e457FE29d9007060862BD923
USDC_VAULT=0x3E1d732456232A2cAdBb407B776a0482490150D5
LAST=/home/ubuntu/agic-settle/last

# 1) fork 链只有出块才推进时间，而利息需要时间流逝。按真实流逝秒数推进，保持与墙钟同步。
now=$(date +%s)
last=$(cat "$LAST" 2>/dev/null || echo $((now - 60)))
step=$((now - last))
[ "$step" -lt 1 ] && step=1
[ "$step" -gt 300 ] && step=300
echo "$now" > "$LAST"

$CAST rpc evm_increaseTime "$step" --rpc-url $RPC >/dev/null
$CAST rpc evm_mine --rpc-url $RPC >/dev/null

# 2) 结算：合约里的 sync() 是公开函数，绩效费在**这一笔里**就拆成「卡池 + 协议」。
#    它不是必需的：任何用户存取款都会自动结算；这里只是让演示环境的数字继续走。
$CAST send $WETH_VAULT "sync()" --gas-limit 6000000 --private-key $PK --rpc-url $RPC >/dev/null
$CAST send $USDC_VAULT "sync()" --gas-limit 6000000 --private-key $PK --rpc-url $RPC >/dev/null