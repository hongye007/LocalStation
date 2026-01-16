import { Server as SocketIOServer } from 'socket.io';
import { Server as HTTPServer } from 'http';
import { stationManager } from './station-manager';
import { deviceManager } from './device-manager';
import { Device, ClientMessage, ServerMessage, FileMetadata } from '@/types';

export class WebSocketServer {
  private io: SocketIOServer | null = null;
  private deviceSocketMap: Map<string, string> = new Map(); // deviceId -> socketId

  /**
   * 初始化 WebSocket 服务器
   */
  initialize(httpServer: HTTPServer): void {
    this.io = new SocketIOServer(httpServer, {
      cors: {
        origin: '*',
        methods: ['GET', 'POST'],
      },
      path: '/api/socket',
    });

    this.io.on('connection', (socket) => {
      console.log('Client connected:', socket.id);

      socket.on('message', async (message: ClientMessage) => {
        console.log('Received message:', message.type, 'from socket:', socket.id);
        await this.handleMessage(socket, message);
      });

      socket.on('disconnect', () => {
        console.log('Client disconnected:', socket.id);
        // 不立即处理断开，因为可能是重连
        // 让心跳检测机制来处理离线设备
        // 但需要更新 deviceSocketMap，移除旧的 socket ID 映射
        const deviceId = this.findDeviceIdBySocket(socket.id);
        if (deviceId) {
          // 移除 socket 映射，但保留设备（等待重连或心跳超时）
          this.deviceSocketMap.delete(deviceId);
          const device = deviceManager.getDevice(deviceId);
          if (device) {
            device.socketId = undefined;
          }
        }
      });

      socket.on('error', (error) => {
        console.error('Socket error:', error);
      });
    });

    // 启动心跳检测
    deviceManager.startHeartbeatCheck((deviceId, affectedStations) => {
      this.notifyDeviceLeft(deviceId, affectedStations);
    });
  }

  /**
   * 处理客户端消息
   */
  private async handleMessage(socket: any, message: ClientMessage): Promise<void> {
    try {
      switch (message.type) {
        case 'create-station':
          await this.handleCreateStation(socket, message.deviceName);
          break;
        case 'join-station':
          await this.handleJoinStation(socket, message.stationId, message.deviceName, message.deviceId);
          break;
        case 'share-file':
          await this.handleShareFile(socket, message.file);
          break;
        case 'webrtc-offer':
          await this.handleWebRTCOffer(socket, message.targetDeviceId, message.offer);
          break;
        case 'webrtc-answer':
          await this.handleWebRTCAnswer(socket, message.targetDeviceId, message.answer);
          break;
        case 'webrtc-ice-candidate':
          await this.handleWebRTCIceCandidate(socket, message.targetDeviceId, message.candidate);
          break;
        case 'request-file':
          await this.handleRequestFile(socket, message.fileId, message.targetDeviceId);
          break;
        case 'heartbeat':
          await this.handleHeartbeat(socket);
          break;
        case 'leave-station':
          await this.handleLeaveStation(socket);
          break;
      }
    } catch (error) {
      console.error('Error handling message:', error);
      this.sendMessage(socket, { type: 'error', message: String(error) });
    }
  }

