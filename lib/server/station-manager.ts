import { Station, Device } from '@/types';

export class StationManager {
  private stations: Map<string, Station> = new Map();

  /**
   * 创建新的 Station
   */
  createStation(creatorId: string): Station {
    const stationId = this.generateStationId();
    const station: Station = {
      id: stationId,
      creatorId,
      devices: new Map(),
      createdAt: new Date(),
    };
    this.stations.set(stationId, station);
    return station;
  }

  /**
   * 获取 Station（不区分大小写）
   */
  getStation(stationId: string): Station | undefined {
    const upperId = stationId.toUpperCase();
    // 先尝试精确匹配
    if (this.stations.has(upperId)) {
      return this.stations.get(upperId);
    }
    // 如果不区分大小写查找
    for (const [id, station] of this.stations.entries()) {
      if (id.toUpperCase() === upperId) {
        return station;
      }
    }
    return undefined;
  }

  /**
   * 设备加入 Station（不区分大小写）
   */
  joinStation(stationId: string, device: Device): boolean {
    const station = this.getStation(stationId);
    if (!station) {
      return false;
    }
    // 检查设备是否已经存在
    if (station.devices.has(device.id)) {
      // 设备已存在，更新设备信息
      const existingDevice = station.devices.get(device.id);
      if (existingDevice) {
        existingDevice.socketId = device.socketId;
        existingDevice.lastHeartbeat = device.lastHeartbeat;
        // 不覆盖文件列表，保留原有文件
      }
      return true;
    }
    // 检查是否有其他设备使用相同的 socket ID（避免重复）
    for (const [existingDeviceId, existingDevice] of station.devices.entries()) {
      if (existingDevice.socketId === device.socketId && existingDevice.socketId) {
        console.log(`Device with socket ${device.socketId} already exists in station, updating: ${existingDeviceId}`);
        // 更新现有设备的 socket ID 和其他信息
        existingDevice.socketId = device.socketId;
        existingDevice.lastHeartbeat = device.lastHeartbeat;
        return true;
      }
    }
    station.devices.set(device.id, device);
    return true;
  }

  /**
   * 设备离开 Station（不区分大小写）
   */
  leaveStation(stationId: string, deviceId: string): boolean {
    const station = this.getStation(stationId);
    if (!station) {
      return false;
    }
    const removed = station.devices.delete(deviceId);
    
    // 如果 Station 为空，删除它
    if (station.devices.size === 0) {
      this.stations.delete(stationId);
    }
    
    return removed;
  }

  /**
   * 移除设备（用于心跳超时）
   */
  removeDevice(deviceId: string): string[] {
    const affectedStations: string[] = [];
    
    for (const [stationId, station] of this.stations.entries()) {
      if (station.devices.has(deviceId)) {
        station.devices.delete(deviceId);
        affectedStations.push(stationId);
        
        // 如果 Station 为空，删除它
        if (station.devices.size === 0) {
          this.stations.delete(stationId);
        }
      }
    }
    
    return affectedStations;
  }

  /**
   * 获取 Station 中的所有设备（不区分大小写）
   */
  getDevices(stationId: string): Device[] {
    const station = this.getStation(stationId);
    if (!station) {
      return [];
    }
    return Array.from(station.devices.values());
  }

  /**
   * 检查 Station 是否存在（不区分大小写）
   */
  hasStation(stationId: string): boolean {
    const upperId = stationId.toUpperCase();
    if (this.stations.has(upperId)) {
      return true;
    }
    for (const id of this.stations.keys()) {
      if (id.toUpperCase() === upperId) {
        return true;
      }
    }
    return false;
  }

  /**
   * 生成唯一的 Station ID（格式：两个字母 + 4个数字，字母统一为大写）
   */
  private generateStationId(): string {
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    const numbers = '0123456789';
    
    let id: string;
    do {
      // 生成两个随机字母（统一为大写）
      const letter1 = letters[Math.floor(Math.random() * letters.length)];
      const letter2 = letters[Math.floor(Math.random() * letters.length)];
      // 生成4个随机数字
      const num1 = numbers[Math.floor(Math.random() * numbers.length)];
      const num2 = numbers[Math.floor(Math.random() * numbers.length)];
      const num3 = numbers[Math.floor(Math.random() * numbers.length)];
      const num4 = numbers[Math.floor(Math.random() * numbers.length)];
      
      id = `${letter1}${letter2}${num1}${num2}${num3}${num4}`;
    } while (this.stations.has(id.toUpperCase()));
    return id;
  }

  /**
   * 获取所有 Station（用于调试）
   */
  getAllStations(): Station[] {
    return Array.from(this.stations.values());
  }
}

// 单例模式
export const stationManager = new StationManager();
