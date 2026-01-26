# TURN 服务器配置指南

本指南说明如何为 LocalStation 配置 TURN 服务器，以支持在复杂网络环境下的 WebRTC 连接。

## 为什么需要 TURN 服务器？

- **STUN 服务器**：帮助发现公网 IP，适用于大多数简单网络环境
- **TURN 服务器**：当 P2P 直连失败时，作为中继服务器转发数据

在以下情况下需要 TURN 服务器：
- 企业网络（严格防火墙）
- 对称型 NAT（Symmetric NAT）
- 某些移动网络环境
- P2P 直连失败时

## 方案 1：使用 coturn（推荐）

### 1. 准备配置文件

复制示例配置文件：

```bash
cp coturn.conf.example coturn.conf
```

编辑 `coturn.conf`，修改以下关键配置：

```conf
# 必须设置你的公网 IP
external-ip=YOUR_PUBLIC_IP

# 设置用户名和密码
user=localstation:your-secure-password
```

### 2. 使用 Docker Compose 部署

```bash
# 修改 docker-compose.turn.yml 中的配置
# 1. 设置 EXTERNAL_IP 为你的公网 IP
# 2. 设置 TURN_USERNAME 和 TURN_CREDENTIAL
# 3. 修改 EXTERNAL_URL 为你的访问地址

# 启动服务
docker-compose -f docker-compose.turn.yml up -d
```

### 3. 配置环境变量

在 `docker-compose.turn.yml` 中设置：

```yaml
environment:
  - TURN_SERVER_URL=turn:coturn:3478
  - TURN_USERNAME=localstation
  - TURN_CREDENTIAL=your-secure-password
```

### 4. 验证配置

检查 coturn 日志：

```bash
docker logs coturn
```

应该看到类似输出：

```
0: log file opened: /var/log/turnserver.log
0: Total General servers: 1
0: IO method (main listener thread): epoll (with changelist)
```

## 方案 2：使用第三方 TURN 服务

### Metered.ca（免费，有限制）

1. 注册账号：https://www.metered.ca/tools/openrelay/
2. 获取 TURN 服务器信息
3. 配置环境变量：

```yaml
environment:
  - TURN_SERVER_URL=turn:openrelay.metered.ca:80,turn:openrelay.metered.ca:443,turn:openrelay.metered.ca:80?transport=tcp,turn:openrelay.metered.ca:443?transport=tcp
  - TURN_USERNAME=your-username
  - TURN_CREDENTIAL=your-credential
```

### Twilio STUN/TURN

1. 注册 Twilio 账号：https://www.twilio.com/stun-turn
2. 获取凭证
3. 配置环境变量：

```yaml
environment:
  - TURN_SERVER_URL=turn:global.turn.twilio.com:3478?transport=udp,turn:global.turn.twilio.com:3478?transport=tcp,turn:global.turn.twilio.com:443?transport=tcp
  - TURN_USERNAME=your-twilio-username
  - TURN_CREDENTIAL=your-twilio-credential
```

## 方案 3：自建 coturn 服务器（非 Docker）

### 安装 coturn

**Ubuntu/Debian:**
```bash
sudo apt-get update
sudo apt-get install coturn
```

**macOS:**
```bash
brew install coturn
```

### 配置

1. 编辑配置文件 `/etc/turnserver.conf`：

```conf
listening-port=3478
external-ip=YOUR_PUBLIC_IP
user=localstation:your-secure-password
realm=localstation
min-port=49152
max-port=65535
verbose
fingerprint
lt-cred-mech
```

2. 启动服务：

```bash
# Ubuntu/Debian
sudo systemctl start coturn
sudo systemctl enable coturn

# macOS
brew services start coturn
```

### 配置环境变量

在 LocalStation 的 `docker-compose.yml` 中：

```yaml
environment:
  - TURN_SERVER_URL=turn:YOUR_SERVER_IP:3478
  - TURN_USERNAME=localstation
  - TURN_CREDENTIAL=your-secure-password
```

## 验证 TURN 服务器

### 1. 使用 Trickle ICE 测试

访问：https://webrtc.github.io/samples/src/content/peerconnection/trickle-ice/

输入你的 TURN 服务器配置，点击 "Gather candidates"，应该能看到：
- `relay` 类型的 candidate（表示 TURN 工作正常）

### 2. 检查应用日志

在浏览器控制台查看 WebRTC 连接日志，应该看到：
- ICE 连接状态变化
- 如果使用 TURN，会看到 `relay` candidate

### 3. 网络测试

在不同网络环境下测试文件传输：
- 同一局域网：应该使用 P2P 直连
- 复杂网络：应该自动切换到 TURN 中继

## 防火墙配置

确保以下端口开放：

- **UDP 3478**: TURN/STUN 服务端口
- **TCP 3478**: TURN/STUN 服务端口（备用）
- **UDP 49152-65535**: TURN 中继端口范围

**Linux (ufw):**
```bash
sudo ufw allow 3478/udp
sudo ufw allow 3478/tcp
sudo ufw allow 49152:65535/udp
```

**云服务器（AWS/GCP/Azure）:**
- 在安全组/防火墙规则中添加入站规则
- 允许上述端口

## 性能优化

### 1. 限制中继端口范围

如果服务器资源有限，可以缩小端口范围：

```conf
min-port=50000
max-port=60000
```

### 2. 限制并发连接

```conf
max-bps=1000000  # 最大带宽（bps）
max-users=100    # 最大用户数
```

### 3. 监控资源使用

```bash
# 查看 coturn 进程
ps aux | grep turnserver

# 查看网络连接
netstat -an | grep 3478
```

## 故障排查

### 问题：TURN 服务器无法连接

1. 检查防火墙是否开放端口
2. 验证 `external-ip` 是否正确
3. 检查 coturn 日志：`docker logs coturn`

### 问题：仍然使用 P2P 直连

这是正常的！WebRTC 会优先尝试 P2P 直连，只有在失败时才会使用 TURN。

### 问题：TURN 中继速度慢

- 检查服务器带宽
- 检查网络延迟
- 考虑使用更近的 TURN 服务器

## 安全建议

1. **使用强密码**：TURN 服务器密码应该足够复杂
2. **限制访问**：使用防火墙限制 TURN 服务器访问
3. **使用 TLS**：在生产环境启用 TLS/DTLS
4. **定期更新**：保持 coturn 版本更新

## 总结

- **简单网络环境**：仅使用 STUN 即可（默认配置）
- **复杂网络环境**：添加 TURN 服务器支持
- **推荐方案**：使用 coturn 自建 TURN 服务器
- **快速测试**：使用 Metered.ca 等免费服务

配置完成后，WebRTC 连接会自动在 STUN（P2P）和 TURN（中继）之间选择最佳路径。
