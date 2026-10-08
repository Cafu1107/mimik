// Minimal Chrome DevTools Protocol client (Node 22+ global WebSocket).
// Works with Chrome and with WebView2 started with --remote-debugging-port.
export async function connect(port, match = (t) => t.type === 'page', tries = 60) {
  let page;
  for (let i = 0; i < tries && !page; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
      page = list.find(match);
    } catch {
      /* not up yet */
    }
    if (!page) await sleep(500);
  }
  if (!page) throw new Error(`no matching page target on port ${port}`);
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  let id = 0;
  const pending = new Map();
  const listeners = [];
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    } else listeners.forEach((l) => l(msg));
  };
  const send = (method, params = {}) =>
    new Promise((resolve) => {
      const i = ++id;
      pending.set(i, resolve);
      ws.send(JSON.stringify({ id: i, method, params }));
    });
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 600));
    return r.result?.result?.value;
  };
  return { send, evaluate, on: (fn) => listeners.push(fn), close: () => ws.close(), page };
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