  /**
   * 创建 Station
   */
  private async handleCreateStation(socket: any, deviceName?: string): Promise<void> {
    // 检查是否已经有设备使用这个 socket（可能是重连）
    const existingDeviceId = this.findDeviceIdBySocket(socket.id);
    if (existingDeviceId) {
      const existingDevice = deviceManager.getDevice(existingDeviceId);
      if (existingDevice && existingDevice.stationId) {
        // 设备已经在某个 Station 中，返回该 Station 的信息
        const station = stationManager.getStation(existingDevice.stationId);
        if (station) {
          console.log(`Device ${existingDeviceId} already in station ${existingDevice.stationId}, returning station info`);
          existingDevice.socketId = socket.id;
          deviceManager.updateSocketId(existingDeviceId, socket.id);
          this.deviceSocketMap.set(existingDeviceId, socket.id);
          deviceManager.updateHeartbeat(existingDeviceId);
          
          const devices = stationManager.getDevices(station.id);
          const allFiles: FileMetadata[] = [];
          devices.forEach(d => {
            allFiles.push(...d.files);
          });
          
          this.sendMessage(socket, {
            type: 'station-created',
            stationId: station.id,
            deviceId: existingDevice.id,
            devices: devices.map(d => ({
              id: d.id,
              name: d.name,
              files: d.files,
            })),
            files: allFiles,
          });
          return;
        }
      }
    }
    
    // 检查是否有空的 Station（只有创建者，且创建者的 socketId 为空）
    // 这可能是创建者重连的情况
    const allStations = stationManager.getAllStations();
    for (const station of allStations) {
      if (station.devices.size === 1) {
        const [onlyDeviceId, onlyDevice] = Array.from(station.devices.entries())[0];
        if (onlyDeviceId === station.creatorId && !onlyDevice.socketId) {
          // 可能是创建者重连，更新 socketId
          console.log(`Possible creator reconnection: updating device ${onlyDeviceId} socket for station ${station.id}`);
          onlyDevice.socketId = socket.id;
          deviceManager.updateSocketId(onlyDeviceId, socket.id);
          this.deviceSocketMap.set(onlyDeviceId, socket.id);
          deviceManager.updateHeartbeat(onlyDeviceId);
          
          const devices = stationManager.getDevices(station.id);
          const allFiles: FileMetadata[] = [];
          devices.forEach(d => {
            allFiles.push(...d.files);
          });
          
          this.sendMessage(socket, {
            type: 'station-created',
            stationId: station.id,
            deviceId: onlyDeviceId,
            devices: devices.map(d => ({
              id: d.id,
              name: d.name,
              files: d.files,
            })),
            files: allFiles,
          });
          return;
        }
      }
    }
    
    const deviceId = this.generateDeviceId();
    // 使用设备 ID 的随机部分生成名称，确保唯一性
    const nameSuffix = deviceId.split('-').slice(1).join('-').substring(0, 6).toUpperCase();
    const device: Device = {
      id: deviceId,
      name: deviceName || `Device-${nameSuffix}`,
      stationId: '',
      files: [],
      lastHeartbeat: new Date(),
      socketId: socket.id,
    };

    const station = stationManager.createStation(deviceId);
    device.stationId = station.id;
    station.devices.set(deviceId, device);

    deviceManager.registerDevice(device);
    this.deviceSocketMap.set(deviceId, socket.id);
    
    // 立即更新心跳，确保设备不会被立即移除
    deviceManager.updateHeartbeat(deviceId);

    // 获取所有设备和文件（创建时只有自己）
    const devices = stationManager.getDevices(station.id);
    const allFiles: FileMetadata[] = [];
    devices.forEach(d => {
      allFiles.push(...d.files);
    });

    console.log(`Station created: ${station.id}, device: ${deviceId}, total devices: ${devices.length}`);
    console.log(`  Devices in station:`, devices.map(d => `${d.id} (${d.name})`).join(', '));

    // 发送创建成功消息，包含完整信息（类似 station-joined）
    this.sendMessage(socket, {
      type: 'station-created',
      stationId: station.id,
      deviceId: device.id,
      devices: devices.map(d => ({
        id: d.id,
        name: d.name,
        files: d.files,
      })),
      files: allFiles,
    });
  }

