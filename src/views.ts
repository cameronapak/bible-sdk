import { Effect, Exit, Scope } from "effect";

/** Release a static view before the host stages fonts or inserts native controls. */
export function snapshot(mount: (container: HTMLElement) => Effect.Effect<unknown, never, Scope.Scope>) {
  const container = document.createElement("div");
  const view = mountView(mount(container));
  const element = container.firstElementChild! as HTMLElement;
  view.close();
  return element;
}

/** Mount synchronously for custom element callbacks. Close on disconnect. */
export function mountView<A>(mount: Effect.Effect<A, never, Scope.Scope>) {
  const scope = Scope.makeUnsafe();
  const close = () => Effect.runSync(Scope.close(scope, Exit.void));
  try {
    return { root: Effect.runSync(Scope.provide(mount, scope)), close };
  } catch (error) {
    close();
    throw error;
  }
}
