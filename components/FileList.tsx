'use client';

import { useState, useEffect } from 'react';
import { FileMetadata, DeviceInfo } from '@/types';
import { formatFileSize } from '@/lib/client/file-handler';
import styles from './FileList.module.css';

interface DownloadState {
  progress: number;
  status: 'idle' | 'downloading' | 'completed' | 'error';
  savedPath?: string;
}

interface FileListProps {
  files: FileMetadata[];
  devices: DeviceInfo[];
  currentDeviceId: string | null;
  onDownload: (file: FileMetadata) => void;
  downloadStates?: Map<string, DownloadState>;
}

export default function FileList({
  files,
  devices,
  currentDeviceId,
  onDownload,
  downloadStates = new Map(),
}: FileListProps) {
  const getDeviceName = (deviceId: string): string => {
    const device = devices.find(d => d.id === deviceId);
    return device?.name || '未知设备';
  };

  const isOwnFile = (file: FileMetadata): boolean => {
    return file.deviceId === currentDeviceId;
  };

  return (
    <div className={styles.container}>
      <h3>文件列表 ({files.length})</h3>
      <div className={styles.files}>
        {files.length === 0 ? (
          <p className={styles.empty}>暂无文件</p>
        ) : (
          files.map((file) => (
            <div key={file.id} className={styles.file}>
              <div className={styles.fileInfo}>
                <div className={styles.fileName}>{file.name}</div>
                <div className={styles.fileMeta}>
                  <span>{formatFileSize(file.size)}</span>
                  <span>•</span>
                  <span>{getDeviceName(file.deviceId)}</span>
                  {isOwnFile(file) && (
                    <>
                      <span>•</span>
                      <span className={styles.ownFile}>我的文件</span>
                    </>
                  )}
                </div>
              </div>
              {!isOwnFile(file) && (
                <FileDownloadButton
                  file={file}
                  downloadState={downloadStates.get(file.id)}
                  onDownload={onDownload}
                />
              )}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function FileDownloadButton({
  file,
  downloadState,
  onDownload,
}: {
  file: FileMetadata;
  downloadState?: DownloadState;
  onDownload: (file: FileMetadata) => void;
}) {
  const [isDownloaded, setIsDownloaded] = useState(false);

  useEffect(() => {
    // 检查文件是否已下载
    checkIfDownloaded();
    
    // 当下载状态变为 completed 时，也更新已下载状态
    if (downloadState?.status === 'completed') {
      // 延迟一下，确保文件已保存到 IndexedDB
      setTimeout(() => {
        checkIfDownloaded();
      }, 1000);
    }
    
    // 如果状态变为 error，清除已下载状态
    if (downloadState?.status === 'error') {
      setIsDownloaded(false);
    }
  }, [file.id, downloadState?.status]);

  const checkIfDownloaded = async () => {
    try {
      const { getFile } = await import('@/lib/client/file-handler');
      const downloadedFile = await getFile(file.id);
      setIsDownloaded(!!downloadedFile);
    } catch (error) {
      setIsDownloaded(false);
    }
  };

  const handleClick = async () => {
    const isDownloading = downloadState?.status === 'downloading';
    
    if (isDownloading) {
      return; // 下载中，不处理
    }

    // 检查文件是否已下载（优先检查 IndexedDB）
    try {
      const { getFile, downloadBlob } = await import('@/lib/client/file-handler');
      const downloadedFile = await getFile(file.id);
      
      if (downloadedFile) {
        // 文件已下载，直接从 IndexedDB 读取并下载到浏览器
        console.log('File found in IndexedDB, re-downloading to browser:', file.id, file.name);
        const blob = new Blob([downloadedFile], { type: downloadedFile.type || file.type });
        downloadBlob(blob, file.name);
        // 不触发 WebRTC 下载，直接返回
        return;
      }
    } catch (error) {
      console.error('Error checking/downloading file from IndexedDB:', error);
    }

    // 文件未下载或读取失败，开始 WebRTC 下载
    console.log('File not found in IndexedDB or error occurred, starting WebRTC download:', file.id);
    onDownload(file);
  };

  const isDownloading = downloadState?.status === 'downloading';
  const isCompleted = downloadState?.status === 'completed';
  const isError = downloadState?.status === 'error';
  const progress = downloadState?.progress || 0;
  const showDownloaded = isCompleted || isDownloaded;
  const savedPath = downloadState?.savedPath;

  const handleShowPath = async () => {
    try {
      const { getFile, saveFileWithPicker } = await import('@/lib/client/file-handler');
      const downloadedFile = await getFile(file.id);
      
      if (downloadedFile) {
        const blob = new Blob([downloadedFile], { type: downloadedFile.type || file.type });
        
        // 使用 File System Access API 让用户选择保存位置
        // 这样用户可以看到文件保存的路径
        if ('showSaveFilePicker' in window) {
          try {
            // 根据文件类型确定扩展名
            const getFileExtension = (filename: string, mimeType?: string): string => {
              const lastDot = filename.lastIndexOf('.');
              if (lastDot > 0) {
                return filename.substring(lastDot);
              }
              // 如果没有扩展名，根据 MIME 类型推断
              if (mimeType) {
                const mimeToExt: Record<string, string> = {
                  'image/jpeg': '.jpg',
                  'image/png': '.png',
                  'image/gif': '.gif',
                  'application/pdf': '.pdf',
                  'text/plain': '.txt',
                  'application/json': '.json',
                };
                return mimeToExt[mimeType] || '';
              }
              return '';
            };

            const extension = getFileExtension(file.name, downloadedFile.type || file.type);
            const pickerOptions: any = {
              suggestedName: file.name,
            };

            // 如果有扩展名，设置文件类型
            if (extension) {
              const mimeType = downloadedFile.type || file.type || 'application/octet-stream';
              pickerOptions.types = [{
                description: '文件',
                accept: {
                  [mimeType]: [extension],
                },
              }];
            }

            // @ts-ignore
            const fileHandle = await window.showSaveFilePicker(pickerOptions);
            
            // 写入文件
            const writable = await fileHandle.createWritable();
            await writable.write(blob);
            await writable.close();
            
            // 获取文件路径（如果可能）
            // 注意：File System Access API 不直接提供路径，但用户已经选择了位置
            // 我们可以显示文件名和提示
            const fileName = fileHandle.name;
            // 尝试获取目录句柄（如果支持）
            try {
              // @ts-ignore
              if (fileHandle.getParent) {
                // @ts-ignore
                const parentHandle = await fileHandle.getParent();
                setSavedPath(`${parentHandle.name || '已选择文件夹'}/${fileName}`);
              } else {
                setSavedPath(fileName);
              }
            } catch {
              setSavedPath(fileName);
            }
            
            // 5秒后清除路径显示
            setTimeout(() => {
              setSavedPath(null);
            }, 5000);
          } catch (error: any) {
            if (error.name !== 'AbortError') {
              console.error('Error saving file:', error);
            }
          }
        } else {
          // 浏览器不支持 File System Access API，使用普通下载
          const { downloadBlob } = await import('@/lib/client/file-handler');
          downloadBlob(blob, file.name);
          // 显示提示信息
          setSavedPath('已下载到默认下载文件夹');
          setTimeout(() => {
            setSavedPath(null);
          }, 5000);
        }
      }
    } catch (error) {
      console.error('Error showing file path:', error);
    }
  };

  return (
    <div className={styles.downloadSection}>
      {downloadState && (
        <div className={styles.progressContainer}>
          {isDownloading && (
            <>
              <div className={styles.progressBar}>
                <div
                  className={styles.progressFill}
                  style={{ width: `${progress}%` }}
                />
              </div>
              <span className={styles.progressText}>{Math.round(progress)}%</span>
            </>
          )}
          {/* 只有在未下载且确实有错误时才显示错误 */}
          {isError && !showDownloaded && (
            <span className={styles.errorText}>✗ 下载失败</span>
          )}
        </div>
      )}
      {showDownloaded && !isDownloading && (
        <div className={styles.downloadedInfo}>
          <span className={styles.downloadedBadge}>✓ 已下载</span>
          {savedPath ? (
            <div className={styles.pathInfo}>
              <span className={styles.pathLabel}>保存位置：</span>
              <span className={styles.pathText} title={savedPath}>{savedPath}</span>
            </div>
          ) : (
            <div className={styles.pathInfo}>
              <span className={styles.pathText}>已保存到浏览器本地存储</span>
            </div>
          )}
        </div>
      )}
      {!showDownloaded && (
        <button
          onClick={handleClick}
          className={styles.downloadButton}
          disabled={isDownloading}
          type="button"
        >
          {isDownloading ? '下载中...' : isError ? '重试' : '下载'}
        </button>
      )}
    </div>
  );
}