  /**
   * 加入 Station
   */
  private async handleJoinStation(socket: any, stationId: string, deviceName?: string, providedDeviceId?: string): Promise<void> {
    console.log(`Attempting to join station: ${stationId}, socket: ${socket.id}`);
    
    const station = stationManager.getStation(stationId);
    if (!station) {
      console.error(`Station not found: ${stationId}`);
      console.log('Available stations:', stationManager.getAllStations().map(s => s.id));
      this.sendMessage(socket, { type: 'error', message: `Station not found: ${stationId}` });
      return;
    }
    
    // 如果提供了 deviceId，检查是否是设备重连
    if (providedDeviceId) {
      const device = deviceManager.getDevice(providedDeviceId);
      if (device && device.stationId === stationId) {
        // 设备在 Station 中，检查是否有 socketId
        const stationDevice = station.devices.get(providedDeviceId);
        if (stationDevice && (!stationDevice.socketId || stationDevice.socketId !== socket.id)) {
          // 设备重连，更新 socket ID
          console.log(`Device ${providedDeviceId} reconnected (provided deviceId), updating socket ID`);
          stationDevice.socketId = socket.id;
          device.socketId = socket.id;
          deviceManager.updateSocketId(providedDeviceId, socket.id);
          this.deviceSocketMap.set(providedDeviceId, socket.id);
          deviceManager.updateHeartbeat(providedDeviceId);
          
          // 获取所有设备和文件
          const devices = stationManager.getDevices(stationId);
          const allFiles: FileMetadata[] = [];
          devices.forEach(d => {
            allFiles.push(...d.files);
          });
          
          // 发送重新加入成功消息
          this.sendMessage(socket, {
            type: 'station-joined',
            stationId: stationId,
            deviceId: providedDeviceId,
            devices: devices.map(d => ({
              id: d.id,
              name: d.name,
              files: d.files,
            })),
            files: allFiles,
          });
          return;
        }
      }
    }
    
    // 检查是否已经有设备使用这个 socket（可能是重连）
    const existingDeviceId = this.findDeviceIdBySocket(socket.id);
    if (existingDeviceId) {
      const existingDevice = deviceManager.getDevice(existingDeviceId);
      if (existingDevice && existingDevice.stationId === stationId) {
        // 设备重连，更新 socket ID
        console.log(`Device reconnected: ${existingDeviceId}, updating socket ID`);
        existingDevice.socketId = socket.id;
        deviceManager.updateSocketId(existingDeviceId, socket.id);
        this.deviceSocketMap.set(existingDeviceId, socket.id);
        deviceManager.updateHeartbeat(existingDeviceId);
        
        // 获取所有设备和文件
        const devices = stationManager.getDevices(stationId);
        const allFiles: FileMetadata[] = [];
        devices.forEach(d => {
          allFiles.push(...d.files);
        });
        
        // 发送重新加入成功消息
        this.sendMessage(socket, {
          type: 'station-joined',
          stationId: stationId,
          deviceId: existingDevice.id,
          devices: devices.map(d => ({
            id: d.id,
            name: d.name,
            files: d.files,
          })),
          files: allFiles,
        });
        return;
      }
    }
    
    // 检查 Station 中是否已有设备使用相同的 socket（通过遍历检查）
    for (const [deviceId, device] of station.devices.entries()) {
      if (device.socketId === socket.id) {
        // 找到使用相同 socket 的设备，更新并返回
        console.log(`Found existing device ${deviceId} with same socket, updating`);
        device.socketId = socket.id;
        deviceManager.updateSocketId(deviceId, socket.id);
        this.deviceSocketMap.set(deviceId, socket.id);
        deviceManager.updateHeartbeat(deviceId);
        
        // 获取所有设备和文件
        const devices = stationManager.getDevices(stationId);
        const allFiles: FileMetadata[] = [];
        devices.forEach(d => {
          allFiles.push(...d.files);
        });
        
        // 发送重新加入成功消息
        this.sendMessage(socket, {
          type: 'station-joined',
          stationId: station.id,
          deviceId: deviceId,
          devices: devices.map(d => ({
            id: d.id,
            name: d.name,
            files: d.files,
          })),
          files: allFiles,
        });
        return;
      }
    }
    
    // 如果 Station 中只有一个设备（创建者），且该设备的 socket 已断开，检查是否是创建者重连
    // 如果当前 socket 没有对应的设备，且 Station 只有创建者且创建者没有 socketId，则认为是创建者重连
    if (station.devices.size === 1) {
      const [onlyDeviceId, onlyDevice] = Array.from(station.devices.entries())[0];
      if (onlyDeviceId === station.creatorId && !onlyDevice.socketId) {
        // 检查当前 socket 是否已经映射到其他设备
        const socketDeviceId = this.findDeviceIdBySocket(socket.id);
        if (!socketDeviceId) {
          // 当前 socket 没有对应的设备，且创建者没有 socketId，认为是创建者重连（刷新页面场景）
          console.log(`Creator device ${onlyDeviceId} reconnected (likely page refresh), updating socket`);
          onlyDevice.socketId = socket.id;
          deviceManager.updateSocketId(onlyDeviceId, socket.id);
          this.deviceSocketMap.set(onlyDeviceId, socket.id);
          deviceManager.updateHeartbeat(onlyDeviceId);
          
          // 获取所有设备和文件
          const devices = stationManager.getDevices(stationId);
          const allFiles: FileMetadata[] = [];
          devices.forEach(d => {
            allFiles.push(...d.files);
          });
          
          // 发送重新加入成功消息
          this.sendMessage(socket, {
            type: 'station-joined',
            stationId: station.id,
            deviceId: onlyDeviceId,
            devices: devices.map(d => ({
              id: d.id,
              name: d.name,
              files: d.files,
            })),
            files: allFiles,
          });
          return;
        } else if (socketDeviceId === onlyDeviceId) {
          // socket 确实属于创建者，更新 socketId
          console.log(`Creator device ${onlyDeviceId} reconnected, updating socket`);
          onlyDevice.socketId = socket.id;
          deviceManager.updateSocketId(onlyDeviceId, socket.id);
          this.deviceSocketMap.set(onlyDeviceId, socket.id);
          deviceManager.updateHeartbeat(onlyDeviceId);
          
          // 获取所有设备和文件
          const devices = stationManager.getDevices(stationId);
          const allFiles: FileMetadata[] = [];
          devices.forEach(d => {
            allFiles.push(...d.files);
          });
          
          // 发送重新加入成功消息
          this.sendMessage(socket, {
            type: 'station-joined',
            stationId: station.id,
            deviceId: onlyDeviceId,
            devices: devices.map(d => ({
              id: d.id,
              name: d.name,
              files: d.files,
            })),
            files: allFiles,
          });
          return;
        }
        // 否则，这是新设备加入，继续下面的逻辑
      }
    }

    const deviceId = this.generateDeviceId();
    // 使用设备 ID 的随机部分生成名称，确保唯一性
    const nameSuffix = deviceId.split('-').slice(1).join('-').substring(0, 6).toUpperCase();
    const device: Device = {
      id: deviceId,
      name: deviceName || `Device-${nameSuffix}`,
      stationId: station.id,
      files: [],
      lastHeartbeat: new Date(),
      socketId: socket.id,
    };

    const joined = stationManager.joinStation(stationId, device);
    if (!joined) {
      console.error(`Failed to join station: ${stationId}`);
      this.sendMessage(socket, { type: 'error', message: 'Failed to join station' });
      return;
    }

    deviceManager.registerDevice(device);
    this.deviceSocketMap.set(deviceId, socket.id);

    // 获取所有设备和文件
    const devices = stationManager.getDevices(stationId);
    const allFiles: FileMetadata[] = [];
    devices.forEach(d => {
      allFiles.push(...d.files);
    });

    console.log(`Device ${deviceId} joined station ${stationId}, total devices: ${devices.length}`);

    // 发送加入成功消息
    this.sendMessage(socket, {
      type: 'station-joined',
      stationId: station.id,
      deviceId: device.id,
      devices: devices.map(d => ({
        id: d.id,
        name: d.name,
        files: d.files,
      })),
      files: allFiles,
    });

    // 通知其他设备有新设备加入（只有真正新加入时才通知）
    this.broadcastToStation(stationId, deviceId, {
      type: 'device-joined',
      device: {
        id: device.id,
        name: device.name,
        files: device.files,
      },
    });
  }

