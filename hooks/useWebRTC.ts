'use client';

import { useEffect } from 'react';
import { webRTCClient } from '@/lib/client/webrtc-client';
import { signalingClient } from '@/lib/client/signaling-client';
import { ServerMessage } from '@/types';

export function useWebRTC() {
  useEffect(() => {
    const unsubscribe = signalingClient.onMessage((message: ServerMessage) => {
      // ICE candidate 处理已经在 WebRTC 客户端中完成
      // 这里可以添加额外的处理逻辑
    });

    return () => {
      unsubscribe();
    };
  }, []);

  return {
    isConnected: (deviceId: string) => webRTCClient.isConnected(deviceId),
    closeConnection: (deviceId: string) => webRTCClient.closeConnection(deviceId),
  };
}
