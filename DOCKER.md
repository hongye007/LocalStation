# Docker 部署指南

## 问题说明

在 Docker 容器中部署时，需要注意以下问题：

### 1. IP 地址获取问题

**问题**：容器内的 `getLocalIP()` 函数会返回容器内部的 IP 地址（如 `172.17.0.2`），而不是宿主机的 IP 地址。这会导致：
- 二维码中的 URL 不正确
- 其他设备无法通过二维码加入 Station

**解决方案**：使用环境变量 `EXTERNAL_URL` 配置外部访问地址。

## 部署步骤

### 方法 1：使用 docker-compose（推荐）

1. **修改 docker-compose.yml**，设置 `EXTERNAL_URL` 环境变量：

```yaml
services:
  localstation:
    environment:
      - EXTERNAL_URL=http://YOUR_HOST_IP:3000
      # 或者使用域名
      # - EXTERNAL_URL=http://your-domain.com:3000
```

2. **启动容器**：

```bash
docker-compose up -d
```

### 方法 2：使用 Docker 命令

1. **构建镜像**：

```bash
docker build -t localstation .
```

2. **运行容器**（替换 `YOUR_HOST_IP` 为你的实际 IP）：

```bash
docker run -d \
  -p 3000:3000 \
  -e NODE_ENV=production \
  -e PORT=3000 \
  -e HOSTNAME=0.0.0.0 \
  -e EXTERNAL_URL=http://YOUR_HOST_IP:3000 \
  --name localstation \
  localstation
```

### 方法 3：使用反向代理（Nginx/Traefik）

如果使用反向代理，`EXTERNAL_URL` 应该设置为代理后的地址：

```yaml
environment:
  - EXTERNAL_URL=https://your-domain.com
```

反向代理会自动设置 `Host` 头，API 会优先使用该头信息。

## 获取宿主机 IP 地址

### Linux/macOS

```bash
# 获取局域网 IP
ifconfig | grep "inet " | grep -v 127.0.0.1

# 或使用 ip 命令（Linux）
ip addr show | grep "inet " | grep -v 127.0.0.1
```

### Windows

```cmd
ipconfig
```

查找 "IPv4 地址"，通常是 `192.168.x.x` 或 `10.x.x.x`。

## 验证部署

1. **检查容器是否运行**：

```bash
docker ps
```

2. **查看日志**：

```bash
docker logs localstation
```

3. **访问应用**：

在浏览器中访问 `http://YOUR_HOST_IP:3000`

4. **测试二维码**：

- 创建 Station
- 查看二维码
- 检查二维码中的 URL 是否正确（应该是 `EXTERNAL_URL` 的值）

## 网络配置

### 端口映射

确保 Docker 端口映射正确：

```yaml
ports:
  - "3000:3000"  # 宿主机端口:容器端口
```

### 防火墙

如果其他设备无法访问，检查防火墙设置：

**Linux (ufw)**:
```bash
sudo ufw allow 3000/tcp
```

**macOS (pfctl)**:
```bash
# 检查防火墙状态
sudo /usr/libexec/ApplicationFirewall/socketfilterfw --getglobalstate
```

**Windows**:
在 Windows Defender 防火墙中添加端口 3000 的入站规则

## 常见问题

### Q: 二维码中的 URL 仍然是容器 IP

**A**: 确保设置了 `EXTERNAL_URL` 环境变量，并重启容器。

### Q: 其他设备无法连接

**A**: 
1. 检查 `EXTERNAL_URL` 是否正确
2. 确保防火墙允许端口 3000
3. 确保所有设备在同一局域网内
4. 检查 Docker 端口映射是否正确

### Q: WebSocket 连接失败

**A**: 
1. 确保使用 `http://` 而不是 `https://`（除非配置了 SSL）
2. 检查 `EXTERNAL_URL` 中的协议是否正确
3. 如果使用反向代理，确保代理支持 WebSocket 升级

### Q: WebRTC 连接失败

**A**: 
- WebRTC 需要 STUN 服务器（已配置 Google STUN）
- 在复杂网络环境中可能需要 TURN 服务器
- 确保防火墙允许 UDP 流量

## 生产环境建议

1. **使用 HTTPS**：
   - 配置 SSL 证书
   - 设置 `EXTERNAL_URL=https://your-domain.com`
   - WebRTC 在 HTTPS 下工作更可靠

2. **使用反向代理**：
   - Nginx 或 Traefik
   - 处理 SSL 终止
   - 支持 WebSocket 升级

3. **监控和日志**：
   - 使用 Docker 日志收集
   - 监控容器资源使用

4. **持久化数据**（如果需要）：
   ```yaml
   volumes:
     - ./data:/app/data
   ```
