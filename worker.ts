// Cloudflare Worker 入口：在 vinext 应用前面拦截同域 /api/* 请求并代理到 API 源站。
//
// 背景：前端与 API 跨子域部署（vidsavey.com → api.vidsavey.com）时，每日额度
// Cookie（Secure; SameSite=Lax）属于第三方 Cookie，iOS Safari / Firefox 会整体
// 拦截，导致移动端额度识别退化为按出口 IP 计数（CGNAT 下互相挤占额度）。
// 把 /api/* 改为同域路径后，浏览器视角全部请求都来自 vidsavey.com：
// - 额度 Cookie 变成第一方 Cookie，移动端正常下发与携带；
// - 前端 NEXT_PUBLIC_API_BASE_URL 为空，fetch 走同源，无 CORS 预检。
//
// Set-Cookie 会随 Workers fetch 子请求原样透传；源站 nginx 已配置
// CF realip 与 X-Forwarded-For，后端按 TRUST_PROXY_HEADERS 识别真实客户端 IP。
import vinextWorker from "vinext/server/fetch-handler";

const API_ORIGIN = "https://api.vidsavey.com";

type WorkerLike = {
  fetch: (
    request: Request,
    env: unknown,
    ctx: { waitUntil: (p: Promise<unknown>) => void; passThroughOnException: () => void },
  ) => Promise<Response> | Response;
};

const app = vinextWorker as WorkerLike;

export default {
  async fetch(
    request: Request,
    env: unknown,
    ctx: { waitUntil: (p: Promise<unknown>) => void; passThroughOnException: () => void },
  ): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
      // 同域透传：保留方法、头（含 Cookie / CF-Connecting-IP）与请求体；
      // 响应（含 Set-Cookie 与大文件流）原样返回给浏览器。
      const target = new URL(url.pathname + url.search, API_ORIGIN);
      return fetch(new Request(target, request));
    }
    return app.fetch(request, env, ctx);
  },
};
