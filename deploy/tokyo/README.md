# Tokyo 部署（agic.link，Base fork 演示环境）

服务器：`ubuntu@54.95.35.119`（AWS ap-northeast-1，2 vCPU / 1.9 GB RAM / 58 G 磁盘）

## 拓扑

```
浏览器
  ├─ https://agic.link/      → root_nginx_1:443 → 172.17.0.1:8001 → agic-web 容器（nginx:alpine + dist）
  └─ https://agic.link/rpc   → root_nginx_1:443 → 172.17.0.1:8545 → anvil（systemd agic-anvil）
```

- 边缘 nginx 配置：`/root/default.conf`（本仓库外的 `patch-nginx.py` 负责插入 `/rpc` 段）
- 证书：`/root/agic/cert.pem`，由 `/root/cert-renew` 自动续期，覆盖 `agic.link` 与 `s.agic.link`
- anvil：`/etc/systemd/system/agic-anvil.service`，状态落在 `/home/ubuntu/agic-web/data/state.json`（每 60s 落盘）
- 站点静态文件：`/home/ubuntu/agic-web/dist`（由本地 `npm run build` 产出后上传）

## 与旧版的关系

替换掉的是 2022 年的旧镜像 `registry.gitlab.com/agic/agic-web:20220406162645`
（compose 项目 `root` 里的 `agic-page` 服务）。旧容器保留了定义，只是停止运行。

回滚：

```bash
sudo docker-compose -f /home/ubuntu/agic-web/docker-compose.yml down
sudo docker-compose -f /root/docker-compose.yml start agic-page
```

## 首次部署步骤（已执行）

```bash
# 1. 服务器：装 foundry、起 fork
curl -sL https://foundry.paradigm.xyz | bash && ~/.foundry/bin/foundryup
sudo cp systemd/agic-anvil.service /etc/systemd/system/ && sudo systemctl enable --now agic-anvil

# 2. 本地：隧道到 fork，部署合约 + 灌演示数据
ssh -N -L 8545:172.17.0.1:8545 -i ~/.ssh/jp_rsa ubuntu@54.95.35.119 &
#    然后在 agic-protocol 里：
#    forge script script/Deploy.s.sol --rpc-url http://127.0.0.1:8545 --broadcast
#    forge script script/AddWethSources.s.sol --rpc-url http://127.0.0.1:8545 --broadcast
#    pwsh agic-service/scripts/bootstrap-demo.ps1 -Rpc http://127.0.0.1:8545

# 3. 本地：构建并把 dist 传上去
npm run build            # 读 .env.production
tar -czf dist.tgz -C dist . && scp dist.tgz ubuntu@54.95.35.119:/tmp/
# ⚠️ 必须「就地换内容」，不要把 dist 目录 mv 走再 mv 回来：
#    容器是 bind mount，mv 会让它继续指向旧 inode，页面顽固显示旧构建。
ssh ubuntu@54.95.35.119 'rm -rf /home/ubuntu/agic-web/dist/* && tar -xzf /tmp/dist.tgz -C /home/ubuntu/agic-web/dist'
# 验证（应当与本地 dist/index.html 里的 index-xxxx.js 一致）：
ssh ubuntu@54.95.35.119 "grep -o 'index-[A-Za-z0-9_-]*[.]js' /home/ubuntu/agic-web/dist/index.html"

# 4. 服务器：起静态站点
cd /home/ubuntu/agic-web && sudo docker-compose up -d

# 5. 边缘 nginx：加 /rpc 反代
sudo python3 /tmp/patch-nginx.py
sudo docker exec root_nginx_1 nginx -t && sudo docker exec root_nginx_1 nginx -s reload
```

## 已知限制 / 后续

- **RPC 公网可达**：`/rpc` 允许任何人调 `anvil_*` 方法改写 fork 状态（改余额、改块高）。这是演示环境，但意味着**别人能把页面数据搞乱**。要加固就只放行 `eth_*`/`net_*`。
- **APY 需要两笔采样**：ERC4626 适配器要间隔 ≥12h 的两次 `record()` 才出年化，刚部署完显示「—」。
- **fork 块高写死在 systemd 里**（68200000）；想刷新到最新块要改 unit + bump `AGIC_SALT_NS` 重新部署，因为状态文件里已经有旧块的缓存。
- **keeper 没部署**：东京服务器上没有 node 运行时，观察/提案进程目前仍在本地跑。
- 磁盘：fork 状态文件会缓慢增长（分钟级落盘），目前占用很小。

## 可用性约定（重要）

**fork 节点是常驻服务，任何代码改动都不需要动它。**

- 重新部署合约：`Deploy.s.sol` 的 salt 命名空间是 `AGIC_SALT_NS`，bump 到 `agic-base-v2`
  就能在**同一个运行中的 fork** 上拿到一套新地址，节点不用重启、状态不用清。
- 换前端：只替换 `/home/ubuntu/agic-web/dist`（目录是挂载进容器的），`agic-web`
  容器和 anvil 都不用重启。
- 只有改 `--fork-url` / `--fork-block-number` / 端口时才需要 `systemctl restart agic-anvil`，
  而且那会导致 `state.json` 里的旧块缓存失效，等于重来一遍。

加固手段：

| 项 | 作用 |
|---|---|
| `StartLimitIntervalSec=0` | systemd 不会因为「重启太频繁」而彻底放弃拉起 |
| `--fork-retry-backoff 3000` | 上游 429/超时时退避重试，而不是直接退出 |
| `TimeoutStopSec=30` | 停止前有足够时间把内存状态刷盘 |
| `agic-anvil-health.timer` | 每 2 分钟探活一次，**连续两次**失败才 `systemctl restart`，避免网络抖动导致抖动重启 |
> 2026-12-10：`--fork-block-number` 之外加了 `--chain-id 845300`。
> **fork 必须用非 8453 的 chainId**，否则钱包分不清「真实 Base」和「本站 fork」，
> 签名会发到主网、本站永远等不到回执（按钮一直 Processing，实测踩过）。
> 前端 `.env.production` 里 `VITE_CHAIN_ID=845300` 对应；连钱包时会自动
> `wallet_addEthereumChain` 把这条链加进钱包（RPC 指向 `https://agic.link/rpc`）。
> CREATE2 地址与 chainId 无关，所以换 chainId 不需要重新部署合约，`state.json` 也不受影响。
## 给测试地址充值

```bash
RPC=http://172.17.0.1:8545
ADDR=0x37D2AC60E6fB6B0c54969F75D10245Bff815bce3
USDC=0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913

# ETH：直接改余额（0x6c6b935b8bbd400000 = 2000e18）
cast rpc anvil_setBalance $ADDR 0x6c6b935b8bbd400000 --rpc-url $RPC

# USDC：balanceOf 在 slot 9，直接改存储槽（2000e6 = 2e12 = 0x1d1a94a2000）
SLOT=$(cast index address $ADDR 9)
cast rpc anvil_setStorageAt $USDC $SLOT 0x000000000000000000000000000000000000000000000000000001d1a94a2000 --rpc-url $RPC
```

> 2026-12-10 已给 `0x37D2AC60E6fB6B0c54969F75D10245Bff815bce3` 充了 **2,000 ETH + 2,000,000 USDC**。
> 注意这是直接写存储，不会增加 USDC 的 `totalSupply`；只用于演示。

