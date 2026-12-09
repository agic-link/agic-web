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
ssh ubuntu@54.95.35.119 'tar -xzf /tmp/dist.tgz -C /home/ubuntu/agic-web/dist'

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
