/**
 * WebRTC ICE 服务器配置
 * 支持 STUN 和 TURN 服务器配置
 */

export interface ICEServerConfig {
  urls: string | string[];
  username?: string;
  credential?: string;
}

/**
 * 获取 ICE 服务器配置
 * 优先使用环境变量配置的 TURN 服务器，回退到默认 STUN 服务器
 */
export function getICEServers(): RTCIceServer[] {
  const servers: RTCIceServer[] = [];

  // 默认 STUN 服务器（Google 公共 STUN）
  servers.push({
    urls: 'stun:stun.l.google.com:19302',
  });

  // 如果配置了 TURN 服务器，添加到列表中
  // 支持通过环境变量或 API 配置
  const turnUrl = typeof window !== 'undefined' 
    ? (window as any).__TURN_SERVER_URL__ 
    : process.env.TURN_SERVER_URL;
  
  const turnUsername = typeof window !== 'undefined'
    ? (window as any).__TURN_USERNAME__
    : process.env.TURN_USERNAME;
  
  const turnCredential = typeof window !== 'undefined'
    ? (window as any).__TURN_CREDENTIAL__
    : process.env.TURN_CREDENTIAL;

  if (turnUrl) {
    // 支持多个 TURN 服务器（用逗号分隔）
    const turnUrls = turnUrl.split(',').map(url => url.trim());
    
    turnUrls.forEach(url => {
      servers.push({
        urls: url,
        username: turnUsername,
        credential: turnCredential,
      });
    });
  }

  return servers;
}

/**
 * 从 API 获取 ICE 服务器配置并设置到全局变量
 * 这样客户端代码可以访问配置
 */
export async function loadICEServerConfig(): Promise<void> {
  if (typeof window === 'undefined') {
    return;
  }

  try {
    const response = await fetch('/api/webrtc/config');
    if (response.ok) {
      const config = await response.json();
      
      // 设置到全局变量，供 getICEServers 使用
      if (config.turnUrl) {
        (window as any).__TURN_SERVER_URL__ = config.turnUrl;
      }
      if (config.turnUsername) {
        (window as any).__TURN_USERNAME__ = config.turnUsername;
      }
      if (config.turnCredential) {
        (window as any).__TURN_CREDENTIAL__ = config.turnCredential;
      }
    }
  } catch (error) {
    console.warn('Failed to load ICE server config from API, using defaults:', error);
  }
}
