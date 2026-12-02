// A seated visitor may request a show during a temporary outage. Keep one
// intent until the connection returns, without allocating another protocol ID
// while CoopClient is already retrying a command. No timers or scene ownership.
export function createCoopFireworksIntent({ client, canStart, onWaiting, onDenied } = {}) {
  let intent = null, flight = null;
  const sessionKey = () => client.session ? `${client.generation ?? 0}:${client.session.roomId}:${client.session.selfId}` : null;
  function settle(request, ack) {
    if (intent === request) intent = null;
    request.resolve(ack);
  }
  function cancel() {
    if (intent) settle(intent, { ok: false, error: 'cancelled' });
    // An already allocated command stays in CoopClient's sequential queue.
    // Removing it would create a sequence gap. Its eventual reply is isolated.
  }
  function finish(current, ack) {
    if (flight !== current) return;
    flight = null;
    const waiting = intent;
    if (!waiting || waiting.session !== current.session) return;
    if (sessionKey() !== waiting.session || !canStart()) { cancel(); return; }
    if (waiting !== current.request && !ack.ok) { pump(); return; }
    settle(waiting, ack);
    if (!ack.ok) onDenied?.(ack);
  }
  function pump() {
    const waiting = intent;
    if (!waiting) return;
    if (sessionKey() !== waiting.session || !canStart()) { cancel(); return; }
    if (!client.online || flight?.session === waiting.session) return;
    const current = { session: waiting.session, request: waiting };
    flight = current;
    // Store the flight before calling out: accepting a response can synchronously
    // emit "connected" before its command promise's microtask has settled.
    Promise.resolve(client.command('fireworks')).then(
      ack => finish(current, ack),
      () => finish(current, { ok: false, error: 'request_failed' }),
    );
  }
  return {
    get pending() { return !!intent; },
    request() {
      const session = sessionKey();
      if (!session || !client.active) return Promise.resolve({ ok: false, error: 'disconnected' });
      if (!canStart()) return Promise.resolve({ ok: false, error: 'not_seated' });
      if (intent?.session === session) { const promise = intent.promise; pump(); return promise; }
      cancel();
      let resolve;
      const promise = new Promise(done => { resolve = done; });
      intent = { session, promise, resolve };
      if (!client.online) onWaiting?.();
      pump(); return promise;
    },
    connected: pump,
    cancel,
  };
}
