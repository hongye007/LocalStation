import { FileMetadata } from '@/types';
import { openDB, DBSchema, IDBPDatabase } from 'idb';

interface FileDB extends DBSchema {
  files: {
    key: string;
    value: {
      id: string;
      file: File;
      metadata: FileMetadata;
    };
  };
}

let db: IDBPDatabase<FileDB> | null = null;

/**
 * 初始化 IndexedDB
 */
async function initDB(): Promise<IDBPDatabase<FileDB>> {
  if (db) {
    return db;
  }

  db = await openDB<FileDB>('localstation-files', 1, {
    upgrade(database) {
      if (!database.objectStoreNames.contains('files')) {
        database.createObjectStore('files');
      }
    },
  });

  return db;
}

/**
 * 提取文件元数据
 */
export function extractFileMetadata(file: File, deviceId: string): FileMetadata {
  return {
    id: `${Date.now()}-${Math.random().toString(36).substring(2, 9)}`,
    name: file.name,
    size: file.size,
    type: file.type || 'application/octet-stream',
    deviceId,
    sharedAt: new Date(),
  };
}

/**
 * 保存文件到 IndexedDB
 */
export async function saveFile(file: File, metadata: FileMetadata): Promise<void> {
  const database = await initDB();
  await database.put('files', {
    id: metadata.id,
    file,
    metadata,
  }, metadata.id);
}

/**
 * 从 IndexedDB 获取文件
 */
export async function getFile(fileId: string): Promise<File | null> {
  const database = await initDB();
  const result = await database.get('files', fileId);
  return result?.file || null;
}

/**
 * 从 IndexedDB 删除文件
 */
export async function deleteFile(fileId: string): Promise<void> {
  const database = await initDB();
  await database.delete('files', fileId);
}

/**
 * 读取文件为 ArrayBuffer（用于传输）
 */
export async function readFileAsBuffer(file: File): Promise<ArrayBuffer> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = reject;
    reader.readAsArrayBuffer(file);
  });
}

/**
 * 将 ArrayBuffer 转换为 Blob 并下载
 */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/**
 * 在浏览器中打开文件（如果支持）或下载
 */
export function openOrDownloadBlob(blob: Blob, filename: string, mimeType?: string): void {
  const url = URL.createObjectURL(blob);
  
  // 检查文件类型是否可以在浏览器中打开
  const canOpenInBrowser = (type: string | undefined): boolean => {
    if (!type) return false;
    const openableTypes = [
      'image/', // 图片
      'text/', // 文本
      'application/pdf', // PDF
      'application/json', // JSON
      'video/', // 视频
      'audio/', // 音频
    ];
    return openableTypes.some(openableType => type.startsWith(openableType));
  };

  if (canOpenInBrowser(mimeType || blob.type)) {
    // 可以在浏览器中打开，使用新标签页打开
    const newWindow = window.open(url, '_blank');
    if (!newWindow) {
      // 如果弹窗被阻止，则下载
      downloadBlob(blob, filename);
    } else {
      // 延迟撤销 URL，确保文件已加载
      setTimeout(() => {
        URL.revokeObjectURL(url);
      }, 100);
    }
  } else {
    // 不能在浏览器中打开，直接下载
    downloadBlob(blob, filename);
  }
}

/**
 * 使用 File System Access API 保存文件（让用户选择保存位置）
 * 如果浏览器不支持，则回退到普通下载
 */
export async function saveFileWithPicker(blob: Blob, filename: string, mimeType?: string): Promise<string | null> {
  // 检查浏览器是否支持 File System Access API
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

      const extension = getFileExtension(filename, mimeType || blob.type);
      const pickerOptions: any = {
        suggestedName: filename,
      };

      // 如果有扩展名，设置文件类型
      if (extension) {
        const fileMimeType = mimeType || blob.type || 'application/octet-stream';
        pickerOptions.types = [{
          description: '文件',
          accept: {
            [fileMimeType]: [extension],
          },
        }];
      }

      // @ts-ignore - File System Access API 可能不在类型定义中
      const fileHandle = await window.showSaveFilePicker(pickerOptions);
      
      // 写入文件
      const writable = await fileHandle.createWritable();
      await writable.write(blob);
      await writable.close();
      
      // 尝试获取路径信息
      let pathInfo = fileHandle.name;
      try {
        // @ts-ignore
        if (fileHandle.getParent) {
          // @ts-ignore
          const parentHandle = await fileHandle.getParent();
          // @ts-ignore
          if (parentHandle.name) {
            pathInfo = `${parentHandle.name}/${fileHandle.name}`;
          }
        }
      } catch {
        // 无法获取父目录，只使用文件名
      }
      
      console.log('File saved using File System Access API:', pathInfo);
      return pathInfo;
    } catch (error: any) {
      // 用户取消选择，不处理错误
      if (error.name === 'AbortError') {
        console.log('User cancelled file save');
        return null;
      }
      console.error('Error using File System Access API:', error);
      // 回退到普通下载
    }
  }
  
  // 回退到普通下载
  downloadBlob(blob, filename);
  return '已下载到默认下载文件夹';
}

/**
 * 格式化文件大小
 */
export function formatFileSize(bytes: number): string {
  if (bytes === 0) return '0 Bytes';
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return Math.round(bytes / Math.pow(k, i) * 100) / 100 + ' ' + sizes[i];
}
