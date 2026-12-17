document.addEventListener('DOMContentLoaded', () => {
  const RENDER_SCALE = 1.35;
  const pdfInput = document.getElementById('pdfInput');
  const dropZone = document.getElementById('dropZone');
  const status = document.getElementById('status');
  const workspace = document.getElementById('editWorkspace');
  const pdfCanvas = document.getElementById('pdfCanvas');
  const overlay = document.getElementById('editOverlay');
  const pdfStage = document.getElementById('pdfStage');
  const pageIndicator = document.getElementById('pageIndicator');
  const prevPageBtn = document.getElementById('prevPageBtn');
  const nextPageBtn = document.getElementById('nextPageBtn');
  const undoBtn = document.getElementById('undoBtn');
  const downloadBtn = document.getElementById('downloadEditedBtn');
  const textInput = document.getElementById('editText');
  const fontSizeInput = document.getElementById('fontSize');
  const colorInput = document.getElementById('editColor');
  const overlayContext = overlay.getContext('2d');

  let pdfDocument = null;
  let originalBytes = null;
  let sourceName = 'document.pdf';
  let currentPage = 1;
  let pageEdits = [];
  let mode = 'text';
  let activePointer = null;
  let temporaryEdit = null;

  pdfjsLib.GlobalWorkerOptions.workerSrc = 'pdf.worker.min.js';

  function setStatus(message) {
    status.textContent = message;
  }

  function updateControls() {
    pageIndicator.textContent = `Page ${currentPage} of ${pageEdits.length}`;
    prevPageBtn.disabled = currentPage <= 1;
    nextPageBtn.disabled = currentPage >= pageEdits.length;
    undoBtn.disabled = !pageEdits[currentPage - 1] || pageEdits[currentPage - 1].length === 0;
    downloadBtn.disabled = !pdfDocument;
  }

  function setMode(nextMode) {
    mode = nextMode;
    document.querySelectorAll('.edit-mode-btn').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.mode === mode));
    });
    overlay.style.cursor = mode === 'text' ? 'text' : 'crosshair';
  }

  function drawEdit(context, edit) {
    if (edit.type === 'text') {
      context.fillStyle = edit.color;
      context.font = `${edit.size}px Arial, sans-serif`;
      context.textBaseline = 'alphabetic';
      context.fillText(edit.text, edit.x, edit.y);
    } else if (edit.type === 'whiteout' || edit.type === 'highlight') {
      context.fillStyle = edit.type === 'whiteout' ? '#ffffff' : 'rgba(255, 225, 0, 0.4)';
      context.fillRect(edit.x, edit.y, edit.width, edit.height);
      context.strokeStyle = edit.type === 'whiteout' ? 'rgba(37, 99, 235, 0.75)' : 'rgba(202, 138, 4, 0.9)';
      context.lineWidth = 1.5;
      context.setLineDash([5, 4]);
      context.strokeRect(edit.x, edit.y, edit.width, edit.height);
      context.setLineDash([]);
    } else if (edit.type === 'draw') {
      if (edit.points.length < 2) return;
      context.strokeStyle = edit.color;
      context.lineWidth = 3;
      context.lineCap = 'round';
      context.lineJoin = 'round';
      context.beginPath();
      context.moveTo(edit.points[0].x, edit.points[0].y);
      edit.points.slice(1).forEach(point => context.lineTo(point.x, point.y));
      context.stroke();
    }
  }

  function redrawOverlay() {
    overlayContext.clearRect(0, 0, overlay.width, overlay.height);
    (pageEdits[currentPage - 1] || []).forEach(edit => drawEdit(overlayContext, edit));
    if (temporaryEdit) drawEdit(overlayContext, temporaryEdit);
    updateControls();
  }

  async function renderPage() {
    if (!pdfDocument) return;
    const page = await pdfDocument.getPage(currentPage);
    const viewport = page.getViewport({ scale: RENDER_SCALE });
    pdfCanvas.width = Math.ceil(viewport.width);
    pdfCanvas.height = Math.ceil(viewport.height);
    overlay.width = pdfCanvas.width;
    overlay.height = pdfCanvas.height;
    pdfStage.style.width = `${pdfCanvas.width}px`;
    pdfStage.style.height = 'auto';
    await page.render({
      canvasContext: pdfCanvas.getContext('2d'),
      viewport
    }).promise;
    redrawOverlay();
    updateControls();
  }

  async function openPdf(file) {
    if (!file || (!file.type.includes('pdf') && !file.name.toLowerCase().endsWith('.pdf'))) {
      setStatus('Choose a PDF file to edit.');
      return;
    }

    setStatus('Opening PDF locally…');
    downloadBtn.disabled = true;
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const loadedDocument = await pdfjsLib.getDocument({ data: bytes.slice() }).promise;
      pdfDocument = loadedDocument;
      originalBytes = bytes;
      sourceName = file.name;
      currentPage = 1;
      pageEdits = Array.from({ length: loadedDocument.numPages }, () => []);
      workspace.style.display = 'block';
      await renderPage();
      setStatus(`Ready to edit ${loadedDocument.numPages} page${loadedDocument.numPages === 1 ? '' : 's'}. Your file stays on this device.`);
    } catch (error) {
      pdfDocument = null;
      originalBytes = null;
      workspace.style.display = 'none';
      setStatus(`Could not open this PDF: ${error.message}`);
    }
  }

  function canvasPoint(event) {
    const bounds = overlay.getBoundingClientRect();
    return {
      x: (event.clientX - bounds.left) * overlay.width / bounds.width,
      y: (event.clientY - bounds.top) * overlay.height / bounds.height
    };
  }

  function startEdit(event) {
    if (!pdfDocument || event.button !== 0) return;
    const point = canvasPoint(event);
    if (mode === 'text') {
      const text = textInput.value.trim();
      if (!text) {
        setStatus('Enter text in the Text field before placing it.');
        textInput.focus();
        return;
      }
      const size = Math.max(6, Math.min(96, Number(fontSizeInput.value) || 18));
      pageEdits[currentPage - 1].push({ type: 'text', text, x: point.x, y: point.y, size, color: colorInput.value });
      redrawOverlay();
      setStatus('Text added. Use Undo to remove the last edit on this page.');
      return;
    }

    activePointer = event.pointerId;
    overlay.setPointerCapture(event.pointerId);
    if (mode === 'draw') {
      temporaryEdit = { type: 'draw', points: [point], color: colorInput.value };
    } else {
      temporaryEdit = { type: mode, x: point.x, y: point.y, width: 0, height: 0 };
    }
    redrawOverlay();
  }

  function moveEdit(event) {
    if (event.pointerId !== activePointer || !temporaryEdit) return;
    const point = canvasPoint(event);
    if (temporaryEdit.type === 'draw') {
      temporaryEdit.points.push(point);
    } else {
      temporaryEdit.width = point.x - temporaryEdit.x;
      temporaryEdit.height = point.y - temporaryEdit.y;
    }
    redrawOverlay();
  }

  function finishEdit(event) {
    if (event.pointerId !== activePointer || !temporaryEdit) return;
    if (temporaryEdit.type === 'draw') {
      if (temporaryEdit.points.length === 1) temporaryEdit.points.push(temporaryEdit.points[0]);
    } else {
      const x = Math.min(temporaryEdit.x, temporaryEdit.x + temporaryEdit.width);
      const y = Math.min(temporaryEdit.y, temporaryEdit.y + temporaryEdit.height);
      temporaryEdit.width = Math.abs(temporaryEdit.width);
      temporaryEdit.height = Math.abs(temporaryEdit.height);
      temporaryEdit.x = x;
      temporaryEdit.y = y;
    }
    if (temporaryEdit.type === 'draw' || (temporaryEdit.width > 1 && temporaryEdit.height > 1)) {
      pageEdits[currentPage - 1].push(temporaryEdit);
      setStatus('Edit added. Use Undo to remove the last edit on this page.');
    }
    temporaryEdit = null;
    activePointer = null;
    redrawOverlay();
  }

  function toPdfPoint(viewport, point) {
    return viewport.convertToPdfPoint(point.x / RENDER_SCALE, point.y / RENDER_SCALE);
  }

  function pdfColor(hex) {
    const red = parseInt(hex.slice(1, 3), 16) / 255;
    const green = parseInt(hex.slice(3, 5), 16) / 255;
    const blue = parseInt(hex.slice(5, 7), 16) / 255;
    return PDFLib.rgb(red, green, blue);
  }

  async function exportPdf() {
    if (!originalBytes || !pdfDocument) return;
    downloadBtn.disabled = true;
    setStatus('Applying edits and preparing your download…');
    try {
      const editedDocument = await PDFLib.PDFDocument.load(originalBytes.slice());
      const pages = editedDocument.getPages();
      for (let pageIndex = 0; pageIndex < pageEdits.length; pageIndex++) {
        if (!pageEdits[pageIndex].length) continue;
        const viewPage = await pdfDocument.getPage(pageIndex + 1);
        const viewport = viewPage.getViewport({ scale: 1 });
        const page = pages[pageIndex];
        pageEdits[pageIndex].forEach(edit => {
          if (edit.type === 'text') {
            const [x, y] = toPdfPoint(viewport, { x: edit.x, y: edit.y });
            page.drawText(edit.text, {
              x, y, size: edit.size / RENDER_SCALE, color: pdfColor(edit.color)
            });
          } else if (edit.type === 'whiteout' || edit.type === 'highlight') {
            const first = toPdfPoint(viewport, { x: edit.x, y: edit.y });
            const last = toPdfPoint(viewport, { x: edit.x + edit.width, y: edit.y + edit.height });
            page.drawRectangle({
              x: Math.min(first[0], last[0]),
              y: Math.min(first[1], last[1]),
              width: Math.abs(last[0] - first[0]),
              height: Math.abs(last[1] - first[1]),
              color: edit.type === 'whiteout' ? PDFLib.rgb(1, 1, 1) : PDFLib.rgb(1, 0.88, 0),
              opacity: edit.type === 'whiteout' ? 1 : 0.4
            });
          } else if (edit.type === 'draw') {
            for (let pointIndex = 1; pointIndex < edit.points.length; pointIndex++) {
              const start = toPdfPoint(viewport, edit.points[pointIndex - 1]);
              const end = toPdfPoint(viewport, edit.points[pointIndex]);
              page.drawLine({
                start: { x: start[0], y: start[1] },
                end: { x: end[0], y: end[1] },
                thickness: 3 / RENDER_SCALE,
                color: pdfColor(edit.color)
              });
            }
          }
        });
      }
      const output = await editedDocument.save();
      const url = URL.createObjectURL(new Blob([output], { type: 'application/pdf' }));
      const link = document.createElement('a');
      link.href = url;
      link.download = `${sourceName.replace(/\.pdf$/i, '')}-edited.pdf`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStatus('Your edited PDF has been downloaded. It was created entirely in your browser.');
    } catch (error) {
      setStatus(`Could not export the edited PDF: ${error.message}`);
    } finally {
      downloadBtn.disabled = false;
    }
  }

  pdfInput.addEventListener('change', event => openPdf(event.target.files[0]));
  dropZone.addEventListener('click', () => pdfInput.click());
  dropZone.addEventListener('keydown', event => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      pdfInput.click();
    }
  });
  dropZone.addEventListener('dragover', event => {
    event.preventDefault();
    dropZone.classList.add('dragover');
  });
  dropZone.addEventListener('dragleave', () => dropZone.classList.remove('dragover'));
  dropZone.addEventListener('drop', event => {
    event.preventDefault();
    dropZone.classList.remove('dragover');
    openPdf(event.dataTransfer.files[0]);
  });
  document.querySelectorAll('.edit-mode-btn').forEach(button => {
    button.addEventListener('click', () => setMode(button.dataset.mode));
  });
  overlay.addEventListener('pointerdown', startEdit);
  overlay.addEventListener('pointermove', moveEdit);
  overlay.addEventListener('pointerup', finishEdit);
  overlay.addEventListener('pointercancel', finishEdit);
  prevPageBtn.addEventListener('click', async () => {
    if (currentPage > 1) {
      currentPage--;
      await renderPage();
    }
  });
  nextPageBtn.addEventListener('click', async () => {
    if (currentPage < pageEdits.length) {
      currentPage++;
      await renderPage();
    }
  });
  undoBtn.addEventListener('click', () => {
    pageEdits[currentPage - 1].pop();
    redrawOverlay();
    setStatus('Last edit removed from this page.');
  });
  downloadBtn.addEventListener('click', exportPdf);
});