  /**
   * 分享文件
   */
  private async handleShareFile(socket: any, file: FileMetadata): Promise<void> {
    const deviceId = this.findDeviceIdBySocket(socket.id);
    if (!deviceId) {
      this.sendMessage(socket, { type: 'error', message: 'Device not found' });
      return;
    }

    const device = deviceManager.getDevice(deviceId);
    if (!device) {
      this.sendMessage(socket, { type: 'error', message: 'Device not found' });
      return;
    }

    deviceManager.addFileToDevice(deviceId, file);

    // 广播到 Station 内所有其他设备
    this.broadcastToStation(device.stationId, deviceId, {
      type: 'file-shared',
      file,
    });
  }

  /**
   * 处理 WebRTC Offer
   */
  private async handleWebRTCOffer(socket: any, targetDeviceId: string, offer: RTCSessionDescriptionInit): Promise<void> {
    const fromDeviceId = this.findDeviceIdBySocket(socket.id);
    if (!fromDeviceId) {
      return;
    }

    const targetSocketId = this.deviceSocketMap.get(targetDeviceId);
    if (!targetSocketId || !this.io) {
      return;
    }

    this.io.to(targetSocketId).emit('message', {
      type: 'webrtc-offer',
      fromDeviceId,
      offer,
    } as ServerMessage);
  }

