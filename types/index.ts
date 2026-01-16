// Station 相关类型
export interface Station {
  id: string;
  creatorId: string;
  devices: Map<string, Device>;
  createdAt: Date;
}

// 设备类型
export interface Device {
  id: string;
  name: string;
  stationId: string;
  files: FileMetadata[];
  lastHeartbeat: Date;
  socketId?: string; // Socket.io connection ID
}

// 文件元数据
export interface FileMetadata {
  id: string;
  name: string;
  size: number;
  type: string;
  hash?: string;
  deviceId: string;
  sharedAt: Date;
}

// WebSocket 消息类型
export type ClientMessage =
  | { type: 'create-station'; deviceName?: string }
  | { type: 'join-station'; stationId: string; deviceName?: string; deviceId?: string }
  | { type: 'share-file'; file: FileMetadata }
  | { type: 'webrtc-offer'; targetDeviceId: string; offer: RTCSessionDescriptionInit }
  | { type: 'webrtc-answer'; targetDeviceId: string; answer: RTCSessionDescriptionInit }
  | { type: 'webrtc-ice-candidate'; targetDeviceId: string; candidate: RTCIceCandidateInit }
  | { type: 'request-file'; fileId: string; targetDeviceId: string }
  | { type: 'heartbeat' }
  | { type: 'leave-station' };

export type ServerMessage =
  | { type: 'station-created'; stationId: string; deviceId: string; devices: DeviceInfo[]; files: FileMetadata[] }
  | { type: 'station-joined'; stationId: string; deviceId: string; devices: DeviceInfo[]; files: FileMetadata[] }
  | { type: 'device-joined'; device: DeviceInfo }
  | { type: 'device-left'; deviceId: string }
  | { type: 'file-shared'; file: FileMetadata }
  | { type: 'webrtc-offer'; fromDeviceId: string; offer: RTCSessionDescriptionInit }
  | { type: 'webrtc-answer'; fromDeviceId: string; answer: RTCSessionDescriptionInit }
  | { type: 'webrtc-ice-candidate'; fromDeviceId: string; candidate: RTCIceCandidateInit }
  | { type: 'file-request'; fileId: string; fromDeviceId: string }
  | { type: 'error'; message: string };

// 用于传输的设备信息（不包含敏感信息）
export interface DeviceInfo {
  id: string;
  name: string;
  files: FileMetadata[];
}

// WebRTC 文件传输消息（仅元数据，二进制数据单独传输）
export interface FileTransferMessage {
  type: 'file-start' | 'file-chunk' | 'file-end' | 'file-error';
  fileId?: string;
  fileName?: string;
  fileSize?: number;
  chunkIndex?: number;
  totalChunks?: number;
  error?: string;
}
