'use client';

import { useState, useEffect, useCallback } from 'react';
import { signalingClient } from '@/lib/client/signaling-client';
import { webRTCClient, WebRTCPeer } from '@/lib/client/webrtc-client';
import { DeviceInfo, FileMetadata, ServerMessage } from '@/types';
import { getFile, saveFile } from '@/lib/client/file-handler';

interface DownloadState {
  progress: number; // 0-100, or -1 for error
  status: 'idle' | 'downloading' | 'completed' | 'error';
  savedPath?: string; // 保存的文件路径信息
}

interface StationState {
  stationId: string | null;
  deviceId: string | null;
  devices: DeviceInfo[];
  files: FileMetadata[];
  connected: boolean;
  downloadStates: Map<string, DownloadState>;
}

export function useStation() {
  const [state, setState] = useState<StationState>({
    stationId: null,
    deviceId: null,
    devices: [],
    files: [],
    connected: false,
    downloadStates: new Map(),
  });

  useEffect(() => {
    const unsubscribe = signalingClient.onMessage((message: ServerMessage) => {
      switch (message.type) {
        case 'station-created':
          setState(prev => {
            // 如果已经连接到同一个 Station，不重复设置
            if (prev.connected && prev.stationId === message.stationId) {
              console.log('Already connected to station, ignoring station-created');
              return prev;
            }
            // 保存 deviceId 到 localStorage，用于刷新后重连
            if (message.deviceId) {
              localStorage.setItem(`station_${message.stationId}_deviceId`, message.deviceId);
            }
            return {
              ...prev,
              stationId: message.stationId,
              deviceId: message.deviceId,
              devices: message.devices,
              files: message.files,
              connected: true,
            };
          });
          break;

        case 'station-joined':
          setState(prev => {
            // 如果已经连接到同一个 Station，不重复设置
            if (prev.connected && prev.stationId === message.stationId && prev.deviceId === message.deviceId) {
              console.log('Already connected to station, ignoring station-joined');
              return prev;
            }
            // 保存 deviceId 到 localStorage，用于刷新后重连
            if (message.deviceId) {
              localStorage.setItem(`station_${message.stationId}_deviceId`, message.deviceId);
            }
            return {
              ...prev,
              stationId: message.stationId,
              deviceId: message.deviceId,
              devices: message.devices,
              files: message.files,
              connected: true,
            };
          });
          break;

        case 'device-joined':
          setState(prev => {
            // 检查设备是否已存在，避免重复添加
            const deviceExists = prev.devices.some(d => d.id === message.device.id);
            if (deviceExists) {
              console.log('Device already exists, skipping:', message.device.id);
              return prev;
            }
            console.log('Adding new device:', message.device.id, message.device.name);
            return {
              ...prev,
              devices: [...prev.devices, message.device],
              files: [...prev.files, ...message.device.files],
            };
          });
          break;

        case 'device-left':
          setState(prev => {
            const device = prev.devices.find(d => d.id === message.deviceId);
            const deviceFiles = device?.files || [];
            return {
              ...prev,
              devices: prev.devices.filter(d => d.id !== message.deviceId),
              files: prev.files.filter(f => !deviceFiles.some(df => df.id === f.id)),
            };
          });
          break;

        case 'file-shared':
          setState(prev => ({
            ...prev,
            files: [...prev.files, message.file],
          }));
          break;

        case 'webrtc-offer':
          handleWebRTCOffer(message.fromDeviceId, message.offer);
          break;

        case 'webrtc-answer':
          handleWebRTCAnswer(message.fromDeviceId, message.answer);
          break;

        case 'webrtc-ice-candidate':
          handleWebRTCIceCandidate(message.fromDeviceId, message.candidate);
          break;

        case 'file-request':
          handleFileRequest(message.fileId, message.fromDeviceId);
          break;
      }
    });

    return () => {
      unsubscribe();
    };
  }, []);

  const handleWebRTCOffer = async (fromDeviceId: string, offer: RTCSessionDescriptionInit) => {
    const answer = await webRTCClient.acceptConnection(fromDeviceId, offer);
    signalingClient.send({
      type: 'webrtc-answer',
      targetDeviceId: fromDeviceId,
      answer,
    });
    
    // 设置 ICE candidate 处理
    const peer = webRTCClient.getPeers().get(fromDeviceId);
    if (peer) {
      peer.connection.onicecandidate = (event) => {
        if (event.candidate) {
          signalingClient.send({
            type: 'webrtc-ice-candidate',
            targetDeviceId: fromDeviceId,
            candidate: event.candidate,
          });
        }
      };
    }
  };

  const handleWebRTCAnswer = async (fromDeviceId: string, answer: RTCSessionDescriptionInit) => {
    try {
      await webRTCClient.setRemoteDescription(fromDeviceId, answer);
    } catch (error) {
      console.error('Error setting remote description:', error);
    }
  };

  const handleWebRTCIceCandidate = async (fromDeviceId: string, candidate: RTCIceCandidateInit) => {
    await webRTCClient.addIceCandidate(fromDeviceId, candidate);
  };

  const handleFileRequest = async (fileId: string, fromDeviceId: string) => {
    const file = await getFile(fileId);
    if (!file) {
      console.error('File not found:', fileId);
      return;
    }

    // 建立 WebRTC 连接并发送文件
    try {
      const dataChannel = await webRTCClient.createConnection(fromDeviceId);
      
      // 设置 ICE candidate 处理
      const peer = webRTCClient.getPeers().get(fromDeviceId);
      if (peer) {
        peer.connection.onicecandidate = (event) => {
          if (event.candidate) {
            signalingClient.send({
              type: 'webrtc-ice-candidate',
              targetDeviceId: fromDeviceId,
              candidate: event.candidate,
            });
          }
        };
      }
      
      // 创建 offer
      const offer = await peer!.connection.createOffer();
      await peer!.connection.setLocalDescription(offer);
      
      // 发送 offer
      signalingClient.send({
        type: 'webrtc-offer',
        targetDeviceId: fromDeviceId,
        offer,
      });
      
      // 等待连接建立
      await new Promise((resolve) => {
        if (dataChannel.readyState === 'open') {
          resolve(undefined);
        } else {
          dataChannel.onopen = () => resolve(undefined);
        }
      });

      // 发送文件
      await webRTCClient.sendFile(fromDeviceId, file, (progress) => {
        console.log('Upload progress:', progress);
      });
    } catch (error) {
      console.error('Error sending file:', error);
    }
  };

  const createStation = useCallback(async (deviceName?: string) => {
    signalingClient.send({
      type: 'create-station',
      deviceName,
    });
  }, []);

  const joinStation = useCallback(async (stationId: string, deviceName?: string) => {
    // 从 localStorage 读取 deviceId，用于刷新后重连
    const savedDeviceId = localStorage.getItem(`station_${stationId}_deviceId`);
    signalingClient.send({
      type: 'join-station',
      stationId,
      deviceName,
      deviceId: savedDeviceId || undefined,
    });
  }, []);

  const shareFile = useCallback(async (file: FileMetadata) => {
    signalingClient.send({
      type: 'share-file',
      file,
    });
  }, []);

  const downloadFile = useCallback(async (file: FileMetadata) => {
    const device = state.devices.find(d => d.id === file.deviceId);
    if (!device) {
      console.error('Device not found');
      return;
    }

    // 先让用户选择保存位置
    let fileHandle: any = null;
    let savedPath: string | null = null;
    
    if ('showSaveFilePicker' in window) {
      try {
        const { getFileExtension } = await import('@/lib/client/file-handler');
        const extension = getFileExtension(file.name, file.type);
        const pickerOptions: any = {
          suggestedName: file.name,
        };

        if (extension) {
          const mimeType = file.type || 'application/octet-stream';
          pickerOptions.types = [{
            description: '文件',
            accept: {
              [mimeType]: [extension],
            },
          }];
        }

        // @ts-ignore
        fileHandle = await window.showSaveFilePicker(pickerOptions);
        
        // 尝试获取路径信息
        savedPath = fileHandle.name;
        try {
          // @ts-ignore
          if (fileHandle.getParent) {
            // @ts-ignore
            const parentHandle = await fileHandle.getParent();
            // @ts-ignore
            if (parentHandle.name) {
              savedPath = `${parentHandle.name}/${fileHandle.name}`;
            }
          }
        } catch {
          // 无法获取父目录，只使用文件名
        }
        
        // 创建可写流并保存到 webRTCClient
        const writable = await fileHandle.createWritable();
        (webRTCClient as any).downloadFileHandles.set(file.name, writable);
        
        // 更新状态显示保存路径
        setState(prev => {
          const newStates = new Map(prev.downloadStates);
          newStates.set(file.id, { progress: 0, status: 'downloading', savedPath: savedPath || undefined });
          return { ...prev, downloadStates: newStates };
        });
      } catch (error: any) {
        if (error.name === 'AbortError') {
          // 用户取消选择，不进行下载
          return;
        }
        console.error('Error selecting save location:', error);
        // 继续使用默认下载方式
      }
    }

    // 设置下载状态为开始（如果没有选择保存位置，使用默认下载）
    if (!fileHandle) {
      setState(prev => {
        const newStates = new Map(prev.downloadStates);
        newStates.set(file.id, { progress: 0, status: 'downloading' });
        return { ...prev, downloadStates: newStates };
      });
    }

    // 设置下载进度回调（使用文件名作为 key，因为接收端使用文件名作为 fileId）
    webRTCClient.setDownloadProgressCallback(file.name, (progress) => {
      setState(prev => {
        const newStates = new Map(prev.downloadStates);
        if (progress === -1) {
          // 下载错误
          newStates.set(file.id, { progress: 0, status: 'error' });
          webRTCClient.removeDownloadProgressCallback(file.name);
          webRTCClient.removeDownloadMetadataCallback(file.name);
        } else if (progress >= 100) {
          // 下载完成，状态保持为 completed（不再自动清除）
          // 确保清除之前的错误状态，设置为 completed
          newStates.set(file.id, { progress: 100, status: 'completed' });
          webRTCClient.removeDownloadProgressCallback(file.name);
        } else if (progress > 0) {
          // 下载中，清除之前的错误状态
          newStates.set(file.id, { progress, status: 'downloading' });
        }
        return { ...prev, downloadStates: newStates };
      });
    });

    // 设置下载路径回调，用于显示保存路径
    webRTCClient.setDownloadPathCallback(file.name, (path: string) => {
      setState(prev => {
        const newStates = new Map(prev.downloadStates);
        const currentState = newStates.get(file.id);
        if (currentState) {
          newStates.set(file.id, { ...currentState, savedPath: path });
        }
        return { ...prev, downloadStates: newStates };
      });
    });

    // 设置下载元数据回调，用于保存文件到 IndexedDB（如果使用流式写入，文件已经保存）
    webRTCClient.setDownloadMetadataCallback(file.name, async (metadata, downloadedFile) => {
      try {
        // 如果文件已经通过流式写入保存（downloadedFile.size === 0），不需要再次保存
        if (downloadedFile.size === 0) {
          // 文件已经通过流式写入保存，只需要更新状态
          console.log('File saved via stream write:', file.id);
        } else {
          // 保存文件到 IndexedDB，使用原始文件的 ID
          await saveFile(downloadedFile, file);
          console.log('File saved to IndexedDB:', file.id);
        }
      } catch (error) {
        console.error('Error saving file to IndexedDB:', error);
      }
      webRTCClient.removeDownloadMetadataCallback(file.name);
      webRTCClient.removeDownloadPathCallback(file.name);
    });

    // 请求文件
    signalingClient.send({
      type: 'request-file',
      fileId: file.id,
      targetDeviceId: file.deviceId,
    });

    // 建立 WebRTC 连接
    try {
      // 检查是否已有连接
      const existingPeer = webRTCClient.getPeers().get(file.deviceId);
      let dataChannel: RTCDataChannel;
      let peer: WebRTCPeer;

      if (existingPeer && existingPeer.dataChannel && existingPeer.dataChannel.readyState === 'open') {
        // 使用现有连接
        console.log('Using existing connection for device:', file.deviceId);
        dataChannel = existingPeer.dataChannel;
        peer = existingPeer;
      } else {
        // 创建新连接
        dataChannel = await webRTCClient.createConnection(file.deviceId);
        peer = webRTCClient.getPeers().get(file.deviceId)!;
      }
      
      // 设置 ICE candidate 处理
      if (peer) {
        peer.connection.onicecandidate = (event) => {
          if (event.candidate) {
            signalingClient.send({
              type: 'webrtc-ice-candidate',
              targetDeviceId: file.deviceId,
              candidate: event.candidate,
            });
          }
        };
      }
      
      // 只有在没有本地描述时才创建 offer
      if (!peer.connection.localDescription) {
        console.log(`Creating WebRTC offer for device ${file.deviceId}`);
        // 创建 offer
        const offer = await peer.connection.createOffer();
        await peer.connection.setLocalDescription(offer);
        
        // 发送 offer
        signalingClient.send({
          type: 'webrtc-offer',
          targetDeviceId: file.deviceId,
          offer,
        });
        console.log(`WebRTC offer sent for device ${file.deviceId}, waiting for answer...`);
      } else {
        console.log(`WebRTC offer already created for device ${file.deviceId}, connection state: ${peer.connection.connectionState}`);
      }
      
      // 记录连接状态
      console.log(`WebRTC connection state for device ${file.deviceId}: ${peer.connection.connectionState}, data channel state: ${dataChannel.readyState}`);
      
      // 等待连接建立
      if (dataChannel.readyState !== 'open') {
        await new Promise((resolve, reject) => {
          const timeout = setTimeout(() => {
            cleanup();
            reject(new Error('Data channel open timeout (30s). Please check network connection and try again.'));
          }, 30000); // 30秒超时
          
          const cleanup = () => {
            clearTimeout(timeout);
            dataChannel.removeEventListener('open', onOpen);
            dataChannel.removeEventListener('error', onError);
            dataChannel.removeEventListener('close', onClose);
            if (peer) {
              peer.connection.removeEventListener('connectionstatechange', onConnectionStateChange);
            }
          };
          
          const onOpen = () => {
            cleanup();
            resolve(undefined);
          };
          
          const onError = (error: Event) => {
            cleanup();
            reject(new Error('Data channel error'));
          };
          
          const onClose = () => {
            cleanup();
            reject(new Error('Data channel closed before opening'));
          };
          
          const onConnectionStateChange = () => {
            if (peer.connection.connectionState === 'failed' || peer.connection.connectionState === 'closed') {
              cleanup();
              reject(new Error(`WebRTC connection ${peer.connection.connectionState}`));
            } else if (peer.connection.connectionState === 'connected' && dataChannel.readyState === 'open') {
              cleanup();
              resolve(undefined);
            }
          };
          
          // 检查初始状态
          if (dataChannel.readyState === 'open') {
            cleanup();
            resolve(undefined);
            return;
          }
          
          // 监听数据通道事件
          dataChannel.addEventListener('open', onOpen);
          dataChannel.addEventListener('error', onError);
          dataChannel.addEventListener('close', onClose);
          
          // 监听连接状态变化
          if (peer) {
            peer.connection.addEventListener('connectionstatechange', onConnectionStateChange);
            
            // 如果连接已经建立，检查数据通道状态
            if (peer.connection.connectionState === 'connected' && (dataChannel as any).readyState === 'open') {
              cleanup();
              resolve(undefined);
              return;
            }
          }
        });
      }
    } catch (error) {
      console.error('Error establishing connection:', error);
      // 设置下载状态为错误
      setState(prev => {
        const newStates = new Map(prev.downloadStates);
        newStates.set(file.id, { progress: 0, status: 'error' });
        return { ...prev, downloadStates: newStates };
      });
      webRTCClient.removeDownloadProgressCallback(file.name);
    }
  }, [state.devices]);

  const leaveStation = useCallback(() => {
    signalingClient.send({
      type: 'leave-station',
    });
    setState({
      stationId: null,
      deviceId: null,
      devices: [],
      files: [],
      connected: false,
      downloadStates: new Map(),
    });
  }, []);

  return {
    ...state,
    createStation,
    joinStation,
    shareFile,
    downloadFile,
    leaveStation,
  };
}
