class EventBus {
  constructor() {
    this.Map = new Map();
  }

  on(event, handler) {
    if (!this.Map.has(event)) this.Map.set(event, new Set());
    this.Map.get(event).add(handler);
    return () => this.off(event, handler);
  }

  off(event, handler) {
    this.Map.get(event)?.delete(handler);
  }

  emit(event, payload) {
    this.Map.get(event)?.forEach((fn) => fn(payload));
  }
}

export const eventBus = new EventBus();