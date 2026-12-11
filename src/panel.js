import { App } from '@modelcontextprotocol/ext-apps';
import MarkdownIt from 'markdown-it';
import TurndownService from 'turndown';
import { gfm } from 'turndown-plugin-gfm';

const app = new App({ name: 'Sidebar Notes', version: '0.1.0' });
const markdown = new MarkdownIt();
const turndown = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced' });
turndown.use(gfm);
const form = document.querySelector('#excerpt-form');
const excerpt = document.querySelector('#excerpt');
const excerptLabel = document.querySelector('label[for="excerpt"]');
const preview = document.querySelector('#excerpt-preview');
const previewButton = document.querySelector('#toggle-preview');
const saveButton = document.querySelector('#save-excerpt');
const cancelButton = document.querySelector('#cancel-edit');
const fields = document.querySelector('#fields');
const list = document.querySelector('#highlights');
const empty = document.querySelector('#empty');
const status = document.querySelector('#status');
const exportButton = document.querySelector('#export-highlights');
const exportStatus = document.querySelector('#export-status');
const directoryButton = document.querySelector('#open-export-settings');
const directoryDialog = document.querySelector('#export-settings');
const directoryForm = document.querySelector('#export-settings-form');
const directoryFields = document.querySelector('#export-settings-fields');
const directoryInput = document.querySelector('#export-directory');
const directorySubmit = document.querySelector('#save-export-directory');
const directoryCancel = document.querySelector('#cancel-export-settings');
const directoryStatus = document.querySelector('#export-settings-status');
let editing = null;
let exporting = false;
let exportDirectory = null;
let exportAfterSettings = false;

function renderMarkdown(container, text) {
  const fragment = document.createRange().createContextualFragment(markdown.render(text));
  container.replaceChildren(fragment);
}

function showPreview(visible) {
  if (visible) renderMarkdown(preview, excerpt.value);
  excerpt.hidden = visible;
  excerptLabel.hidden = visible;
  preview.hidden = !visible;
  previewButton.textContent = visible ? 'Back to Editor' : 'Preview';
}

function draftChanged() {
  excerpt.setCustomValidity('');
  previewButton.disabled = !excerpt.value.trim();
}

function updateEditButtons() {
  for (const button of list.querySelectorAll('.edit-excerpt')) {
    button.disabled = fields.disabled || editing !== null;
  }
}

function loadEditor(text) {
  excerpt.value = text;
  excerptLabel.textContent = editing ? 'Edit Note (Markdown)' : 'Note (Markdown)';
  saveButton.textContent = editing ? 'Save Changes' : 'Save Note';
  cancelButton.hidden = editing === null;
  showPreview(false);
  draftChanged();
  updateEditButtons();
}

function finishEditing() {
  const draft = editing?.draft ?? '';
  editing = null;
  loadEditor(draft);
}

function render(highlights) {
  list.replaceChildren();
  for (const { id, text } of highlights) {
    const item = document.createElement('li');
    const body = document.createElement('div');
    body.className = 'markdown';
    renderMarkdown(body, text);
    const editButton = document.createElement('button');
    editButton.type = 'button';
    editButton.className = 'edit-excerpt secondary';
    editButton.textContent = 'Edit';
    editButton.addEventListener('click', () => {
      editing = { id, draft: excerpt.value };
      loadEditor(text);
      status.textContent = '';
      excerpt.focus();
    });
    item.append(body, editButton);
    list.append(item);
  }
  empty.hidden = highlights.length > 0;
  exportButton.disabled = exporting || highlights.length === 0;
}

function resultData(result) {
  if (result.isError) {
    throw new Error(result.content.find((item) => item.type === 'text')?.text);
  }
  return result.structuredContent;
}

function applyResult(result) {
  const data = resultData(result);
  exportDirectory = data.exportDirectory;
  render(data.highlights);
}

function applyTheme(context) {
  document.documentElement.style.colorScheme = context?.theme ?? '';
}