  /**
   * 处理 WebRTC Answer
   */
  private async handleWebRTCAnswer(socket: any, targetDeviceId: string, answer: RTCSessionDescriptionInit): Promise<void> {
    const fromDeviceId = this.findDeviceIdBySocket(socket.id);
    if (!fromDeviceId) {
      return;
    }

    const targetSocketId = this.deviceSocketMap.get(targetDeviceId);
    if (!targetSocketId || !this.io) {
      return;
    }

    this.io.to(targetSocketId).emit('message', {
      type: 'webrtc-answer',
      fromDeviceId,
      answer,
    } as ServerMessage);
  }

  /**
   * 处理 WebRTC ICE Candidate
   */
  private async handleWebRTCIceCandidate(socket: any, targetDeviceId: string, candidate: RTCIceCandidateInit): Promise<void> {
    const fromDeviceId = this.findDeviceIdBySocket(socket.id);
    if (!fromDeviceId) {
      return;
    }

    const targetSocketId = this.deviceSocketMap.get(targetDeviceId);
    if (!targetSocketId || !this.io) {
      return;
    }

    this.io.to(targetSocketId).emit('message', {
      type: 'webrtc-ice-candidate',
      fromDeviceId,
      candidate,
    } as ServerMessage);
  }

  /**
   * 处理文件请求
   */
  private async handleRequestFile(socket: any, fileId: string, targetDeviceId: string): Promise<void> {
    const fromDeviceId = this.findDeviceIdBySocket(socket.id);
    if (!fromDeviceId) {
      return;
    }

    const targetSocketId = this.deviceSocketMap.get(targetDeviceId);
    if (!targetSocketId || !this.io) {
      return;
    }

    this.io.to(targetSocketId).emit('message', {
      type: 'file-request',
      fileId,
      fromDeviceId,
    } as ServerMessage);
  }

  /**
   * 处理心跳
   */
  private async handleHeartbeat(socket: any): Promise<void> {
    const deviceId = this.findDeviceIdBySocket(socket.id);
    if (deviceId) {
      deviceManager.updateHeartbeat(deviceId);
    }
  }

