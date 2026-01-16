import { FileTransferMessage, FileMetadata } from '@/types';
import { readFileAsBuffer, downloadBlob, saveFile } from './file-handler';

const CHUNK_SIZE = 64 * 1024; // 64KB chunks

export interface WebRTCPeer {
  deviceId: string;
  connection: RTCPeerConnection;
  dataChannel: RTCDataChannel | null;
  isInitiator: boolean;
}

export class WebRTCClient {
  private peers: Map<string, WebRTCPeer> = new Map();
  private fileChunks: Map<string, { chunks: ArrayBuffer[]; totalChunks: number; received: number }> = new Map();
  private downloadProgressCallbacks: Map<string, (progress: number) => void> = new Map();
  private downloadMetadataCallbacks: Map<string, (metadata: FileMetadata, file: File) => void> = new Map();
  private downloadPathCallbacks: Map<string, (path: string) => void> = new Map();
  private downloadFileHandles: Map<string, FileSystemWritableFileStream> = new Map();
  private pendingIceCandidates: Map<string, RTCIceCandidateInit[]> = new Map();

  /**
   * 创建 WebRTC 连接（作为发起方）
   */
  async createConnection(targetDeviceId: string): Promise<RTCDataChannel> {
    const connection = new RTCPeerConnection({
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
      ],
    });

    const dataChannel = connection.createDataChannel('fileTransfer', {
      ordered: true,
    });

    const peer: WebRTCPeer = {
      deviceId: targetDeviceId,
      connection,
      dataChannel,
      isInitiator: true,
    };

    this.setupDataChannel(dataChannel, targetDeviceId);
    this.setupConnection(connection, targetDeviceId);

    this.peers.set(targetDeviceId, peer);

