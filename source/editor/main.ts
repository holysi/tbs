import { createHttpEditorService } from './http-service.ts';
import { startEditor } from './start-editor.ts';

const editorArea = document.querySelector<HTMLElement>('#editor');

if (editorArea !== null) {
  const service = createHttpEditorService();
  void startEditor(editorArea, service);
}
