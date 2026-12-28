import { pluginId } from '../shared/identity'

declare const window: {
  __ModuleLoader__: {
    load(entry: { id: string; factory(): { name: string; apply(): void } }): void
  }
}

window.__ModuleLoader__.load({
  id: pluginId,
  factory() {
    return {
      name: pluginId,
      apply() {
        // Menu registration belongs here, never at script load time.
      },
    }
  },
})
