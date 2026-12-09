#!/bin/bash
A=$HOME/.foundry/bin/cast
P=0x298A02a208a65Cb68D0bbfb8b00817a07219D2aC
W=0x4200000000000000000000000000000000000006
R=http://172.17.0.1:8545

b1=$($A call "$W" 'balanceOf(address)(uint256)' "$P" --rpc-url "$R" | awk '{print $1}')
sleep 20
b2=$($A call "$W" 'balanceOf(address)(uint256)' "$P" --rpc-url "$R" | awk '{print $1}')
echo "pool: $b1 -> $b2 (delta $((b2 - b1)) wei / 20s)"
echo "keeper procs: $(ps aux | grep -c '[c]ast send')"
echo "service: $(systemctl is-active agic-trickle)"
