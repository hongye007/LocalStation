import { io, Socket } from 'socket.io-client';
import { ClientMessage, ServerMessage } from '@/types';

export type MessageHandler = (message: ServerMessage) => void;

export class SignalingClient {
  private socket: Socket | null = null;
  private messageHandlers: Set<MessageHandler> = new Set();
  private reconnectAttempts = 0;
  private readonly MAX_RECONNECT_ATTEMPTS = 5;

  /**
   * 连接到信令服务器
   */
  connect(serverUrl: string): Promise<void> {
    return new Promise((resolve, reject) => {
      this.socket = io(serverUrl, {
        path: '/api/socket',
        reconnection: true,
        reconnectionAttempts: this.MAX_RECONNECT_ATTEMPTS,
        reconnectionDelay: 1000,
      });

      this.socket.on('connect', () => {
        console.log('Connected to signaling server');
        this.reconnectAttempts = 0;
        resolve();
      });

      this.socket.on('connect_error', (error) => {
        console.error('Connection error:', error);
        this.reconnectAttempts++;
        if (this.reconnectAttempts >= this.MAX_RECONNECT_ATTEMPTS) {
          reject(error);
        }
      });

      this.socket.on('disconnect', () => {
        console.log('Disconnected from signaling server');
      });

      this.socket.on('message', (message: ServerMessage) => {
        this.handleMessage(message);
      });
    });
  }

  /**
   * 断开连接
   */
  disconnect(): void {
    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
    this.messageHandlers.clear();
  }

  /**
   * 发送消息
   */
  send(message: ClientMessage): void {
    if (!this.socket || !this.socket.connected) {
      console.error('Socket not connected, message:', message.type);
      // 如果 socket 存在但未连接，尝试等待连接
      if (this.socket && !this.socket.connected) {
        this.socket.once('connect', () => {
          console.log('Socket connected, retrying send:', message.type);
          this.socket!.emit('message', message);
        });
      }
      return;
    }
    this.socket.emit('message', message);
  }

  /**
   * 注册消息处理器
   */
  onMessage(handler: MessageHandler): () => void {
    this.messageHandlers.add(handler);
    return () => {
      this.messageHandlers.delete(handler);
    };
  }

  /**
   * 处理接收到的消息
   */
  private handleMessage(message: ServerMessage): void {
    this.messageHandlers.forEach(handler => {
      try {
        handler(message);
      } catch (error) {
        console.error('Error in message handler:', error);
      }
    });
  }

  /**
   * 检查是否已连接
   */
  isConnected(): boolean {
    return this.socket?.connected || false;
  }
}

// 单例模式
export const signalingClient = new SignalingClient();
