import { NextResponse } from 'next/server';

/**
 * WebRTC ICE 服务器配置 API
 * 返回 TURN/STUN 服务器配置给客户端
 */
export async function GET() {
  try {
    // 从环境变量读取 TURN 服务器配置
    const turnUrl = process.env.TURN_SERVER_URL;
    const turnUsername = process.env.TURN_USERNAME;
    const turnCredential = process.env.TURN_CREDENTIAL;

    // 如果配置了 TURN 服务器，返回配置
    if (turnUrl) {
      return NextResponse.json({
        turnUrl,
        turnUsername: turnUsername || undefined,
        turnCredential: turnCredential || undefined,
        hasTurn: true,
      });
    }

    // 如果没有配置 TURN，只返回 STUN 配置
    return NextResponse.json({
      hasTurn: false,
      message: 'Using default STUN server only',
    });
  } catch (error) {
    console.error('Failed to get WebRTC config:', error);
    return NextResponse.json(
      { error: 'Failed to get WebRTC config' },
      { status: 500 }
    );
  }
}
