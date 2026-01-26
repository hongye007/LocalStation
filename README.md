# LocalStation - 局域网 P2P 文件分享系统

一个基于 Next.js 和 WebRTC 的局域网多设备 P2P 文件分享系统。

## 功能特性

- 🏠 **Station 管理**: 创建或加入 Station（房间）
- 📱 **多设备支持**: 支持多个设备同时加入同一个 Station
- 📁 **文件分享**: 设备可以分享文件，其他设备可以查看和下载
- 🔄 **P2P 传输**: 使用 WebRTC DataChannel 进行点对点文件传输
- 💓 **心跳检测**: 自动检测设备状态，离线设备自动移除
- 📷 **二维码**: 支持二维码创建和扫描加入 Station
- 🎨 **主题切换**: 支持亮色/暗色/跟随系统三种主题模式

## 技术栈

- **框架**: Next.js 14+ (App Router)
- **语言**: TypeScript
- **P2P 传输**: WebRTC DataChannel
- **信令服务器**: Socket.io
- **二维码**: qrcode, html5-qrcode
- **文件存储**: IndexedDB

## 快速开始

### 安装依赖

```bash
npm install
```

#### 启动开发服务器

```bash
npm run dev
```

或者使用自定义服务器（推荐，支持 WebSocket）：

```bash
npm run dev
# 或
tsx server.ts
```

服务器将在 `http://localhost:3000` 启动。

#### 构建生产版本

```bash
npm run build
npm start
```

## 使用说明

1. **创建 Station**
   - 打开应用首页
   - 点击"创建 Station"
   - 系统会生成一个 Station ID 和二维码
   - 可以分享二维码或 Station ID 给其他设备

2. **加入 Station**
   - 扫描二维码或手动输入 Station ID
   - 点击"加入"按钮

3. **分享文件**
   - 在 Station 页面，点击"分享文件"
   - 选择文件或拖拽文件到上传区域
   - 文件会自动分享到 Station 内的所有设备

4. **下载文件**
   - 在文件列表中查看其他设备分享的文件
   - 点击"下载"按钮开始 P2P 传输
   - 文件会自动下载到本地

## 架构说明

### Station（房间）
- 由设备创建，包含唯一 Station ID
- 可以包含多个设备
- 设备可以分享文件

### 设备（Device）
- 每个浏览器实例是一个设备
- 设备有唯一 Device ID
- 设备定期发送心跳（每 5 秒）
- 服务器检测设备状态（每 10 秒检查一次）
- 超过 15 秒未发送心跳的设备会被自动移除

### 文件传输
- 文件存储在本地浏览器（IndexedDB）
- 服务器只存储文件元数据
- 通过 WebRTC DataChannel 进行 P2P 传输
- 支持大文件分块传输（64KB 块）

## 注意事项

- 需要 HTTPS 环境（localhost 除外）才能使用 WebRTC
- 文件存储在浏览器本地，关闭浏览器后需要重新分享
- 设备离线后会自动从 Station 中移除
- 建议在同一局域网内使用以获得最佳性能

## TURN 服务器配置（可选）

在复杂网络环境下（如企业防火墙、对称型 NAT），可能需要配置 TURN 服务器以确保 WebRTC 连接成功。

### 快速配置

1. **使用第三方服务**（如 Metered.ca）：
   ```bash
   # 在 docker-compose.yml 中添加环境变量
   - TURN_SERVER_URL=turn:openrelay.metered.ca:80
   - TURN_USERNAME=your-username
   - TURN_CREDENTIAL=your-credential
   ```

2. **自建 coturn 服务器**：
   - 查看 `TURN_SETUP.md` 获取详细配置指南
   - 使用 `docker-compose.turn.yml` 一键部署

详细配置说明请参考 [TURN_SETUP.md](./TURN_SETUP.md)

## 许可证

MIT
