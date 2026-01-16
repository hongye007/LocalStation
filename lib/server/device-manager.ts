import { Device } from '@/types';
import { stationManager } from './station-manager';

export class DeviceManager {
  private devices: Map<string, Device> = new Map();
  private heartbeatInterval: NodeJS.Timeout | null = null;
  private readonly HEARTBEAT_CHECK_INTERVAL = 10000; // 10秒检查一次
  private readonly HEARTBEAT_TIMEOUT = 20000; // 20秒超时，允许10秒内重连（10秒检查间隔 + 10秒重连窗口）

  /**
   * 注册设备
   */
  registerDevice(device: Device): void {
    this.devices.set(device.id, device);
    this.updateHeartbeat(device.id);
  }

  /**
   * 注销设备
   */
  unregisterDevice(deviceId: string): void {
    this.devices.delete(deviceId);
  }

  /**
   * 获取设备
   */
  getDevice(deviceId: string): Device | undefined {
    return this.devices.get(deviceId);
  }

  /**
   * 更新设备心跳时间
   */
  updateHeartbeat(deviceId: string): void {
    const device = this.devices.get(deviceId);
    if (device) {
      device.lastHeartbeat = new Date();
    }
  }

  /**
   * 更新设备 Socket ID
   */
  updateSocketId(deviceId: string, socketId: string): void {
    const device = this.devices.get(deviceId);
    if (device) {
      device.socketId = socketId;
    }
  }

  /**
   * 添加文件到设备
   */
  addFileToDevice(deviceId: string, file: Device['files'][0]): boolean {
    const device = this.devices.get(deviceId);
    if (!device) {
      return false;
    }
    device.files.push(file);
    return true;
  }

  /**
   * 从设备移除文件
   */
  removeFileFromDevice(deviceId: string, fileId: string): boolean {
    const device = this.devices.get(deviceId);
    if (!device) {
      return false;
    }
    const index = device.files.findIndex(f => f.id === fileId);
    if (index === -1) {
      return false;
    }
    device.files.splice(index, 1);
    return true;
  }

  /**
   * 启动心跳检测
   */
  startHeartbeatCheck(callback: (deviceId: string, affectedStations: string[]) => void): void {
    if (this.heartbeatInterval) {
      return; // 已经启动
    }

    this.heartbeatInterval = setInterval(() => {
      const now = new Date();
      const timeoutDevices: string[] = [];

      for (const [deviceId, device] of this.devices.entries()) {
        const timeSinceLastHeartbeat = now.getTime() - device.lastHeartbeat.getTime();
        if (timeSinceLastHeartbeat > this.HEARTBEAT_TIMEOUT) {
          timeoutDevices.push(deviceId);
        }
      }

      // 移除超时设备
      for (const deviceId of timeoutDevices) {
        const affectedStations = stationManager.removeDevice(deviceId);
        this.devices.delete(deviceId);
        callback(deviceId, affectedStations);
      }
    }, this.HEARTBEAT_CHECK_INTERVAL);
  }

  /**
   * 停止心跳检测
   */
  stopHeartbeatCheck(): void {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }
  }

  /**
   * 获取所有设备（用于调试）
   */
  getAllDevices(): Device[] {
    return Array.from(this.devices.values());
  }
}

// 单例模式
export const deviceManager = new DeviceManager();
