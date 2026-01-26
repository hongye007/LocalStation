'use client';

import { useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useStation } from '@/hooks/useStation';
import { signalingClient } from '@/lib/client/signaling-client';
import { getServerUrl } from '@/lib/network';
import { loadICEServerConfig } from '@/lib/webrtc-config';
import DeviceList from '@/components/DeviceList';
import FileList from '@/components/FileList';
import FileShare from '@/components/FileShare';
import StationQRCode from '@/components/StationQRCode';
import ThemeToggle from '@/components/ThemeToggle';
import styles from './page.module.css';

export default function StationPage() {
  const params = useParams();
  const router = useRouter();
  const stationId = params.id as string;
  const [heartbeatInterval, setHeartbeatInterval] = useState<NodeJS.Timeout | null>(null);
  const [wsConnected, setWsConnected] = useState(false);
  const [joinAttempted, setJoinAttempted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  const {
    stationId: currentStationId,
    deviceId,
    devices,
    files,
    connected,
    downloadStates,
    shareFile,
    downloadFile,
    joinStation,
    leaveStation,
  } = useStation();

  // 获取当前设备的名称
  const currentDevice = devices.find(d => d.id === deviceId);
  const currentDeviceName = currentDevice?.name || `Device-${deviceId?.substring(deviceId.length - 6) || 'Unknown'}`;

  // 监听错误消息
  useEffect(() => {
    const unsubscribe = signalingClient.onMessage((message) => {
      if (message.type === 'error') {
        setError(message.message);
        console.error('Server error:', message.message);
        
        // 如果 Station 不存在，重定向到首页
        if (message.message.includes('Station not found')) {
          setTimeout(() => {
            router.push('/');
          }, 2000); // 2秒后重定向，让用户看到错误信息
        }
      }
    });
    return () => {
      unsubscribe();
    };
  }, [router]);

  // 确保 WebSocket 连接
  useEffect(() => {
    if (!signalingClient.isConnected()) {
      // 先加载 WebRTC 配置
      loadICEServerConfig().then(() => {
        const serverUrl = getServerUrl();
        return signalingClient.connect(serverUrl);
      }).then(() => {
        // 等待一小段时间确保 socket 完全就绪
        setTimeout(() => {
          setWsConnected(true);
          setError(null);
        }, 100);
      }).catch((error) => {
        console.error('Failed to connect to signaling server:', error);
        setError('无法连接到服务器，请检查网络连接');
      });
    } else {
      setWsConnected(true);
    }
  }, []);

  // 启动心跳
  useEffect(() => {
    if (connected) {
      const interval = setInterval(() => {
        signalingClient.send({ type: 'heartbeat' });
      }, 5000); // 每5秒发送一次心跳
      
      setHeartbeatInterval(interval);
      
      return () => {
        if (interval) {
          clearInterval(interval);
        }
      };
    }
  }, [connected]);

  // 如果 WebSocket 已连接但 Station 未连接，尝试加入 Station
  useEffect(() => {
    // 如果已经连接到正确的 Station，不需要重新加入
    if (connected && currentStationId === stationId) {
      console.log('Already connected to station:', stationId);
      return;
    }
    
    // 确保 socket 真正连接
    if (!signalingClient.isConnected()) {
      console.log('Socket not connected yet, waiting...');
      return;
    }
    
    // 如果当前 Station ID 匹配但未连接，可能是刚创建 Station，等待 station-created 消息
    // 等待一段时间让 station-created 消息到达
    if (currentStationId === stationId && !connected) {
      console.log('Waiting for station-created message for station:', stationId);
      // 等待最多 2 秒，如果还没连接，说明可能已经连接了但状态还没更新
      const timeout = setTimeout(() => {
        if (!connected && !joinAttempted) {
          console.log('Station-created message timeout, checking if already connected');
          // 不发送 join-station，因为如果已经创建了 Station，设备应该已经在 Station 中
          // 可能是状态更新延迟，再等待一下
        }
      }, 2000);
      return () => clearTimeout(timeout);
    }
    
    // 如果 WebSocket 已连接但 Station 未连接，尝试加入
    if (wsConnected && !connected && !joinAttempted && stationId && currentStationId !== stationId) {
      setJoinAttempted(true);
      console.log('Attempting to join station:', stationId, 'current:', currentStationId);
      
      // 再次检查 socket 是否连接，确保消息能发送
      if (signalingClient.isConnected()) {
        // 使用 joinStation 函数，它会自动从 localStorage 读取 deviceId
        joinStation(stationId);
      } else {
        console.error('Socket disconnected before sending join-station message');
        setJoinAttempted(false);
        setError('连接已断开，请刷新页面重试');
      }
    }
  }, [wsConnected, connected, joinAttempted, stationId, currentStationId]);

  const handleLeave = () => {
    leaveStation();
    router.push('/');
  };

  if (!wsConnected) {
    return (
      <div className={styles.container}>
        <div className={styles.loading}>正在连接服务器...</div>
      </div>
    );
  }

  if (!connected) {
    const isStationNotFound = error?.includes('Station not found');
    
    return (
      <div className={styles.container}>
        <div className={styles.loading}>
          {isStationNotFound ? 'Station 不存在' : `正在加入 Station: ${stationId}...`}
        </div>
        {error && (
          <div style={{ 
            marginTop: '20px', 
            padding: '12px', 
            background: '#fed7d7', 
            color: '#c53030', 
            borderRadius: '8px',
            fontSize: '14px' 
          }}>
            {error}
            {isStationNotFound && (
              <div style={{ marginTop: '12px', fontSize: '13px', opacity: 0.9 }}>
                正在跳转到首页...
              </div>
            )}
          </div>
        )}
        {joinAttempted && !error && (
          <div style={{ marginTop: '20px', color: '#666', fontSize: '14px' }}>
            如果长时间无法加入，请检查 Station ID 是否正确，或返回首页重新加入
          </div>
        )}
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <div className={styles.header}>
        <div className={styles.headerLeft}>
          <div>
            <h1>Station: {stationId}</h1>
            <p>当前设备: {currentDeviceName}</p>
          </div>
          <StationQRCode stationId={stationId} />
        </div>
        <div className={styles.headerRight}>
          <ThemeToggle />
          <button onClick={handleLeave} className={styles.leaveButton}>
            离开 Station
          </button>
        </div>
      </div>

      <div className={styles.content}>
        <div className={styles.leftColumn}>
          <DeviceList devices={devices} currentDeviceId={deviceId} />
          <FileShare deviceId={deviceId} onFileShared={shareFile} />
        </div>

        <div className={styles.rightColumn}>
          <FileList
            files={files}
            devices={devices}
            currentDeviceId={deviceId}
            onDownload={downloadFile}
            downloadStates={downloadStates}
          />
        </div>
      </div>
    </div>
  );
}
