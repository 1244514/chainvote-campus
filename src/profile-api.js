// Only reads can be replayed safely after an ambiguous network failure.
export async function requestProfile(entries, path, options, token, fetcher = fetch) {
  const method = (options.method || 'GET').toUpperCase();
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: 'Bearer ' + token } : {}),
    ...options.headers
  };
  for (const base of new Set(entries)) {
    let response;
    try {
      response = await fetcher(base + path, {
        ...options, headers, signal: AbortSignal.timeout(12000)
      });
      if (response.ok) return await response.json();
    } catch {
      if (method === 'GET') continue;
      const login = path.startsWith('/api/auth/');
      throw Error(login ? '登录响应中断，请重新签名登录。' : '未收到保存结果，请先刷新并核对记录，再决定是否重试。');
    }
    if (method === 'GET' && [502, 503, 504].includes(response.status)) continue;
    const data = await response.json().catch(() => ({}));
    const message = response.status === 401 ? '资料登录已失效，请重新签名登录'
      : data.error || '资料服务请求失败，请检查输入或稍后重试';
    throw Object.assign(Error(message), { status: response.status });
  }
  throw Error('无法读取资料，请检查网络或稍后重试。');
}