app.onhostcontextchanged = applyTheme;
app.ontoolresult = (result) => {
  try {
    applyResult(result);
    fields.disabled = false;
    directoryButton.disabled = false;
    updateEditButtons();
    status.textContent = '';
  } catch (error) {
    status.textContent = `Could not load notes. ${error.message}`;
  }
};

excerpt.addEventListener('input', draftChanged);
excerpt.addEventListener('paste', (event) => {
  const markdown = event.clipboardData.getData('text/markdown');
  const html = event.clipboardData.getData('text/html');
  if (!markdown && !html) return;

  event.preventDefault();
  excerpt.setRangeText(markdown || turndown.turndown(html), excerpt.selectionStart, excerpt.selectionEnd, 'end');
  draftChanged();
});

previewButton.addEventListener('click', () => {
  showPreview(preview.hidden);
  if (!excerpt.hidden) excerpt.focus();
});

cancelButton.addEventListener('click', () => {
  finishEditing();
  status.textContent = '';
  excerpt.focus();
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const text = excerpt.value;
  if (!text.trim()) {
    excerpt.setCustomValidity('Enter a note to save.');
    excerpt.reportValidity();
    return;
  }

  fields.disabled = true;
  updateEditButtons();
  status.textContent = 'Saving note';
  try {
    const request = editing
      ? { name: 'update_highlight', arguments: { id: editing.id, text } }
      : { name: 'save_highlight', arguments: { text } };
    const result = await app.callServerTool(request);
    applyResult(result);
    finishEditing();
    status.textContent = 'Saved';
  } catch (error) {
    status.textContent = `Could not save the note. ${error.message}`;
  } finally {
    fields.disabled = false;
    updateEditButtons();
    excerpt.focus();
  }
});

function openExportSettings(continueExport) {
  exportAfterSettings = continueExport;
  directoryInput.value = exportDirectory ?? '';
  directorySubmit.textContent = continueExport ? 'Save and Export' : 'Save Folder';
  directoryStatus.textContent = '';
  directoryDialog.showModal();
}

async function exportHighlights() {
  exporting = true;
  exportButton.disabled = true;
  directoryButton.disabled = true;
  exportStatus.textContent = 'Exporting notes';
  try {
    const result = await app.callServerTool({ name: 'export_highlights', arguments: {} });
    const data = resultData(result);
    exportDirectory = data.exportDirectory;
    if (data.path === null) {
      exportStatus.textContent = '';
      openExportSettings(true);
      return;
    }
    exportStatus.textContent = `Exported to ${data.path}`;
  } catch (error) {
    exportStatus.textContent = `Could not export notes. ${error.message}`;
  } finally {
    exporting = false;
    exportButton.disabled = list.childElementCount === 0;
    directoryButton.disabled = false;
  }
}

exportButton.addEventListener('click', exportHighlights);
directoryButton.addEventListener('click', () => openExportSettings(false));
directoryCancel.addEventListener('click', () => directoryDialog.close());
directoryDialog.addEventListener('cancel', (event) => {
  if (directoryFields.disabled) event.preventDefault();
});

directoryForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  directoryFields.disabled = true;
  directoryStatus.textContent = 'Saving export folder';
  try {
    const result = await app.callServerTool({
      name: 'set_export_directory',
      arguments: { directory: directoryInput.value },
    });
    exportDirectory = resultData(result).exportDirectory;
  } catch (error) {
    directoryStatus.textContent = `Could not save the export folder. ${error.message}`;
    return;
  } finally {
    directoryFields.disabled = false;
  }

  directoryDialog.close();
  if (exportAfterSettings) {
    await exportHighlights();
  } else {
    exportStatus.textContent = `Export folder set to ${exportDirectory}`;
  }
});

app.connect().then(() => applyTheme(app.getHostContext())).catch((error) => {
  status.textContent = `Could not connect to Codex. ${error.message}`;
});