    return dataChannel;
  }

  /**
   * 接受 WebRTC 连接（作为接收方）
   */
  async acceptConnection(targetDeviceId: string, offer: RTCSessionDescriptionInit): Promise<RTCSessionDescriptionInit> {
    const connection = new RTCPeerConnection({
      iceServers: [
        { urls: 'stun:stun.l.google.com:19302' },
      ],
    });

    const peer: WebRTCPeer = {
      deviceId: targetDeviceId,
      connection,
      dataChannel: null,
      isInitiator: false,
    };

    this.setupConnection(connection, targetDeviceId);

    // 等待 data channel
    connection.ondatachannel = (event) => {
      peer.dataChannel = event.channel;
      this.setupDataChannel(event.channel, targetDeviceId);
    };

    this.peers.set(targetDeviceId, peer);

    await connection.setRemoteDescription(offer);
    const answer = await connection.createAnswer();
    await connection.setLocalDescription(answer);

    // 设置 remote description 后，处理缓存的 ICE candidates
    await this.processPendingIceCandidates(targetDeviceId);

    return answer;
  }

  /**
   * 设置 Data Channel
   */
  private setupDataChannel(dataChannel: RTCDataChannel, deviceId: string): void {
    let currentFileId: string | null = null;
    let currentFileName: string | null = null;
    let expectingBinary = false;

    dataChannel.onopen = () => {
      console.log(`Data channel opened with ${deviceId}`);
    };

    dataChannel.onclose = () => {
      console.log(`Data channel closed with ${deviceId}`);
    };

    dataChannel.onerror = (error) => {
      console.error(`Data channel error with ${deviceId}:`, error);
    };

    dataChannel.onmessage = (event) => {
      // 检查数据类型
      if (typeof event.data === 'string') {
        // JSON 消息
        expectingBinary = false;
        this.handleDataChannelMessage(deviceId, event.data);
        try {
          const message = JSON.parse(event.data);
          if (message.type === 'file-start') {
            currentFileId = message.fileId;
            currentFileName = message.fileName;
            expectingBinary = true;
          } else if (message.type === 'file-chunk') {
            // 下一个消息应该是二进制数据
            expectingBinary = true;
          } else if (message.type === 'file-end') {
            // 文件传输完成，检查是否所有 chunks 都已接收
            if (currentFileId) {
              const fileData = this.fileChunks.get(currentFileId);
              const writable = this.downloadFileHandles.get(currentFileId);
              
              // 如果使用了流式写入，文件已经在接收数据块时保存完成
              // 只需要检查是否所有数据都已接收
              if (writable && fileData && fileData.received === fileData.totalChunks) {
                // 流式写入已完成，文件已保存
                // 清理
                this.fileChunks.delete(currentFileId);
                this.downloadProgressCallbacks.delete(currentFileId);
                this.downloadMetadataCallbacks.delete(currentFileId);
                this.downloadFileHandles.delete(currentFileId);
                
                // 通知元数据回调（文件已通过流式写入保存）
                const metadataCallback = this.downloadMetadataCallbacks.get(currentFileId);
                if (metadataCallback && currentFileName) {
                  const metadata: FileMetadata = {
                    id: currentFileId,
                    name: currentFileName,
                    size: 0, // 大小未知，因为使用了流式写入
                    type: 'application/octet-stream',
                    deviceId: '',
                    sharedAt: new Date(),
                  };
                  // 传递一个空的 File 对象，表示文件已保存
                  const emptyFile = new File([], currentFileName);
                  metadataCallback(metadata, emptyFile);
                }
                
                currentFileId = null;
                currentFileName = null;
              } else if (fileData && fileData.received === fileData.totalChunks && currentFileName) {
                // 没有使用流式写入，使用原来的方式（合并所有 chunks）
                const totalSize = fileData.chunks.reduce((sum, chunk) => sum + (chunk ? chunk.byteLength : 0), 0);
                const mergedBuffer = new Uint8Array(totalSize);
                let offset = 0;
                for (const chunk of fileData.chunks) {
                  if (chunk) {
                    mergedBuffer.set(new Uint8Array(chunk), offset);
                    offset += chunk.byteLength;
                  }
                }

                // 创建 Blob 和文件对象
                const blob = new Blob([mergedBuffer]);
                const downloadedFile = new File([blob], currentFileName, { type: blob.type || 'application/octet-stream' });
                
                // 通知下载完成
                const progressCallback = this.downloadProgressCallbacks.get(currentFileId);
                if (progressCallback) {
                  progressCallback(100);
                }
                
                // 通知元数据回调（用于保存文件和处理下载）
                const metadataCallback = this.downloadMetadataCallbacks.get(currentFileId);
                if (metadataCallback) {
                  // 创建文件元数据（使用文件名作为临时 ID，回调中会使用正确的 fileId）
                  const metadata: FileMetadata = {
                    id: currentFileId, // 临时使用文件名，回调中会使用正确的 fileId
                    name: currentFileName,
                    size: downloadedFile.size,
                    type: downloadedFile.type || 'application/octet-stream',
                    deviceId: '', // 将在回调中设置
                    sharedAt: new Date(),
                  };
                  // 将文件对象传递给回调，让回调处理下载和保存
                  metadataCallback(metadata, downloadedFile);
                } else {
                  // 如果没有回调，使用默认下载
                  downloadBlob(blob, currentFileName);
                }
                
                // 清理
                this.fileChunks.delete(currentFileId);
                this.downloadProgressCallbacks.delete(currentFileId);
                this.downloadMetadataCallbacks.delete(currentFileId);
                currentFileId = null;
                currentFileName = null;
              }
            }
            expectingBinary = false;
          }
        } catch (e) {
          // 忽略解析错误
        }
      } else if (expectingBinary && currentFileId) {
        // 二进制数据（文件 chunk）
        const fileData = this.fileChunks.get(currentFileId);
        if (fileData) {
          // 检查是否有文件句柄（流式写入）
          const writable = this.downloadFileHandles.get(currentFileId);
          if (writable) {
            // 直接写入到文件句柄
            writable.write(event.data).then(() => {
              fileData.received++;
              
              // 更新下载进度
              const progress = (fileData.received / fileData.totalChunks) * 100;
              const callback = this.downloadProgressCallbacks.get(currentFileId);
              if (callback) {
                callback(progress);
              }
              
              // 如果所有数据都已接收，关闭文件句柄
              if (fileData.received === fileData.totalChunks) {
                writable.close().then(() => {
                  this.downloadFileHandles.delete(currentFileId);
                  // 通知下载完成
                  const progressCallback = this.downloadProgressCallbacks.get(currentFileId);
                  if (progressCallback) {
                    progressCallback(100);
                  }
                  
                  // 通知元数据回调
                  const metadataCallback = this.downloadMetadataCallbacks.get(currentFileId);
                  if (metadataCallback && currentFileName) {
                    // 创建文件元数据
                    const metadata: FileMetadata = {
                      id: currentFileId,
                      name: currentFileName,
                      size: fileData.chunks.reduce((sum, chunk) => sum + (chunk ? chunk.byteLength : 0), 0),
                      type: 'application/octet-stream',
                      deviceId: '',
                      sharedAt: new Date(),
                    };
                    // 由于文件已经保存，这里传递一个空的 File 对象
                    const emptyFile = new File([], currentFileName);
                    metadataCallback(metadata, emptyFile);
                  }
                  
                  // 清理
                  this.fileChunks.delete(currentFileId);
                  this.downloadProgressCallbacks.delete(currentFileId);
                  this.downloadMetadataCallbacks.delete(currentFileId);
                }).catch((error) => {
                  console.error('Error closing file handle:', error);
                });
              }
            }).catch((error) => {
              console.error('Error writing to file:', error);
              // 如果写入失败，回退到内存存储
              const emptyIndex = fileData.chunks.findIndex(chunk => !chunk);
              if (emptyIndex >= 0) {
                fileData.chunks[emptyIndex] = event.data;
                fileData.received++;
                
                // 更新下载进度
                const progress = (fileData.received / fileData.totalChunks) * 100;
                const callback = this.downloadProgressCallbacks.get(currentFileId);
                if (callback) {
                  callback(progress);
                }
              }
            });
          } else {
            // 没有文件句柄，使用原来的方式（存储在内存中）
            const emptyIndex = fileData.chunks.findIndex(chunk => !chunk);
            if (emptyIndex >= 0) {
              fileData.chunks[emptyIndex] = event.data;
              fileData.received++;
              
              // 更新下载进度
              const progress = (fileData.received / fileData.totalChunks) * 100;
              const callback = this.downloadProgressCallbacks.get(currentFileId);
              if (callback) {
                callback(progress);
              }
            }
          }
        }
        expectingBinary = false;
      }
    };
  }

  /**
   * 设置 Peer Connection
   */
  private setupConnection(connection: RTCPeerConnection, deviceId: string): void {
    connection.onicecandidate = (event) => {
      if (event.candidate) {
        // ICE candidate 将通过信令服务器发送
        // 注意：这里需要导入 signalingClient，但为了避免循环依赖，
        // 实际发送应该在外部处理
        console.log('ICE candidate generated for', deviceId);
      }
    };

    connection.onconnectionstatechange = () => {
      console.log(`Connection state with ${deviceId}:`, connection.connectionState);
      if (connection.connectionState === 'failed' || connection.connectionState === 'closed') {
        this.peers.delete(deviceId);
      }
    };
  }

  /**
   * 获取所有 peers（用于外部访问）
   */
  getPeers(): Map<string, WebRTCPeer> {
    return this.peers;
  }

  /**
   * 处理 Data Channel 消息（仅处理 JSON 消息）
   */
  private handleDataChannelMessage(deviceId: string, data: string): void {
    try {
      const message: FileTransferMessage = JSON.parse(data);

      switch (message.type) {
        case 'file-start':
          if (message.fileId && message.fileName && message.fileSize && message.totalChunks) {
            this.fileChunks.set(message.fileId, {
              chunks: new Array(message.totalChunks),
              totalChunks: message.totalChunks,
              received: 0,
            });
            // 通知开始下载
            const callback = this.downloadProgressCallbacks.get(message.fileId);
            if (callback) {
              callback(0);
            }
          }
          break;

        case 'file-end':
          // 文件结束消息，实际数据已经在二进制消息中处理
          console.log(`File transfer completed: ${message.fileId}`);
          break;

        case 'file-error':
          console.error('File transfer error:', message.error);
          if (message.fileId) {
            // 通知下载错误
            const callback = this.downloadProgressCallbacks.get(message.fileId);
            if (callback) {
              callback(-1); // -1 表示错误
            }
            this.fileChunks.delete(message.fileId);
            this.downloadProgressCallbacks.delete(message.fileId);
          }
          break;
      }
    } catch (error) {
      console.error('Error handling data channel message:', error);
    }
  }

  /**
   * 发送文件
   */
  async sendFile(deviceId: string, file: File, onProgress?: (progress: number) => void): Promise<void> {
    const peer = this.peers.get(deviceId);
    if (!peer || !peer.dataChannel || peer.dataChannel.readyState !== 'open') {
      throw new Error('Data channel not ready');
    }

    const fileBuffer = await readFileAsBuffer(file);
    const totalChunks = Math.ceil(fileBuffer.byteLength / CHUNK_SIZE);

    // 发送文件开始消息
    const startMessage: FileTransferMessage = {
      type: 'file-start',
      fileId: file.name,
      fileName: file.name,
      fileSize: file.size,
      totalChunks,
    };
    peer.dataChannel.send(JSON.stringify(startMessage));

    // 发送文件 chunks（先发送元数据，再发送二进制数据）
    for (let i = 0; i < totalChunks; i++) {
      const start = i * CHUNK_SIZE;
      const end = Math.min(start + CHUNK_SIZE, fileBuffer.byteLength);
      const chunk = fileBuffer.slice(start, end);

      // 先发送 chunk 元数据
      const chunkMeta: FileTransferMessage = {
        type: 'file-chunk',
        fileId: file.name,
        chunkIndex: i,
        totalChunks,
      };
      peer.dataChannel.send(JSON.stringify(chunkMeta));

      // 然后发送二进制数据
      peer.dataChannel.send(chunk);

      if (onProgress) {
        onProgress(((i + 1) / totalChunks) * 100);
      }
    }

    // 发送文件结束消息
    const endMessage: FileTransferMessage = {
      type: 'file-end',
      fileId: file.name,
      fileName: file.name,
    };
    peer.dataChannel.send(JSON.stringify(endMessage));
  }

  /**
   * 添加 ICE candidate
   */
  async addIceCandidate(deviceId: string, candidate: RTCIceCandidateInit): Promise<void> {
    const peer = this.peers.get(deviceId);
    if (!peer) {
      console.warn(`Peer not found for device ${deviceId}`);
      return;
    }

    // 检查 remote description 是否已设置
    if (!peer.connection.remoteDescription) {
      // 如果 remote description 还没设置，缓存这个 candidate
      console.log(`Remote description not set for device ${deviceId}, caching ICE candidate`);
      if (!this.pendingIceCandidates.has(deviceId)) {
        this.pendingIceCandidates.set(deviceId, []);
      }
      this.pendingIceCandidates.get(deviceId)!.push(candidate);
      return;
    }

    // 如果 remote description 已设置，直接添加 candidate
    try {
      await peer.connection.addIceCandidate(candidate);
    } catch (error) {
      console.error(`Error adding ICE candidate for device ${deviceId}:`, error);
    }
  }

  /**
   * 处理缓存的 ICE candidates（在设置 remote description 后调用）
   */
  private async processPendingIceCandidates(deviceId: string): Promise<void> {
    const peer = this.peers.get(deviceId);
    if (!peer) {
      return;
    }

    const pendingCandidates = this.pendingIceCandidates.get(deviceId);
    if (!pendingCandidates || pendingCandidates.length === 0) {
      return;
    }

    console.log(`Processing ${pendingCandidates.length} pending ICE candidates for device ${deviceId}`);
    
    // 添加所有缓存的 candidates
    for (const candidate of pendingCandidates) {
      try {
        await peer.connection.addIceCandidate(candidate);
      } catch (error) {
        console.error(`Error adding pending ICE candidate for device ${deviceId}:`, error);
      }
    }

    // 清除缓存的 candidates
    this.pendingIceCandidates.delete(deviceId);
  }

  /**
   * 设置远程描述
   */
  async setRemoteDescription(deviceId: string, description: RTCSessionDescriptionInit): Promise<void> {
    const peer = this.peers.get(deviceId);
    if (!peer) {
      console.warn(`Peer not found for device ${deviceId}`);
      return;
    }

    // 检查连接状态，避免在错误的时机设置
    const currentState = peer.connection.signalingState;
    if (currentState === 'stable') {
      // 如果已经是 stable 状态，说明可能已经设置过了，或者需要先设置 local description
      console.warn(`Connection state is stable for device ${deviceId}, skipping setRemoteDescription`);
      return;
    }

    try {
      await peer.connection.setRemoteDescription(description);
      // 设置 remote description 后，处理缓存的 ICE candidates
      await this.processPendingIceCandidates(deviceId);
    } catch (error) {
      console.error(`Error setting remote description for device ${deviceId}:`, error);
      // 如果是因为状态不对，尝试等待一下再设置
      if (error instanceof Error && error.name === 'InvalidStateError') {
        console.log(`Retrying setRemoteDescription for device ${deviceId} after delay`);
        await new Promise(resolve => setTimeout(resolve, 100));
        try {
          await peer.connection.setRemoteDescription(description);
          // 设置成功后，处理缓存的 ICE candidates
          await this.processPendingIceCandidates(deviceId);
        } catch (retryError) {
          console.error(`Retry failed for device ${deviceId}:`, retryError);
        }
      } else {
        throw error;
      }
    }
  }

  /**
   * 获取本地描述
   */
  getLocalDescription(deviceId: string): RTCSessionDescriptionInit | null {
    const peer = this.peers.get(deviceId);
    return peer?.connection.localDescription || null;
  }

  /**
   * 关闭连接
   */
  closeConnection(deviceId: string): void {
    const peer = this.peers.get(deviceId);
    if (peer) {
      if (peer.dataChannel) {
        peer.dataChannel.close();
      }
      peer.connection.close();
      this.peers.delete(deviceId);
    }
  }

  /**
   * 检查连接状态
   */
  isConnected(deviceId: string): boolean {
    const peer = this.peers.get(deviceId);
    return peer?.dataChannel?.readyState === 'open';
  }

  /**
   * 设置下载进度回调
   */
  setDownloadProgressCallback(fileId: string, callback: (progress: number) => void): void {
    this.downloadProgressCallbacks.set(fileId, callback);
  }

  /**
   * 移除下载进度回调
   */
  removeDownloadProgressCallback(fileId: string): void {
    this.downloadProgressCallbacks.delete(fileId);
  }

  /**
   * 设置下载元数据回调（用于保存文件和处理下载）
   */
  setDownloadMetadataCallback(fileId: string, callback: (metadata: FileMetadata, file: File) => void): void {
    this.downloadMetadataCallbacks.set(fileId, callback);
  }

  /**
   * 移除下载元数据回调
   */
  removeDownloadMetadataCallback(fileId: string): void {
    this.downloadMetadataCallbacks.delete(fileId);
  }

  /**
   * 设置下载路径回调（用于显示保存路径）
   */
  setDownloadPathCallback(fileId: string, callback: (path: string) => void): void {
    this.downloadPathCallbacks.set(fileId, callback);
  }

  /**
   * 移除下载路径回调
   */
  removeDownloadPathCallback(fileId: string): void {
    this.downloadPathCallbacks.delete(fileId);
  }
}

// 单例模式
export const webRTCClient = new WebRTCClient();
