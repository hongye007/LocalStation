'use client';

import { useState, useEffect } from 'react';
import { Html5Qrcode } from 'html5-qrcode';
import { signalingClient } from '@/lib/client/signaling-client';
import styles from './StationJoiner.module.css';

interface StationJoinerProps {
  onStationJoined: (stationId: string, deviceId: string) => void;
}

export default function StationJoiner({ onStationJoined }: StationJoinerProps) {
  const [stationId, setStationId] = useState('');
  const [deviceName, setDeviceName] = useState('');
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scannerRef = useState<Html5Qrcode | null>(null);

  useEffect(() => {
    const unsubscribe = signalingClient.onMessage((message) => {
      if (message.type === 'station-joined') {
        onStationJoined(message.stationId, message.deviceId);
        setError(null);
      } else if (message.type === 'error') {
        setError(message.message);
      }
    });

    return () => {
      unsubscribe();
    };
  }, [onStationJoined]);

  const handleJoin = () => {
    if (!stationId.trim()) {
      setError('请输入 Station ID');
      return;
    }
    setError(null);
    signalingClient.send({
      type: 'join-station',
      stationId: stationId.trim(),
      deviceName: deviceName || undefined,
    });
  };

  const handleScan = async () => {
    if (scanning) {
      // 停止扫描
      if (scannerRef[0]) {
        try {
          await scannerRef[0].stop();
        } catch (e) {
          console.error('Error stopping scanner:', e);
        }
        scannerRef[0] = null;
      }
      setScanning(false);
      return;
    }

    try {
      // 检查是否支持摄像头
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setError('您的浏览器不支持摄像头访问，请手动输入 Station ID');
        return;
      }

      const scanner = new Html5Qrcode('qr-reader');
      scannerRef[0] = scanner;
      
      // 尝试获取摄像头权限
      try {
        await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
      } catch (permError) {
        console.error('Camera permission denied:', permError);
        setError('需要摄像头权限才能扫描二维码，请在浏览器设置中允许摄像头访问');
        return;
      }
      
      // 移动端适配配置
      const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(navigator.userAgent);
      const config = isMobile
        ? {
            qrbox: { width: 200, height: 200 },
            fps: 10,
            aspectRatio: 1.0,
          }
        : {
            qrbox: { width: 250, height: 250 },
            fps: 5,
          };

      await scanner.start(
        { facingMode: 'environment' },
        config,
        (decodedText) => {
          // 解析二维码内容
          // 格式: http://ip:port/station/{stationId} 或直接是 stationId
          let id = decodedText;
          if (decodedText.includes('/station/')) {
            id = decodedText.split('/station/')[1];
          }
          
          setStationId(id);
          scanner.stop().then(() => {
            scannerRef[0] = null;
            setScanning(false);
          }).catch(console.error);
        },
        (errorMessage) => {
          // 忽略扫描错误（通常是未检测到二维码）
          console.debug('Scan error:', errorMessage);
        }
      );
      
      setScanning(true);
      setError(null);
    } catch (error: any) {
      console.error('Error starting scanner:', error);
      if (error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError') {
        setError('摄像头权限被拒绝，请在浏览器设置中允许摄像头访问');
      } else if (error.name === 'NotFoundError' || error.name === 'DevicesNotFoundError') {
        setError('未找到摄像头设备，请检查设备是否连接摄像头');
      } else if (error.name === 'NotReadableError' || error.name === 'TrackStartError') {
        setError('摄像头被其他应用占用，请关闭其他应用后重试');
      } else {
        setError(`无法启动摄像头: ${error.message || '未知错误'}。请尝试手动输入 Station ID`);
      }
      if (scannerRef[0]) {
        scannerRef[0] = null;
      }
      setScanning(false);
    }
  };

  return (
    <div className={styles.container}>
      <h2>加入 Station</h2>
      
      <div className={styles.form}>
        <input
          type="text"
          placeholder="Station ID"
          value={stationId}
          onChange={(e) => setStationId(e.target.value)}
          className={styles.input}
        />
        <input
          type="text"
          placeholder="设备名称（可选）"
          value={deviceName}
          onChange={(e) => setDeviceName(e.target.value)}
          className={styles.input}
        />
        <div className={styles.buttons}>
          <button onClick={handleJoin} className={styles.button}>
            加入
          </button>
          <button 
            onClick={handleScan} 
            className={`${styles.button} ${styles.scanButton}`}
          >
            {scanning ? '停止扫描' : '扫描二维码'}
          </button>
        </div>
      </div>

      {scanning && (
        <div id="qr-reader" className={styles.qrReader}></div>
      )}

      {error && (
        <div className={styles.error}>
          {error}
          {error.includes('摄像头') && (
            <div className={styles.errorHint}>
              <p>提示：</p>
              <ul>
                <li>确保已授予浏览器摄像头权限</li>
                <li>移动端需要使用 HTTPS 或 localhost</li>
                <li>如果无法使用摄像头，可以手动输入 Station ID</li>
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