  /**
   * 处理离开 Station
   */
  private async handleLeaveStation(socket: any): Promise<void> {
    const deviceId = this.findDeviceIdBySocket(socket.id);
    if (!deviceId) {
      return;
    }

    const device = deviceManager.getDevice(deviceId);
    if (!device) {
      return;
    }

    const stationId = device.stationId;
    stationManager.leaveStation(stationId, deviceId);
    deviceManager.unregisterDevice(deviceId);
    this.deviceSocketMap.delete(deviceId);

    // 通知其他设备
    this.broadcastToStation(stationId, deviceId, {
      type: 'device-left',
      deviceId,
    });
  }

  /**
   * 处理断开连接
   */
  private handleDisconnect(socketId: string): void {
    const deviceId = this.findDeviceIdBySocket(socketId);
    if (!deviceId) {
      return;
    }

    const device = deviceManager.getDevice(deviceId);
    if (!device) {
      return;
    }

    // 只清除 socketId，不立即移除设备（由心跳机制处理）
    // 这样设备重连时可以更新 socketId 而不是创建新设备
    console.log(`Device ${deviceId} disconnected, clearing socket ID`);
    device.socketId = undefined;
    this.deviceSocketMap.delete(deviceId);
    
    // 不调用 leaveStation 和 unregisterDevice，让心跳机制处理设备移除
    // 不立即通知其他设备，因为设备可能很快重连
  }

  /**
   * 广播消息到 Station 内所有其他设备
   */
  private broadcastToStation(stationId: string, excludeDeviceId: string, message: ServerMessage): void {
    if (!this.io) {
      return;
    }

    const devices = stationManager.getDevices(stationId);
    console.log(`Broadcasting ${message.type} to station ${stationId}, exclude: ${excludeDeviceId}, total devices: ${devices.length}`);
    
    let broadcastCount = 0;
    let skippedCount = 0;
    devices.forEach(device => {
      if (device.id !== excludeDeviceId) {
        // 尝试从 deviceSocketMap 获取 socketId，如果设备对象中没有
        let socketId = device.socketId;
        if (!socketId) {
          // 从 deviceSocketMap 中查找
          for (const [did, sid] of this.deviceSocketMap.entries()) {
            if (did === device.id) {
              socketId = sid;
              // 更新设备的 socketId
              device.socketId = sid;
              break;
            }
          }
        }
        
        if (socketId) {
          console.log(`  -> Sending ${message.type} to device ${device.id} (${device.name}) [socket: ${socketId}]`);
          this.io!.to(socketId).emit('message', message);
          broadcastCount++;
        } else {
          console.log(`  -> Device ${device.id} (${device.name}) has no socket ID, skipping broadcast (device offline)`);
          skippedCount++;
        }
      }
    });
    console.log(`Broadcast complete: sent to ${broadcastCount} devices, skipped ${skippedCount} offline devices`);
  }

  /**
   * 通知设备离开
   */
  private notifyDeviceLeft(deviceId: string, affectedStations: string[]): void {
    if (!this.io) {
      return;
    }

    for (const stationId of affectedStations) {
      this.broadcastToStation(stationId, deviceId, {
        type: 'device-left',
        deviceId,
      });
    }
  }

  /**
   * 发送消息到客户端
   */
  private sendMessage(socket: any, message: ServerMessage): void {
    socket.emit('message', message);
  }

  /**
   * 通过 Socket ID 查找 Device ID
   */
  private findDeviceIdBySocket(socketId: string): string | undefined {
    for (const [deviceId, sid] of this.deviceSocketMap.entries()) {
      if (sid === socketId) {
        return deviceId;
      }
    }
    return undefined;
  }

  /**
   * 生成设备 ID
   */
  private generateDeviceId(): string {
    // 使用时间戳 + 随机数 + 计数器确保唯一性
    const timestamp = Date.now();
    const random = Math.random().toString(36).substring(2, 9);
    const counter = Math.floor(Math.random() * 10000);
    return `${timestamp}-${random}-${counter}`;
  }

  /**
   * 获取 Socket.io 实例
   */
  getIO(): SocketIOServer | null {
    return this.io;
  }
}

// 单例模式
export const webSocketServer = new WebSocketServer();
