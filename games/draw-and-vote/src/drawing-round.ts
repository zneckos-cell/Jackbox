import { bindEditorSession, type BindEditorSessionOptions } from "@jackbox/drawing-ui/session";
import type { EditorDocumentOperation, EditorDocumentPort } from "@jackbox/drawing-ui/document";
import type { EditorSurfaceView } from "@jackbox/drawing-ui/surface";

export type LocalDrawingEngine<T extends EditorDocumentOperation> = EditorDocumentPort<T> & {
  exportPNG(): Promise<{ ok: true; value: Uint8Array } | { ok: false; code: string }>;
};

export type LocalDrawingRoundOptions<T extends EditorDocumentOperation, View extends EditorSurfaceView> = {
  engine: LocalDrawingEngine<T>;
  session: Omit<BindEditorSessionOptions<T, View>, "document"> & {
    document?: Omit<BindEditorSessionOptions<T, View>["document"], "port">;
  };
};

// This closes local input only. The caller must validate any submission on the server.
export function startLocalDrawingRound<T extends EditorDocumentOperation, View extends EditorSurfaceView>({
  engine, session: options,
}: LocalDrawingRoundOptions<T, View>) {
  const session = bindEditorSession({
    ...options,
    document: { ...options.document, port: engine },
  });
  let state: "editing" | "closed" | "disposed" = "editing";
  let pending: Promise<Uint8Array> | undefined;
  let image: Uint8Array | undefined;
  const isDisposed = () => state === "disposed";

  function finish(): Promise<Uint8Array> {
    if (state === "disposed") return Promise.reject(Error("roundDisposed"));
    if (image) return Promise.resolve(image.slice());
    if (pending) return pending.then((bytes) => bytes.slice());
    if (state === "editing") {
      state = "closed";
      session.destroy();
    }
    pending = (async () => {
      const result = await engine.exportPNG();
      if (isDisposed()) throw Error("roundDisposed");
      if (!result.ok) throw Error(result.code);
      image = result.value.slice();
      return image;
    })().finally(() => { pending = undefined; });
    return pending.then((bytes) => bytes.slice());
  }

  return {
    session,
    getState: () => state,
    finish,
    destroy() {
      if (state === "disposed") return;
      const wasEditing = state === "editing";
      state = "disposed";
      image = undefined;
      if (wasEditing) session.destroy();
    },
  };
}
